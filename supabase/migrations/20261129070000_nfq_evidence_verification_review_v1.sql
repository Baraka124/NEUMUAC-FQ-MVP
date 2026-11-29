-- Evidence verification and review gate, v1.
--
-- Every reference (bot- or human-added) must be accepted by a reviewer before it
-- counts as evidence. Until then it remains visible, marked as awaiting review.
-- Nothing is deleted. The verifier fetches NCBI records from inside the database
-- (pg_net), caches them, and checks:
--   * the PMID resolves to a PubMed record;
--   * the variant is named in the indexed title or abstract (an abstract-only check:
--     a variant reported only in full-text tables shows as 'not_in_abstract', which
--     is a prompt for the reviewer, not a rejection).

create table if not exists nfq_reference.pubmed_records(
  pmid text primary key check (pmid ~ '^[1-9][0-9]{0,11}$'),
  title text,
  abstract text,
  journal text,
  pub_year integer,
  pub_types text[],
  found boolean not null,
  fetched_at timestamptz not null default now());
alter table nfq_reference.pubmed_records enable row level security;

create table if not exists nfq_audit.ncbi_requests(
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('summary','abstract')),
  pmids text[] not null,
  net_request_id bigint not null,
  requested_at timestamptz not null default now(),
  collected_at timestamptz,
  status_code integer);
alter table nfq_audit.ncbi_requests enable row level security;

create table if not exists nfq_audit.evidence_reviews(
  id bigint generated always as identity primary key,
  link_id bigint not null references public.evidence_links(id),
  decision text not null check (decision in ('accepted','rejected')),
  note text not null check (length(note) between 10 and 500),
  reviewer uuid not null,
  decided_at timestamptz not null default now());
alter table nfq_audit.evidence_reviews enable row level security;

alter table public.evidence_links
  add column if not exists resolved_pmid text,
  add column if not exists verification_status text not null default 'unverified',
  add column if not exists indexed_title text,
  add column if not exists indexed_year integer,
  add column if not exists indexed_journal text,
  add column if not exists matched_name text,
  add column if not exists verified_at timestamptz,
  add column if not exists review_status text not null default 'pending',
  add column if not exists reviewed_at timestamptz;

alter table public.evidence_links add constraint evidence_links_verification_chk check (verification_status in
  ('unverified','not_pubmed','id_not_found','not_in_abstract','component_in_abstract','variant_in_abstract'));
alter table public.evidence_links add constraint evidence_links_review_chk check (review_status in ('pending','accepted','rejected'));

create index if not exists evidence_links_review_idx on public.evidence_links(review_status, verification_status);

-- PMID from the pmid column, otherwise from a pubmed.ncbi.nlm.nih.gov URL.
create or replace function public.nfq_evidence_resolve_pmid(p_pmid text, p_url text)
returns text language sql immutable set search_path = '' as $$
  select coalesce(
    case when btrim(coalesce(p_pmid,'')) ~ '^[1-9][0-9]{0,11}$' then btrim(p_pmid) end,
    substring(coalesce(p_url,'') from '^https?://pubmed\.ncbi\.nlm\.nih\.gov/([1-9][0-9]{0,11})/?'))
$$;

create or replace function public.nfq_evidence_pmid_trg()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.resolved_pmid := public.nfq_evidence_resolve_pmid(new.pmid, new.url);
  if tg_op = 'UPDATE' and (new.resolved_pmid is distinct from old.resolved_pmid or new.variant_id is distinct from old.variant_id) then
    new.verification_status := 'unverified'; new.verified_at := null; new.matched_name := null;
  end if;
  return new;
end $$;

create trigger trg_evidence_pmid
  before insert or update of pmid, url, variant_id on public.evidence_links
  for each row execute function public.nfq_evidence_pmid_trg();

-- Names under which a variant can be reported: legacy, protein (with and without
-- "p."), cDNA, alternative names. Very short or uninformative names are skipped.
create or replace function public.nfq_variant_report_names(p_variant_id bigint)
returns text[] language sql stable set search_path = '' as $$
  select coalesce(array_agg(distinct n order by n), '{}') from (
    select btrim(x) n from public.variants v,
      lateral unnest(array[v.legacy_name, v.protein_name, regexp_replace(v.protein_name,'^p\.',''), v.cdna_name]
                     || coalesce(string_to_array(v.alt_names, ','), '{}')) x
     where v.id = p_variant_id) s
   where n is not null and length(n) >= 4 and n !~ '^(p\.)?[\[(]?\?[\])]?$'
$$;

create or replace function public.nfq_text_names_variant(p_text text, p_name text)
returns boolean language sql immutable set search_path = '' as $$
  select p_text is not null and p_name is not null and
    position(lower(p_name) in lower(p_text)) > 0 and
    lower(p_text) ~ ('(^|[^a-z0-9])' || regexp_replace(lower(p_name), '([.^$*+?()\[\]{}|\\-])', '\\\1', 'g') || '($|[^a-z0-9])')
