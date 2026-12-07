-- Evidence requests: a member submits variants and chooses what to know; the platform answers in the
-- background and freezes a dated evidence dossier. What the platform already holds (official status,
-- label listings, observed response, laboratory data) comes from nfq_allele_evidence at assembly time.
-- External research (PubMed papers, Europe PMC records, ClinicalTrials.gov) is kept once per variant and
-- module in a shared, dated cache: a fresh entry (under 7 days) is reused by every later request.
-- The background worker (edge function nfq-evidence-worker) is started by cron only when work is waiting,
-- authorised by a single-use database token.

-- The worker is authorised like the other background jobs: a single-use database token.
do $tok$
declare c text;
begin
  select conname into c from pg_constraint
   where conrelid = 'nfq_audit.source_refresh_tokens'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%purpose%';
  execute format('alter table nfq_audit.source_refresh_tokens drop constraint %I', c);
  alter table nfq_audit.source_refresh_tokens add constraint source_refresh_tokens_purpose_check
    check (purpose = any (array['source_refresh','cftr2_sync','source_watch','evidence_worker']));
end $tok$;

alter table nfq_reference.pubmed_records
  add column if not exists doi text,
  add column if not exists pmcid text,
  add column if not exists authors text;

create table nfq_reference.variant_module_cache (
  variant_id bigint not null references public.variants(id),
  module text not null check (module in ('papers','records','trials')),
  payload jsonb not null,
  error text,
  checked_at timestamptz not null default now(),
  primary key (variant_id, module)
);
alter table nfq_reference.variant_module_cache enable row level security;
revoke all on nfq_reference.variant_module_cache from public, anon, authenticated;

-- A pair being researched right now, so overlapping worker runs never fetch it twice.
create table nfq_audit.evidence_lease (
  variant_id bigint not null,
  module text not null,
  leased_until timestamptz not null,
  primary key (variant_id, module)
);
alter table nfq_audit.evidence_lease enable row level security;
revoke all on nfq_audit.evidence_lease from public, anon, authenticated;

create table nfq_audit.evidence_request (
  id bigint generated always as identity primary key,
  requested_by uuid not null,
  title text check (title is null or length(title) <= 120),
  modules text[] not null check (cardinality(modules) between 1 and 7
    and modules <@ array['official','labels','response','lab','papers','records','trials']),
  keep_watching boolean not null default false,
  status text not null default 'queued' check (status in ('queued','running','ready','failed')),
  items_total integer not null,
  items_resolved integer not null,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz,
  error text
);
create index on nfq_audit.evidence_request (requested_by, created_at desc);
create index on nfq_audit.evidence_request (status) where status in ('queued','running');
alter table nfq_audit.evidence_request enable row level security;
revoke all on nfq_audit.evidence_request from public, anon, authenticated;

create table nfq_audit.evidence_request_item (
  request_id bigint not null references nfq_audit.evidence_request(id) on delete cascade,
  position integer not null,
  input_term text not null,
  variant_id bigint references public.variants(id),
  resolve_status text not null,
  snapshot jsonb,
  primary key (request_id, position)
);
create index on nfq_audit.evidence_request_item (variant_id);
alter table nfq_audit.evidence_request_item enable row level security;
revoke all on nfq_audit.evidence_request_item from public, anon, authenticated;

-- External modules a request still waits for: (variant, module) pairs with no fresh cache entry.
create or replace function nfq_audit.evidence_pending(p_request bigint default null)
returns table (request_id bigint, variant_id bigint, module text)
language sql stable security definer set search_path to '' as $$
  select distinct r.id, i.variant_id, m
    from nfq_audit.evidence_request r
    join nfq_audit.evidence_request_item i on i.request_id = r.id and i.variant_id is not null
    cross join lateral unnest(r.modules) m
   where r.status in ('queued','running') and (p_request is null or r.id = p_request)
     and m in ('papers','records','trials')
     and not exists (select 1 from nfq_reference.variant_module_cache c
                      where c.variant_id = i.variant_id and c.module = m
                        and c.checked_at > now() - case when c.error is null then interval '7 days' else interval '1 hour' end)
