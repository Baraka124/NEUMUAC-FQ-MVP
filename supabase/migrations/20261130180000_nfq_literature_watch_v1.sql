-- Literature watch: every month the source bot reads all new PubMed records about cystic fibrosis
-- or CFTR (one query by Entrez date, not one search per variant), caches title, abstract and
-- publication types, and matches them against every catalogue variant name.
--
-- Rules (deliberate, documented for validation):
--  * Window: from the end of the last completed run to today (first run: 90 days back).
--  * Query: CF/CFTR in title/abstract or MeSH, excluding errata, retractions and animal-only work.
--  * A name is matchable only if it contains a letter and a digit, has no spaces, is at least
--    4 characters and belongs to exactly one catalogue variant (65 shared names are skipped).
--  * A match is whole-token (nfq_text_names_variant); title matches are flagged as strong.
--  * Papers already linked to the variant as evidence are not repeated.
--  * Background rule: when a variant is named only in the abstract of more than 8 new papers in
--    one run (typically F508del in study populations), those abstract-only hits are kept as a
--    count ('background') instead of individual drafts. Title matches always become drafts.
--  * The bot never adds evidence. A contributor adopts a hit, which creates a pending reference
--    (verified against the cached abstract, graded by evidence-design-v1); a reviewer decides.

create table if not exists nfq_audit.literature_watch_runs(
  id bigint generated always as identity primary key,
  window_start date not null,
  window_end date not null,
  query text not null,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null default 'running' check (status in ('running','completed','failed')),
  papers_found int,
  papers_read int not null default 0,
  hits int not null default 0,
  drafts int not null default 0,
  background int not null default 0,
  error text check (length(error) <= 600));
alter table nfq_audit.literature_watch_runs enable row level security;

create table if not exists nfq_audit.literature_hits(
  id bigint generated always as identity primary key,
  run_id bigint not null references nfq_audit.literature_watch_runs(id),
  variant_id bigint not null,
  pmid text not null check (pmid ~ '^[1-9][0-9]{0,11}$'),
  matched_name text not null,
  in_title boolean not null,
  status text not null default 'open' check (status in ('open','background','adopted','dismissed')),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid,
  decision_note text check (length(decision_note) <= 600),
  link_id bigint,
  unique(variant_id, pmid));
create index if not exists literature_hits_status on nfq_audit.literature_hits(status, created_at desc);
create index if not exists literature_hits_variant on nfq_audit.literature_hits(variant_id, created_at desc);
alter table nfq_audit.literature_hits enable row level security;

create or replace function nfq_audit.literature_query(p_start date, p_end date) returns text
language sql immutable set search_path = '' as $$
  select '(cystic fibrosis[tiab] OR CFTR[tiab] OR "cystic fibrosis"[mh])'
      || ' NOT ("published erratum"[pt] OR "retracted publication"[pt]) NOT (animals[mh] NOT humans[mh])'
      || ' AND ("' || to_char(p_start, 'YYYY/MM/DD') || '"[edat] : "' || to_char(p_end, 'YYYY/MM/DD') || '"[edat])'
$$;

-- Matchable names, one variant each.
create or replace function nfq_audit.literature_names() returns table(variant_id bigint, name text)
language sql stable set search_path = '' as $$
  with n as (
    select v.id, x from public.variants v, unnest(public.nfq_variant_report_names(v.id)) x
     where x ~ '[0-9]' and x ~ '[A-Za-z]' and x !~ '[[:space:];]' and length(x) >= 4)
  select min(id), min(x) from n group by lower(x) having count(distinct id) = 1
$$;

create or replace function public.nfq_literature_watch_begin() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s date; e date := current_date; rid bigint; q text;
begin
  if exists (select 1 from nfq_audit.literature_watch_runs where status = 'running' and started_at > now() - interval '30 minutes') then
    raise exception 'A literature run is already in progress' using errcode = '55P03'; end if;
  update nfq_audit.literature_watch_runs set status = 'failed', finished_at = now(), error = 'Did not finish within 30 minutes'
   where status = 'running';
  select max(window_end) into s from nfq_audit.literature_watch_runs where status = 'completed';
  s := coalesce(s, e - 90);
  if s >= e then return jsonb_build_object('runId', null, 'note', 'Already up to date'); end if;
  q := nfq_audit.literature_query(s, e);
  insert into nfq_audit.literature_watch_runs(window_start, window_end, query) values (s, e, q) returning id into rid;
  return jsonb_build_object('runId', rid, 'query', q, 'from', s, 'to', e);
