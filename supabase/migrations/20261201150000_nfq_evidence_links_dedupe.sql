-- Duplicate reference links: the same paper linked to the same variant more than once
-- (18 extra rows across 5 variants, all from the February 2026 import; none referenced
-- by reviews, claims, triage, proposals or audit records). Keep one row per
-- (variant, paper) — the row with a specific category first, then the oldest —
-- and stop it recurring with a unique index on the same identity.
-- Approved by B (product owner) on 2026-12-01.

create or replace function public.nfq_evidence_link_key(p_resolved_pmid text,p_pmid text,p_doi text,p_url text)
returns text language sql immutable parallel safe set search_path to ''
as $$ select coalesce(nullif(btrim(p_resolved_pmid),''),nullif(btrim(p_pmid),''),lower(nullif(btrim(p_doi),'')),lower(p_url)) $$;

with ranked as (
  select id,row_number() over (
    partition by variant_id,public.nfq_evidence_link_key(resolved_pmid,pmid,doi,url)
    order by (category is distinct from 'other') desc,id) rn
  from public.evidence_links)
delete from public.evidence_links e using ranked r where e.id=r.id and r.rn>1;

create unique index if not exists evidence_links_variant_paper_uniq
  on public.evidence_links (variant_id,public.nfq_evidence_link_key(resolved_pmid,pmid,doi,url));

-- Adopting a literature-watch hit must find an existing link by either PMID column.
do $$
declare src text;
begin
  src:=pg_get_functiondef('public.nfq_literature_hit_adopt(bigint)'::regprocedure);
  src:=replace(src,'where variant_id = h.variant_id and resolved_pmid = h.pmid limit 1',
                   'where variant_id = h.variant_id and (resolved_pmid = h.pmid or pmid = h.pmid) limit 1');
  execute src;
end $$;