$$;
revoke all on function nfq_audit.evidence_pending(bigint) from public, anon, authenticated;

-- Names to search for one variant: every catalogue name, '->' written as '>', short ambiguous names dropped.
create or replace function nfq_audit.evidence_search_names(p_variant bigint)
returns text[] language sql stable security definer set search_path to '' as $$
  select coalesce(array_agg(distinct n order by n), '{}') from (
    select replace(x, '->', '>') n from unnest(public.nfq_variant_report_names(p_variant)) x) s
   where length(n) between 4 and 60 and n !~ '[";\[\]]'
$$;
revoke all on function nfq_audit.evidence_search_names(bigint) from public, anon, authenticated;

-- Worker: the next pairs to research, leased for 5 minutes. Service role only.
create or replace function public.nfq_evidence_work(p_limit integer default 20)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare v jsonb;
begin
  delete from nfq_audit.evidence_lease where leased_until < now();
  update nfq_audit.evidence_request set status = 'running', started_at = coalesce(started_at, now())
   where status = 'queued' and id in (select request_id from nfq_audit.evidence_pending());
  with pick as (
    select distinct p.variant_id, p.module
      from nfq_audit.evidence_pending() p
     where not exists (select 1 from nfq_audit.evidence_lease l where l.variant_id = p.variant_id and l.module = p.module)
     order by 1, 2 limit greatest(1, least(p_limit, 60))
  ), leased as (
    insert into nfq_audit.evidence_lease (variant_id, module, leased_until)
    select variant_id, module, now() + interval '5 minutes' from pick
    on conflict do nothing returning variant_id, module
  )
  select coalesce(jsonb_agg(jsonb_build_object('variantId', l.variant_id, 'module', l.module,
           'legacyName', v2.legacy_name, 'names', to_jsonb(nfq_audit.evidence_search_names(l.variant_id)))), '[]'::jsonb)
    into v from leased l join public.variants v2 on v2.id = l.variant_id;
  return v;
end $$;
revoke all on function public.nfq_evidence_work(integer) from public, anon, authenticated;
grant execute on function public.nfq_evidence_work(integer) to service_role;

-- Worker: store one researched pair (and the PubMed records it cites). Service role only.
create or replace function public.nfq_evidence_store(p_variant bigint, p_module text, p_payload jsonb, p_records jsonb default '[]', p_error text default null)
returns boolean language plpgsql security definer set search_path to '' as $$
begin
  if p_module not in ('papers','records','trials') then raise exception 'Unknown module'; end if;
  insert into nfq_reference.pubmed_records (pmid, title, journal, pub_year, pub_types, doi, pmcid, authors, found, fetched_at)
  select r->>'pmid', left(r->>'title', 600), left(r->>'journal', 300), nullif(r->>'year', '')::integer,
         coalesce(array(select jsonb_array_elements_text(r->'pubTypes')), '{}'), r->>'doi', r->>'pmcid', left(r->>'authors', 300), true, now()
    from jsonb_array_elements(coalesce(p_records, '[]')) r
   where r->>'pmid' ~ '^[1-9][0-9]{0,11}$'
  on conflict (pmid) do update set title = excluded.title, journal = excluded.journal, pub_year = excluded.pub_year,
    pub_types = excluded.pub_types, doi = coalesce(excluded.doi, pubmed_records.doi), pmcid = coalesce(excluded.pmcid, pubmed_records.pmcid),
    authors = coalesce(excluded.authors, pubmed_records.authors), found = true, fetched_at = now();
  insert into nfq_reference.variant_module_cache (variant_id, module, payload, error, checked_at)
  values (p_variant, p_module, coalesce(p_payload, '{}'), left(p_error, 500), now())
  on conflict (variant_id, module) do update set payload = excluded.payload, error = excluded.error, checked_at = now();
  delete from nfq_audit.evidence_lease where variant_id = p_variant and module = p_module;
  return true;