$$;

-- Verification for one reference against the cached PubMed record.
create or replace function public.nfq_evidence_verify_row(p_link_id bigint)
returns text language plpgsql security definer set search_path = '' as $$
declare e public.evidence_links; r nfq_reference.pubmed_records; txt text; nm text; hit text;
        comps text[]; ncomp int; nhit int; st text; v public.variants;
begin
  select * into e from public.evidence_links where id = p_link_id;
  if not found then return null; end if;
  if e.resolved_pmid is null then
    update public.evidence_links set verification_status = 'not_pubmed', verified_at = now() where id = e.id;
    return 'not_pubmed';
  end if;
  select * into r from nfq_reference.pubmed_records where pmid = e.resolved_pmid;
  if not found then return 'unverified'; end if;
  if not r.found then
    update public.evidence_links set verification_status = 'id_not_found', verified_at = now() where id = e.id;
    return 'id_not_found';
  end if;
  txt := coalesce(r.title,'') || ' ' || coalesce(r.abstract,'');
  foreach nm in array public.nfq_variant_report_names(e.variant_id) loop
    if public.nfq_text_names_variant(txt, nm) then hit := nm; exit; end if;
  end loop;
  st := case when hit is not null then 'variant_in_abstract' else 'not_in_abstract' end;
  if hit is null then
    select * into v from public.variants where id = e.variant_id;
    if v.legacy_name like '%;%' then
      comps := string_to_array(regexp_replace(v.legacy_name, '[\[\]]', '', 'g'), ';');
      ncomp := cardinality(comps);
      select count(*) into nhit from unnest(comps) c where public.nfq_text_names_variant(txt, btrim(c));
      if nhit = ncomp then st := 'variant_in_abstract'; hit := v.legacy_name;
      elsif nhit > 0 then st := 'component_in_abstract';
        select string_agg(btrim(c), ';') into hit from unnest(comps) c where public.nfq_text_names_variant(txt, btrim(c));
      end if;
    end if;
  end if;
  update public.evidence_links
     set verification_status = st, matched_name = hit, verified_at = now(),
         indexed_title = r.title, indexed_year = r.pub_year, indexed_journal = r.journal,
         pub_types = coalesce(pub_types, r.pub_types),
         pub_types_retrieved_at = case when pub_types is null and r.pub_types is not null then now() else pub_types_retrieved_at end
   where id = e.id;
  return st;
end $$;

-- Phase 1: queue NCBI requests for references whose PMID is not cached yet.
-- One esummary and one efetch per batch keeps within NCBI's 3 requests/second.
create or replace function public.nfq_evidence_verify_request(p_batch int default 150)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare ids text[]; s bigint; a bigint; q text;
begin
  select array_agg(p order by p) into ids from (
    select distinct e.resolved_pmid p from public.evidence_links e
     where e.resolved_pmid is not null
       and not exists (select 1 from nfq_reference.pubmed_records r where r.pmid = e.resolved_pmid)
       and not exists (select 1 from nfq_audit.ncbi_requests q2 where q2.collected_at is null
                        and q2.requested_at > now() - interval '10 minutes' and e.resolved_pmid = any(q2.pmids))
     limit greatest(1, least(p_batch, 180))) t;
  if ids is null then return jsonb_build_object('queued', 0); end if;
  q := array_to_string(ids, ',');
  s := net.http_get('https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pubmed&retmode=json&tool=neumuacfq&id=' || q,
                    timeout_milliseconds => 30000);
  a := net.http_get('https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi?db=pubmed&retmode=xml&rettype=abstract&tool=neumuacfq&id=' || q,
                    timeout_milliseconds => 30000);
  insert into nfq_audit.ncbi_requests(kind, pmids, net_request_id) values ('summary', ids, s), ('abstract', ids, a);
  return jsonb_build_object('queued', cardinality(ids));
end $$;