end $$;

-- Text of XML nodes with the entities xpath() keeps decoded.
create or replace function nfq_audit.xml_text(p xml[], p_sep text) returns text
language sql immutable set search_path = '' as $$
  select nullif(btrim(replace(replace(replace(replace(replace(string_agg(t::text, p_sep),
    '&lt;', '<'), '&gt;', '>'), '&quot;', '"'), '&apos;', ''''), '&amp;', '&')), '')
    from unnest(p) t
$$;

-- Parse one efetch XML batch into the PubMed cache and record name matches.
create or replace function public.nfq_literature_watch_ingest(p_run_id bigint, p_xml text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare doc xml; art xml; p text; pmids text[] := '{}'; n_hits int;
begin
  if not exists (select 1 from nfq_audit.literature_watch_runs where id = p_run_id and status = 'running') then
    raise exception 'Run is not open' using errcode = 'P0002'; end if;
  doc := xmlparse(document regexp_replace(p_xml, '<!DOCTYPE[^>]*>', ''));
  foreach art in array xpath('/PubmedArticleSet/PubmedArticle', doc) loop
    p := (xpath('/PubmedArticle/MedlineCitation/PMID/text()', art))[1]::text;
    continue when p is null or p !~ '^[1-9][0-9]{0,11}$';
    insert into nfq_reference.pubmed_records(pmid, title, abstract, journal, pub_year, pub_types, found)
    values (p,
      nfq_audit.xml_text(xpath('/PubmedArticle/MedlineCitation/Article/ArticleTitle//text()', art), ''),
      nfq_audit.xml_text(xpath('/PubmedArticle/MedlineCitation/Article/Abstract/AbstractText//text()', art), ' '),
      nfq_audit.xml_text(xpath('/PubmedArticle/MedlineCitation/Article/Journal/Title/text()', art), ''),
      coalesce(
        nullif((xpath('/PubmedArticle/MedlineCitation/Article/Journal/JournalIssue/PubDate/Year/text()', art))[1]::text, '')::int,
        nullif(substring((xpath('/PubmedArticle/MedlineCitation/Article/Journal/JournalIssue/PubDate/MedlineDate/text()', art))[1]::text from '([12][0-9]{3})'), '')::int),
      (select array_agg(t::text) from unnest(xpath('/PubmedArticle/MedlineCitation/Article/PublicationTypeList/PublicationType/text()', art)) t),
      true)
    on conflict (pmid) do update set title = excluded.title, abstract = coalesce(excluded.abstract, nfq_reference.pubmed_records.abstract),
      journal = excluded.journal, pub_year = excluded.pub_year, pub_types = excluded.pub_types, found = true, fetched_at = now();
    pmids := pmids || p;
  end loop;

  -- Whole-token name matches.
  insert into nfq_audit.literature_hits(run_id, variant_id, pmid, matched_name, in_title)
  select distinct on (n.variant_id, r.pmid) p_run_id, n.variant_id, r.pmid, n.name,
         public.nfq_text_names_variant(r.t, n.name)
    from (select pmid, coalesce(title,'') t, coalesce(title,'') || ' ' || coalesce(abstract,'') txt
            from nfq_reference.pubmed_records where pmid = any(pmids)) r
    join nfq_audit.literature_names() n on position(lower(n.name) in lower(r.txt)) > 0
   where public.nfq_text_names_variant(r.txt, n.name)
     and not exists (select 1 from public.evidence_links e where e.variant_id = n.variant_id and e.resolved_pmid = r.pmid)
   order by n.variant_id, r.pmid, public.nfq_text_names_variant(r.t, n.name) desc, length(n.name) desc
  on conflict (variant_id, pmid) do nothing;
  get diagnostics n_hits = row_count;

  update nfq_audit.literature_watch_runs set papers_read = papers_read + cardinality(pmids), hits = hits + n_hits where id = p_run_id;
  return jsonb_build_object('papers', cardinality(pmids), 'hits', n_hits);
end $$;

create or replace function public.nfq_literature_watch_finish(p_run_id bigint, p_found int, p_error text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r nfq_audit.literature_watch_runs;
begin
  if p_error is null then
    update nfq_audit.literature_hits h set status = 'background'
     where h.run_id = p_run_id and h.status = 'open' and not h.in_title
       and (select count(*) from nfq_audit.literature_hits x where x.run_id = p_run_id and x.variant_id = h.variant_id and not x.in_title) > 8;
  end if;
  update nfq_audit.literature_watch_runs set
     finished_at = now(), papers_found = p_found,
     status = case when p_error is null then 'completed' else 'failed' end,
     error = left(p_error, 600),
     drafts = (select count(*) from nfq_audit.literature_hits where run_id = p_run_id and status = 'open'),
     background = (select count(*) from nfq_audit.literature_hits where run_id = p_run_id and status = 'background')
   where id = p_run_id and status = 'running'
  returning * into r;
  if not found then raise exception 'Run is not open' using errcode = 'P0002'; end if;
  return jsonb_build_object('runId', r.id, 'status', r.status, 'papersRead', r.papers_read, 'hits', r.hits,
                            'drafts', r.drafts, 'background', r.background);
end $$;

revoke execute on function public.nfq_literature_watch_begin(), public.nfq_literature_watch_ingest(bigint, text),
  public.nfq_literature_watch_finish(bigint, int, text) from public, anon, authenticated;
grant execute on function public.nfq_literature_watch_begin(), public.nfq_literature_watch_ingest(bigint, text),
  public.nfq_literature_watch_finish(bigint, int, text) to service_role;
revoke execute on function nfq_audit.literature_query(date, date), nfq_audit.literature_names(), nfq_audit.xml_text(xml[], text) from public, anon, authenticated;

-- Start a run (administrator on demand; the monthly schedule calls the same edge function mode).
create or replace function public.nfq_literature_watch_request() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or public.nfq_member_role(auth.uid()) <> 'administrator' then
    raise exception 'Administrator access is required' using errcode = '42501'; end if;
  if exists (select 1 from nfq_audit.literature_watch_runs where status = 'running' and started_at > now() - interval '30 minutes') then
    raise exception 'A literature run is already in progress' using errcode = '55P03'; end if;
  perform nfq_audit.literature_watch_dispatch();
  return jsonb_build_object('requested', true, 'requestedAt', now());
end $$;

create or replace function nfq_audit.literature_watch_dispatch() returns bigint
language sql security definer set search_path = '' as $$
  select net.http_post(
    'https://oxlkisjwfarseyqgeyuw.supabase.co/functions/v1/nfq-source-refresh',
    body => jsonb_build_object('mode', 'literature'),
    headers => jsonb_build_object(
      'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im94bGtpc2p3ZmFyc2V5cWdleXV3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzA2NjU2MzgsImV4cCI6MjA4NjI0MTYzOH0.O3RSGW2eMF_M_kywWsjXK9DM0saxvtu9aQUu8-YPkdU',
      'Content-Type', 'application/json',
      'x-nfq-refresh-token', public.nfq_refresh_token_issue('source_refresh')::text),
    timeout_milliseconds => 300000)
$$;
revoke execute on function nfq_audit.literature_watch_dispatch() from public, anon, authenticated;
revoke execute on function public.nfq_literature_watch_request() from public, anon;
grant execute on function public.nfq_literature_watch_request() to authenticated;

-- Reading: any research member.
create or replace function public.nfq_literature_hits_list(p_status text default 'open', p_variant_id bigint default null,
  p_limit int default 50, p_offset int default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or public.nfq_member_role(auth.uid()) is null then
    raise exception 'A research account is required' using errcode = '42501'; end if;
  return jsonb_build_object(
    'total', (select count(*) from nfq_audit.literature_hits h
               where (p_status is null or h.status = p_status) and (p_variant_id is null or h.variant_id = p_variant_id)),
    'items', coalesce((select jsonb_agg(x order by (x->>'inTitle')::boolean desc, x->>'createdAt' desc, (x->>'id')::bigint) from (
      select jsonb_build_object('id', h.id, 'variantId', h.variant_id, 'legacyName', v.legacy_name, 'proteinName', v.protein_name,
        'pmid', h.pmid, 'url', 'https://pubmed.ncbi.nlm.nih.gov/' || h.pmid || '/', 'matchedName', h.matched_name,
        'inTitle', h.in_title, 'status', h.status, 'createdAt', h.created_at, 'decisionNote', h.decision_note, 'linkId', h.link_id,
        'title', r.title, 'journal', r.journal, 'year', r.pub_year, 'pubTypes', to_jsonb(r.pub_types),
        'abstractExcerpt', left(r.abstract, 600),
        'grade', public.nfq_evidence_classify(null, r.pub_types, null, 'pubmed', r.title)) x
        from nfq_audit.literature_hits h
        join public.variants v on v.id = h.variant_id
        left join nfq_reference.pubmed_records r on r.pmid = h.pmid
       where (p_status is null or h.status = p_status) and (p_variant_id is null or h.variant_id = p_variant_id)
       order by h.in_title desc, h.created_at desc, h.id
       limit greatest(1, least(coalesce(p_limit, 50), 200)) offset greatest(0, coalesce(p_offset, 0))) y), '[]'::jsonb));
end $$;

create or replace function public.nfq_literature_watch_runs() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or public.nfq_member_role(auth.uid()) is null then
    raise exception 'A research account is required' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', id, 'from', window_start, 'to', window_end, 'status', status,
      'startedAt', started_at, 'finishedAt', finished_at, 'papersFound', papers_found, 'papersRead', papers_read,
      'hits', hits, 'drafts', drafts, 'background', background, 'error', error,
      'searchUrl', 'https://pubmed.ncbi.nlm.nih.gov/?term=' || replace(replace(query, ' ', '+'), '"', '%22')) order by id desc)
    from (select * from nfq_audit.literature_watch_runs order by id desc limit 12) r), '[]'::jsonb);
end $$;

-- Adopt: a contributor turns a hit into a pending reference, under their own account.
create or replace function public.nfq_literature_hit_adopt(p_id bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare h nfq_audit.literature_hits; r nfq_reference.pubmed_records; lid bigint;
begin
  if auth.uid() is null or public.nfq_member_role(auth.uid()) not in ('contributor','reviewer','administrator') then
    raise exception 'Contributor access is required' using errcode = '42501'; end if;
  select * into h from nfq_audit.literature_hits where id = p_id and status in ('open','background') for update;
  if not found then raise exception 'Hit not open' using errcode = 'P0002'; end if;
  select * into r from nfq_reference.pubmed_records where pmid = h.pmid;
  select id into lid from public.evidence_links where variant_id = h.variant_id and resolved_pmid = h.pmid limit 1;
  if lid is null then
    insert into public.evidence_links(variant_id, type, title, url, source, pmid, journal, year, pub_types, pub_types_retrieved_at,
                                      added_by, notes, source_icon, source_color, source_weight)
    values (h.variant_id, 'pubmed', coalesce(r.title, 'PubMed article ' || h.pmid), 'https://pubmed.ncbi.nlm.nih.gov/' || h.pmid || '/',
            'PubMed', h.pmid, r.journal, r.pub_year, r.pub_types, case when r.pub_types is not null then now() end,
            'Literature watch · adopted by ' || auth.uid()::text,
            'Found by the monthly literature watch (run ' || h.run_id || ') naming "' || h.matched_name || '"'
              || case when h.in_title then ' in the title.' else ' in the abstract.' end,
            'fa-book-open', '#6d28d9', 1)
    returning id into lid;
    perform public.nfq_evidence_verify_row(lid);
  end if;
  update nfq_audit.literature_hits set status = 'adopted', decided_at = now(), decided_by = auth.uid(), link_id = lid where id = p_id;
  return jsonb_build_object('hitId', p_id, 'linkId', lid);
end $$;

create or replace function public.nfq_literature_hit_dismiss(p_id bigint, p_note text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare txt text := nullif(btrim(p_note), '');
begin
  if auth.uid() is null or public.nfq_member_role(auth.uid()) not in ('contributor','reviewer','administrator') then
    raise exception 'Contributor access is required' using errcode = '42501'; end if;
  if txt is null or length(txt) < 5 or length(txt) > 600 then
    raise exception 'A note of 5-600 characters is required' using errcode = '22023'; end if;
  update nfq_audit.literature_hits set status = 'dismissed', decided_at = now(), decided_by = auth.uid(), decision_note = txt
   where id = p_id and status in ('open','background');
  if not found then raise exception 'Hit not open' using errcode = 'P0002'; end if;
  return jsonb_build_object('hitId', p_id, 'status', 'dismissed');
end $$;

revoke execute on function public.nfq_literature_hits_list(text, bigint, int, int), public.nfq_literature_watch_runs(),
  public.nfq_literature_hit_adopt(bigint), public.nfq_literature_hit_dismiss(bigint, text) from public, anon;
grant execute on function public.nfq_literature_hits_list(text, bigint, int, int), public.nfq_literature_watch_runs(),
  public.nfq_literature_hit_adopt(bigint), public.nfq_literature_hit_dismiss(bigint, text) to authenticated;

-- Watchlists now also report new papers since the follower last looked.
create or replace function public.nfq_follows_list() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if auth.uid() is null or public.nfq_member_role(auth.uid()) is null then raise exception 'A research account is required' using errcode='42501'; end if;
  return coalesce((select jsonb_agg(x order by (x->>'newCount')::int + (x->>'newPapers')::int desc, x->>'legacyName') from (
    select jsonb_build_object('variantId',v.id,'legacyName',v.legacy_name,'proteinName',v.protein_name,
      'followedAt',f.followed_at,'lastSeenAt',f.last_seen_at,
      'status',(public.nfq_variant_sources(v.id))->>'status',
      'newCount',(select count(*) from nfq_reference.source_changes c where c.variant_id=v.id and c.detected_at>f.last_seen_at),
      'changes',coalesce((select jsonb_agg(jsonb_build_object('source',c.source,'kind',c.change_kind,'from',c.old_value,'to',c.new_value,
          'toSnapshot',c.to_snapshot,'isNew',c.detected_at>f.last_seen_at) order by c.to_snapshot desc)
        from (select * from nfq_reference.source_changes c where c.variant_id=v.id order by c.to_snapshot desc limit 3) c),'[]'::jsonb),
      'newPapers',(select count(*) from nfq_audit.literature_hits h where h.variant_id=v.id and h.status<>'dismissed' and h.created_at>f.last_seen_at),
      'papers',coalesce((select jsonb_agg(jsonb_build_object('pmid',h.pmid,'title',r.title,'year',r.pub_year,'inTitle',h.in_title,
          'isNew',h.created_at>f.last_seen_at) order by h.created_at desc)
        from (select * from nfq_audit.literature_hits h where h.variant_id=v.id and h.status<>'dismissed' order by h.in_title desc, h.created_at desc limit 3) h
        left join nfq_reference.pubmed_records r on r.pmid=h.pmid),'[]'::jsonb),
      'pendingProposals',(select count(*) from public.nfq_variant_curation_proposals p where p.variant_id=v.id and p.status='submitted'),
      'openDrafts',(select count(*) from nfq_audit.curation_drafts d where d.variant_id=v.id and d.status='open')) x
    from nfq_audit.variant_follows f join public.variants v on v.id=f.variant_id
    where f.user_id=auth.uid() and f.unfollowed_at is null) y),'[]'::jsonb);
end $$;

-- Monthly, the day after the source refresh (2nd), so new names and aliases are already in.
select cron.schedule('nfq-literature-watch-monthly', '29 4 3 * *', 'select nfq_audit.literature_watch_dispatch()');