end $$;
revoke all on function public.nfq_evidence_store(bigint, text, jsonb, jsonb, text) from public, anon, authenticated;
grant execute on function public.nfq_evidence_store(bigint, text, jsonb, jsonb, text) to service_role;

-- One variant's section of a dossier, frozen: the platform's evidence plus each external module as
-- cached, with the date it was checked. Papers carry their full reference.
create or replace function nfq_audit.evidence_item_snapshot(p_variant bigint, p_modules text[])
returns jsonb language sql stable security definer set search_path to '' as $$
  select jsonb_build_object(
    'evidence', public.nfq_allele_evidence(p_variant),
    'modules', coalesce((select jsonb_object_agg(c.module,
        jsonb_build_object('checkedAt', c.checked_at, 'error', c.error, 'payload',
          case when c.module = 'papers' then c.payload || jsonb_build_object('items', coalesce((
            select jsonb_agg(h || jsonb_build_object('title', pr.title, 'journal', pr.journal, 'year', pr.pub_year,
                     'pubTypes', to_jsonb(pr.pub_types), 'doi', pr.doi, 'pmcid', pr.pmcid, 'authors', pr.authors,
                     'url', 'https://pubmed.ncbi.nlm.nih.gov/' || pr.pmid || '/') order by ord)
              from jsonb_array_elements(c.payload->'items') with ordinality x(h, ord)
              join nfq_reference.pubmed_records pr on pr.pmid = h->>'pmid'), '[]'::jsonb))
          else c.payload end))
      from nfq_reference.variant_module_cache c
     where c.variant_id = p_variant and c.module = any(p_modules)), '{}'::jsonb))
$$;
revoke all on function nfq_audit.evidence_item_snapshot(bigint, text[]) from public, anon, authenticated;

-- Freeze every request whose research is complete. Run by cron and after each worker batch.
create or replace function public.nfq_evidence_finalize()
returns integer language plpgsql security definer set search_path to '' as $$
declare r record; n integer := 0;
begin
  for r in select q.id, q.modules from nfq_audit.evidence_request q
            where q.status in ('queued','running')
              and not exists (select 1 from nfq_audit.evidence_pending(q.id))
            order by q.id limit 20 for update skip locked loop
    update nfq_audit.evidence_request_item i set snapshot = nfq_audit.evidence_item_snapshot(i.variant_id, r.modules)
     where i.request_id = r.id and i.variant_id is not null;
    update nfq_audit.evidence_request set status = 'ready', finished_at = now(), started_at = coalesce(started_at, now()) where id = r.id;
    n := n + 1;
  end loop;
  -- A request stuck for over a day is closed as failed rather than left waiting.
  update nfq_audit.evidence_request set status = 'failed', finished_at = now(), error = 'Research did not complete within 24 hours'
   where status in ('queued','running') and created_at < now() - interval '24 hours';
  return n;
end $$;
revoke all on function public.nfq_evidence_finalize() from public, anon, authenticated;
grant execute on function public.nfq_evidence_finalize() to service_role;

-- Cron, every minute: freeze what is complete; start the worker only when work is waiting.
create or replace function nfq_audit.evidence_dispatch()
returns bigint language plpgsql security definer set search_path to '' as $$
begin
  perform public.nfq_evidence_finalize();
  if not exists (select 1 from nfq_audit.evidence_pending() p
                  where not exists (select 1 from nfq_audit.evidence_lease l
                                     where l.variant_id = p.variant_id and l.module = p.module and l.leased_until > now())) then
    return null;
  end if;
  return net.http_post(
    'https://oxlkisjwfarseyqgeyuw.supabase.co/functions/v1/nfq-evidence-worker',
    body => '{}'::jsonb,
    headers => jsonb_build_object('Content-Type', 'application/json',
      'x-nfq-refresh-token', public.nfq_refresh_token_issue('evidence_worker')::text),
    timeout_milliseconds => 150000);
end $$;
revoke all on function nfq_audit.evidence_dispatch() from public, anon, authenticated;

