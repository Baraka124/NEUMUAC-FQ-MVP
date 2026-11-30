-- Name index across the catalogue, the latest CFTR2 release and the ClinVar CFTR snapshot:
-- every legacy name, protein, cDNA (multi-valued fields split) and alias, keyed by
-- nfq_reference.name_key(). Refreshed nightly (after the source refresh window).
create materialized view if not exists nfq_reference.variant_name_index as
with latest as (select max(release) r from nfq_reference.cftr2_variant_list),
raw as (
  select v.id as variant_id,'catalogue'::text origin,k.kind,btrim(k.raw) raw,null::text cftr2_legacy,null::bigint clinvar_variation_id
    from public.variants v cross join lateral (values ('legacy',v.legacy_name),('protein',v.protein_name)) k(kind,raw) where nullif(btrim(k.raw),'') is not null
  union all select v.id,'catalogue','cdna',btrim(x),null,null from public.variants v cross join lateral unnest(string_to_array(v.cdna_name,'|')) x where v.cdna_name is not null
  union all select v.id,'catalogue','alias',btrim(x),null,null from public.variants v cross join lateral unnest(regexp_split_to_array(v.alt_names,'\s*,(?![0-9])\s*')) x where v.alt_names is not null
  union all select v.id,'cftr2',k.kind,btrim(k.raw),c.legacy_name,null
    from nfq_reference.cftr2_variant_list c join latest on c.release=latest.r left join public.variants v on v.legacy_name=c.legacy_name
    cross join lateral (values ('legacy',c.legacy_name),('protein',c.protein_name)) k(kind,raw) where nullif(btrim(k.raw),'') is not null
  union all select v.id,'cftr2','cdna',btrim(x),c.legacy_name,null
    from nfq_reference.cftr2_variant_list c join latest on c.release=latest.r left join public.variants v on v.legacy_name=c.legacy_name
    cross join lateral unnest(string_to_array(c.cdna_name,'|')) x where c.cdna_name is not null
  union all select v.id,'cftr2','alias',btrim(x),c.legacy_name,null
    from nfq_reference.cftr2_variant_list c join latest on c.release=latest.r left join public.variants v on v.legacy_name=c.legacy_name
    cross join lateral unnest(regexp_split_to_array(c.alt_names,'\s*,(?![0-9])\s*')) x where c.alt_names is not null
  union all select m.variant_id,'clinvar',f.kind,f.raw,null,r.variation_id
    from nfq_reference.clinvar_records r left join nfq_reference.variant_clinvar_match m on m.variation_id=r.variation_id
    cross join lateral (values ('cdna',substring(r.title from ':(c\.[^\s(]+)')),('protein',substring(r.title from '\((p\.[^)]+)\)'))) f(kind,raw)
    where f.raw is not null and r.title not like '%:c.[%'
)
select distinct nfq_reference.name_key(raw) as key,raw,kind,origin,variant_id,cftr2_legacy,clinvar_variation_id
from raw where length(raw) between 2 and 200;

create unique index if not exists variant_name_index_uq on nfq_reference.variant_name_index
  (key,raw,kind,origin,coalesce(variant_id,0),coalesce(cftr2_legacy,''),coalesce(clinvar_variation_id,0));
create index if not exists variant_name_index_key on nfq_reference.variant_name_index(key);
create index if not exists variant_name_index_trgm on nfq_reference.variant_name_index using gin (key public.gin_trgm_ops);

select cron.schedule('nfq-name-index-refresh','7 4 * * *','refresh materialized view concurrently nfq_reference.variant_name_index')
where not exists (select 1 from cron.job where jobname='nfq-name-index-refresh');
