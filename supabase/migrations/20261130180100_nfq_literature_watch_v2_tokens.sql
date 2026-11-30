-- Literature watch v2: match by tokens instead of scanning every name against every abstract.
-- The first run hit the statement timeout: 200 abstracts x 8,000 names of substring search.
-- Now the text is split into tokens (whitespace and '/', surrounding punctuation trimmed, plus the
-- pieces between commas and hyphens), tokens are joined to an index of matchable names by
-- equality, and each candidate is still confirmed by the whole-token rule. Same matches, a hash join.
-- Also: p_status 'any' lists every status (GET requests cannot send null).

create materialized view if not exists nfq_audit.literature_name_index as
  with n as (
    select v.id, x from public.variants v, unnest(public.nfq_variant_report_names(v.id)) x
     where x ~ '[0-9]' and x ~ '[A-Za-z]' and x !~ '[[:space:];]' and length(x) >= 4)
  select min(id) as variant_id, min(x) as name, lower(x) as lname from n group by lower(x) having count(distinct id) = 1;
create unique index if not exists literature_name_index_lname on nfq_audit.literature_name_index(lname);
revoke all on nfq_audit.literature_name_index from public, anon, authenticated;

create or replace function public.nfq_literature_watch_begin() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s date; e date := current_date; rid bigint; q text;
begin
  if exists (select 1 from nfq_audit.literature_watch_runs where status = 'running' and started_at > now() - interval '30 minutes') then
    raise exception 'A literature run is already in progress' using errcode = '55P03'; end if;
  update nfq_audit.literature_watch_runs set status = 'failed', finished_at = now(), error = 'Did not finish within 30 minutes'
   where status = 'running';
  refresh materialized view concurrently nfq_audit.literature_name_index;
  select max(window_end) into s from nfq_audit.literature_watch_runs where status = 'completed';
  s := coalesce(s, e - 90);
  if s >= e then return jsonb_build_object('runId', null, 'note', 'Already up to date'); end if;
  q := nfq_audit.literature_query(s, e);
  insert into nfq_audit.literature_watch_runs(window_start, window_end, query) values (s, e, q) returning id into rid;
  return jsonb_build_object('runId', rid, 'query', q, 'from', s, 'to', e);
end $$;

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

  insert into nfq_audit.literature_hits(run_id, variant_id, pmid, matched_name, in_title)
  with r as materialized (
    select pmid, coalesce(title,'') t, coalesce(title,'') || ' ' || coalesce(abstract,'') txt
      from nfq_reference.pubmed_records where pmid = any(pmids)),
  tok as materialized (
    select distinct r.pmid, lower(btrim(x, '()[]{},;:."''')) tk
      from r, regexp_split_to_table(r.txt, '[[:space:]/]+') x),
  cand as (
    select pmid, tk from tok
    union
    select tok.pmid, btrim(y, '()[]{},;:."''') from tok, regexp_split_to_table(tok.tk, '[,-]') y where tok.tk ~ '[,-]'),
  m as (
    select distinct r.pmid, n.variant_id, n.name, r.t, r.txt
      from cand c join nfq_audit.literature_name_index n on n.lname = c.tk join r on r.pmid = c.pmid)
  select distinct on (m.variant_id, m.pmid) p_run_id, m.variant_id, m.pmid, m.name, public.nfq_text_names_variant(m.t, m.name)
    from m
   where public.nfq_text_names_variant(m.txt, m.name)
     and not exists (select 1 from public.evidence_links e where e.variant_id = m.variant_id and e.resolved_pmid = m.pmid)
   order by m.variant_id, m.pmid, public.nfq_text_names_variant(m.t, m.name) desc, length(m.name) desc
  on conflict (variant_id, pmid) do nothing;
  get diagnostics n_hits = row_count;

  update nfq_audit.literature_watch_runs set papers_read = papers_read + cardinality(pmids), hits = hits + n_hits where id = p_run_id;
  return jsonb_build_object('papers', cardinality(pmids), 'hits', n_hits);
end $$;

create or replace function public.nfq_literature_hits_list(p_status text default 'open', p_variant_id bigint default null,
  p_limit int default 50, p_offset int default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare st text := nullif(nullif(p_status, 'any'), '');
begin
  if auth.uid() is null or public.nfq_member_role(auth.uid()) is null then
    raise exception 'A research account is required' using errcode = '42501'; end if;
  return jsonb_build_object(
    'total', (select count(*) from nfq_audit.literature_hits h
               where (st is null or h.status = st) and (p_variant_id is null or h.variant_id = p_variant_id)),
    'counts', (select coalesce(jsonb_object_agg(status, n), '{}'::jsonb) from (
               select h.status, count(*) n from nfq_audit.literature_hits h
                where p_variant_id is null or h.variant_id = p_variant_id group by h.status) c),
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
       where (st is null or h.status = st) and (p_variant_id is null or h.variant_id = p_variant_id)
       order by h.in_title desc, h.created_at desc, h.id
       limit greatest(1, least(coalesce(p_limit, 50), 200)) offset greatest(0, coalesce(p_offset, 0))) y), '[]'::jsonb));
end $$;