select cron.schedule('nfq-evidence-requests', '* * * * *', 'select nfq_audit.evidence_dispatch()');

-- Members: submit a request. Up to 200 names; at most 3 requests in progress per person.
create or replace function public.nfq_evidence_submit(p_terms text[], p_modules text[], p_keep_watching boolean default false, p_title text default null)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare v_uid uuid := auth.uid(); v_terms text[]; v_id bigint; v_batch text[]; e jsonb; i integer := 0; pos integer := 0;
        v_resolved integer; v_title text := nullif(btrim(coalesce(p_title, '')), '');
begin
  if v_uid is null or public.nfq_member_role(v_uid) is null then
    raise exception 'A platform account is required' using errcode = '42501';
  end if;
  select array_agg(t order by o) into v_terms from (
    select btrim(t) t, min(o) o from unnest(p_terms) with ordinality u(t, o)
     where btrim(coalesce(t, '')) <> '' group by btrim(t)) s;
  if v_terms is null then raise exception 'Enter at least one variant'; end if;
  if cardinality(v_terms) > 200 then raise exception 'A request holds at most 200 variants'; end if;
  if exists (select 1 from unnest(v_terms) t where length(t) > 120) then raise exception 'A variant name is too long'; end if;
  if p_modules is null or cardinality(p_modules) = 0
     or not (p_modules <@ array['official','labels','response','lab','papers','records','trials']) then
    raise exception 'Choose what the dossier should contain';
  end if;
  if v_title is not null and length(v_title) > 120 then raise exception 'The title is too long'; end if;
  if (select count(*) from nfq_audit.evidence_request where requested_by = v_uid and status in ('queued','running')) >= 3 then
    raise exception 'You already have 3 requests in progress; wait for one to finish';
  end if;

  insert into nfq_audit.evidence_request (requested_by, title, modules, keep_watching, items_total, items_resolved)
  values (v_uid, v_title, (select array_agg(distinct m order by m) from unnest(p_modules) m), coalesce(p_keep_watching, false), cardinality(v_terms), 0)
  returning id into v_id;

  while i < cardinality(v_terms) loop
    v_batch := v_terms[i + 1 : i + 100];
    for e in select * from jsonb_array_elements(public.nfq_variant_resolve(v_batch)) loop
      pos := pos + 1;
      insert into nfq_audit.evidence_request_item (request_id, position, input_term, variant_id, resolve_status)
      values (v_id, pos, e->>'term',
              case when e->>'status' = 'catalogue' and jsonb_array_length(e->'matches') = 1 then (e->'matches'->0->>'variantId')::bigint end,
              case when e->>'status' = 'catalogue' and jsonb_array_length(e->'matches') = 1 then 'found'
                   when e->>'status' = 'catalogue' then 'ambiguous' else 'not_found' end);
    end loop;
    i := i + 100;
  end loop;

  select count(*) into v_resolved from nfq_audit.evidence_request_item where request_id = v_id and variant_id is not null;
  update nfq_audit.evidence_request set items_resolved = v_resolved where id = v_id;
  if v_resolved = 0 then
    update nfq_audit.evidence_request set status = 'failed', finished_at = now(), error = 'None of the names was found in the catalogue' where id = v_id;
  else
    perform public.nfq_evidence_finalize();
  end if;
  return jsonb_build_object('id', v_id, 'total', cardinality(v_terms), 'resolved', v_resolved,
    'unresolved', coalesce((select jsonb_agg(jsonb_build_object('term', input_term, 'status', resolve_status) order by position)
                              from nfq_audit.evidence_request_item where request_id = v_id and variant_id is null), '[]'::jsonb));
end $$;
revoke all on function public.nfq_evidence_submit(text[], text[], boolean, text) from public, anon;
grant execute on function public.nfq_evidence_submit(text[], text[], boolean, text) to authenticated;

