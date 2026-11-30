-- Literature watch v3: a name that is only part of a longer matched name in the same paper is not
-- a separate mention ("CFTRdele2,3" also produced "CFTRdele2" through the comma split).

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
      from cand c join nfq_audit.literature_name_index n on n.lname = c.tk join r on r.pmid = c.pmid),
  m2 as (select * from m)
  select distinct on (m.variant_id, m.pmid) p_run_id, m.variant_id, m.pmid, m.name, public.nfq_text_names_variant(m.t, m.name)
    from m
   where public.nfq_text_names_variant(m.txt, m.name)
     and not exists (select 1 from m2 where m2.pmid = m.pmid and m2.variant_id <> m.variant_id
                      and length(m2.name) > length(m.name) and position(lower(m.name) in lower(m2.name)) > 0
                      and public.nfq_text_names_variant(m2.txt, m2.name))
     and not exists (select 1 from public.evidence_links e where e.variant_id = m.variant_id and e.resolved_pmid = m.pmid)
   order by m.variant_id, m.pmid, public.nfq_text_names_variant(m.t, m.name) desc, length(m.name) desc
  on conflict (variant_id, pmid) do nothing;
  get diagnostics n_hits = row_count;

  update nfq_audit.literature_watch_runs set papers_read = papers_read + cardinality(pmids), hits = hits + n_hits where id = p_run_id;
  return jsonb_build_object('papers', cardinality(pmids), 'hits', n_hits);
end $$;


update nfq_audit.literature_hits h set status = 'dismissed', decided_at = now(),
  decision_note = 'Superseded: only part of a longer variant name in the same paper (matching rule corrected in v3).'
 where h.status in ('open','background') and exists (
   select 1 from nfq_audit.literature_hits o join nfq_reference.pubmed_records r on r.pmid = o.pmid
    where o.pmid = h.pmid and o.variant_id <> h.variant_id and length(o.matched_name) > length(h.matched_name)
      and position(lower(h.matched_name) in lower(o.matched_name)) > 0);