-- Phase 2: parse completed responses into the cache, then verify every reference.
create or replace function public.nfq_evidence_verify_collect()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare q record; resp record; j jsonb; doc xml; art xml; p text; n_cached int := 0; n_verified int := 0; l record;
begin
  for q in select * from nfq_audit.ncbi_requests where collected_at is null and kind = 'summary' order by id loop
    select status_code, content into resp from net._http_response where id = q.net_request_id;
    if not found then continue; end if;
    update nfq_audit.ncbi_requests set collected_at = now(), status_code = resp.status_code where id = q.id;
    if resp.status_code <> 200 then continue; end if;
    j := resp.content::jsonb -> 'result';
    foreach p in array q.pmids loop
      insert into nfq_reference.pubmed_records(pmid, title, journal, pub_year, pub_types, found)
      values (p,
        nullif(j -> p ->> 'title', ''),
        nullif(j -> p ->> 'fulljournalname', ''),
        nullif(substring(j -> p ->> 'pubdate' from '^([12][0-9]{3})'), '')::int,
        (select array_agg(x) from jsonb_array_elements_text(j -> p -> 'pubtype') x),
        (j ? p) and not (j -> p ? 'error'))
      on conflict (pmid) do update set title = excluded.title, journal = excluded.journal, pub_year = excluded.pub_year,
        pub_types = excluded.pub_types, found = excluded.found, fetched_at = now();
      n_cached := n_cached + 1;
    end loop;
  end loop;
  for q in select * from nfq_audit.ncbi_requests where collected_at is null and kind = 'abstract' order by id loop
    select status_code, content into resp from net._http_response where id = q.net_request_id;
    if not found then continue; end if;
    update nfq_audit.ncbi_requests set collected_at = now(), status_code = resp.status_code where id = q.id;
    if resp.status_code <> 200 then continue; end if;
    doc := xmlparse(document regexp_replace(resp.content, '<!DOCTYPE[^>]*>', ''));
    foreach art in array xpath('/PubmedArticleSet/PubmedArticle', doc) loop
      p := (xpath('/PubmedArticle/MedlineCitation/PMID/text()', art))[1]::text;
      update nfq_reference.pubmed_records set abstract = (
        select string_agg(t::text, ' ') from unnest(xpath('/PubmedArticle/MedlineCitation/Article/Abstract/AbstractText//text()', art)) t)
       where pmid = p;
    end loop;
  end loop;
  for l in select e.id from public.evidence_links e
            where e.verification_status = 'unverified'
              and (e.resolved_pmid is null or exists (select 1 from nfq_reference.pubmed_records r where r.pmid = e.resolved_pmid)) loop
    perform public.nfq_evidence_verify_row(l.id);
    n_verified := n_verified + 1;
  end loop;
  return jsonb_build_object('cached', n_cached, 'verified', n_verified);
end $$;

-- Reviewer decision. Every reference needs one before it counts as evidence.
create or replace function public.nfq_evidence_review_decide(p_link_id bigint, p_decision text, p_note text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); role text := public.nfq_member_role(auth.uid()); txt text := nullif(btrim(p_note), '');
begin
  if uid is null or role not in ('reviewer','administrator') then
    raise exception 'Reviewer access is required' using errcode = '42501'; end if;
  if p_decision not in ('accepted','rejected') then
    raise exception 'Decision must be accepted or rejected' using errcode = '22023'; end if;
  if txt is null or length(txt) < 10 or length(txt) > 500 then
    raise exception 'A note of 10-500 characters is required' using errcode = '22023'; end if;
  update public.evidence_links set review_status = p_decision, reviewed_at = now()
   where id = p_link_id and review_status = 'pending';
  if not found then raise exception 'Reference not found or already decided' using errcode = 'P0002'; end if;
  insert into nfq_audit.evidence_reviews(link_id, decision, note, reviewer) values (p_link_id, p_decision, txt, uid);
  return jsonb_build_object('id', p_link_id, 'decision', p_decision, 'decidedAt', now());
end $$;

-- Review worklist for members: pending references with verification facts, the
-- earliest duplicate of the same variant+PMID, and how many variants share the PMID.
create or replace function public.nfq_evidence_review_worklist(p_limit int default 50)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or public.nfq_member_role(auth.uid()) is null then
    raise exception 'Membership required' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(to_jsonb(w) order by w.priority, w.id) from (
    select e.id, e.variant_id, v.legacy_name, e.title, e.indexed_title, e.indexed_year, e.indexed_journal,
           e.resolved_pmid as pmid, e.url, e.type, e.added_by, e.verification_status, e.matched_name,
           e.study_design, e.evidence_grade,
           (select min(d.id) from public.evidence_links d where d.variant_id = e.variant_id
              and d.resolved_pmid = e.resolved_pmid and d.id < e.id) as duplicate_of,
           (select count(distinct d.variant_id) from public.evidence_links d where d.resolved_pmid = e.resolved_pmid) as variants_sharing_pmid,
           case e.verification_status when 'variant_in_abstract' then 1 when 'component_in_abstract' then 2
                when 'not_in_abstract' then 3 when 'not_pubmed' then 4 else 5 end as priority
      from public.evidence_links e join public.variants v on v.id = e.variant_id
     where e.review_status = 'pending'
     order by priority, e.id
     limit greatest(1, least(coalesce(p_limit, 50), 200))) w), '[]'::jsonb);
end $$;

grant execute on function public.nfq_evidence_review_decide(bigint, text, text) to authenticated;
grant execute on function public.nfq_evidence_review_worklist(int) to authenticated;