-- Progress of one request: external pairs needed and still waiting.
create or replace function nfq_audit.evidence_progress(p_request bigint)
returns jsonb language sql stable security definer set search_path to '' as $$
  select jsonb_build_object(
    'needed', (select count(*) from nfq_audit.evidence_request r join nfq_audit.evidence_request_item i on i.request_id = r.id and i.variant_id is not null
                cross join lateral unnest(r.modules) m where r.id = p_request and m in ('papers','records','trials')),
    'waiting', (select count(*) from nfq_audit.evidence_pending(p_request)))
$$;
revoke all on function nfq_audit.evidence_progress(bigint) from public, anon, authenticated;

-- Members: their own requests, newest first.
create or replace function public.nfq_evidence_requests()
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null or public.nfq_member_role(v_uid) is null then raise exception 'A platform account is required' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'title', r.title, 'modules', to_jsonb(r.modules), 'keepWatching', r.keep_watching,
      'status', r.status, 'total', r.items_total, 'resolved', r.items_resolved, 'createdAt', r.created_at, 'finishedAt', r.finished_at,
      'error', r.error, 'progress', case when r.status in ('queued','running') then nfq_audit.evidence_progress(r.id) end) order by r.created_at desc)
    from (select * from nfq_audit.evidence_request where requested_by = v_uid order by created_at desc limit 50) r), '[]'::jsonb);
end $$;
revoke all on function public.nfq_evidence_requests() from public, anon;
grant execute on function public.nfq_evidence_requests() to authenticated;

-- Members: one request with its frozen dossier (their own; administrators can open any).
create or replace function public.nfq_evidence_dossier(p_id bigint)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare v_uid uuid := auth.uid(); r nfq_audit.evidence_request;
begin
  if v_uid is null or public.nfq_member_role(v_uid) is null then raise exception 'A platform account is required' using errcode = '42501'; end if;
  select * into r from nfq_audit.evidence_request where id = p_id;
  if not found or (r.requested_by <> v_uid and not public.nfq_is_admin()) then raise exception 'Request not found'; end if;
  return jsonb_build_object('id', r.id, 'title', r.title, 'modules', to_jsonb(r.modules), 'keepWatching', r.keep_watching, 'status', r.status,
    'total', r.items_total, 'resolved', r.items_resolved, 'createdAt', r.created_at, 'finishedAt', r.finished_at, 'error', r.error,
    'requestedBy', public.nfq_member_display(r.requested_by),
    'progress', case when r.status in ('queued','running') then nfq_audit.evidence_progress(r.id) end,
    'items', coalesce((select jsonb_agg(jsonb_build_object('position', i.position, 'term', i.input_term, 'variantId', i.variant_id,
        'resolve', i.resolve_status, 'legacyName', v.legacy_name, 'snapshot', i.snapshot) order by i.position)
      from nfq_audit.evidence_request_item i left join public.variants v on v.id = i.variant_id where i.request_id = r.id), '[]'::jsonb));
end $$;
revoke all on function public.nfq_evidence_dossier(bigint) from public, anon;
grant execute on function public.nfq_evidence_dossier(bigint) to authenticated;

-- Administrator activity: every request (counts and modules, never the list itself).
do $patch$
declare d text := pg_get_functiondef('public.nfq_admin_activity(integer)'::regprocedure); n text;
begin
  if d like '%evidence_request%' then return; end if;
  n := replace(d, '    ) q(e) where e->>''at'' is not null)', '      union all
      select jsonb_build_object(''at'', er.created_at, ''kind'', ''dossier'',
             ''title'', ''Evidence request: '' || er.items_total || '' variant(s), '' || er.status,
             ''detail'', array_to_string(er.modules, '', '') || case when er.items_resolved < er.items_total
                           then '' · '' || (er.items_total - er.items_resolved) || '' name(s) not found'' else '''' end,
             ''by'', public.nfq_member_display(er.requested_by))
        from nfq_audit.evidence_request er where er.created_at >= since
    ) q(e) where e->>''at'' is not null)');
  if n = d then raise exception 'nfq_admin_activity patch did not apply'; end if;
  execute n;
end $patch$;
