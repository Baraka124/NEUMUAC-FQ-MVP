-- ClinVar match v1.1: exclude complex-allele records (title "c.[...]") from single-variant
-- matching; separate "not provided" and non-disease labels from true disagreements.
create or replace function public.nfq_clinvar_match_all()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare n_cdna int; n_prot int; n_upd int;
begin
  insert into nfq_reference.variant_clinvar_match(variant_id, variation_id, method)
  select v.id, min(c.variation_id), 'cdna'
    from public.variants v
    join nfq_reference.clinvar_records c
      on c.title like 'NM_000492%' and c.title not like '%:c.[%'
     and public.nfq_hgvs_cdna_key(c.cdna) = public.nfq_hgvs_cdna_key(split_part(v.cdna_name, '|', 1))
   where v.cdna_name ~ '^c\.' and v.cdna_name !~ '^c\.\['
   group by v.id having count(distinct c.variation_id) = 1
  on conflict (variant_id) do update set variation_id = excluded.variation_id, method = 'cdna', matched_at = now();
  get diagnostics n_cdna = row_count;

  insert into nfq_reference.variant_clinvar_match(variant_id, variation_id, method)
  select v.id, min(c.variation_id), 'protein'
    from public.variants v
    join nfq_reference.clinvar_records c
      on c.title like 'NM_000492%' and c.title not like '%:c.[%' and position('(' || v.protein_name || ')' in c.title) > 0
   where v.protein_name ~ '^p\.[A-Z][a-z]{2}[0-9]' and v.protein_name !~ '[\[;?]'
     and not exists (select 1 from nfq_reference.variant_clinvar_match m where m.variant_id = v.id)
   group by v.id having count(distinct c.variation_id) = 1
  on conflict (variant_id) do nothing;
  get diagnostics n_prot = row_count;

  update public.variants v
     set clinvar_id = c.accession, clinvar_significance = c.classification, clinvar_stars = c.stars,
         field_provenance = coalesce(v.field_provenance, '{}'::jsonb) || jsonb_build_object('clinvar',
           jsonb_build_object('source','NCBI ClinVar E-utilities','variation_id',c.variation_id,'method',m.method,
                              'review_status',c.review_status,'last_evaluated',c.last_evaluated,'fetched_at',c.fetched_at))
    from nfq_reference.variant_clinvar_match m join nfq_reference.clinvar_records c on c.variation_id = m.variation_id
   where m.variant_id = v.id
     and (v.clinvar_id is distinct from c.accession or v.clinvar_significance is distinct from c.classification
          or v.clinvar_stars is distinct from c.stars);
  get diagnostics n_upd = row_count;
  return jsonb_build_object('cdna', n_cdna, 'protein', n_prot, 'variants_updated', n_upd);
end $$;

create or replace view nfq_reference.variant_source_concordance as
select v.id variant_id, v.legacy_name, v.final_determination cftr2, v.clinvar_significance clinvar, v.clinvar_stars stars,
  case
    when v.clinvar_significance is null then 'no_clinvar'
    when v.clinvar_significance ~* '^not provided' then 'clinvar_not_provided'
    when v.final_determination is null or v.final_determination = 'No interpretation available' then 'cftr2_uninterpreted'
    when v.final_determination = 'CF-causing' and v.clinvar_significance ~* '^(pathogenic|likely pathogenic|pathogenic/likely pathogenic)' then 'agree'
    when v.final_determination = 'Non CF-causing' and v.clinvar_significance ~* '^(benign|likely benign|benign/likely benign)' then 'agree'
    when v.final_determination = 'Varying clinical consequence' then 'cftr2_varying'
    when v.clinvar_significance ~* 'conflicting' then 'clinvar_conflicting'
    when v.clinvar_significance ~* 'uncertain' then 'clinvar_uncertain'
    when v.clinvar_significance !~* '(pathogenic|benign)' then 'clinvar_other'
    else 'disagree' end as concordance
from public.variants v;

select public.nfq_clinvar_match_all();
