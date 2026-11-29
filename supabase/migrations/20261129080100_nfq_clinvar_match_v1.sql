-- Match catalogue variants to ClinVar (NM_000492.4) and record ClinVar classification.
-- Method 1 'cdna': normalised HGVS cDNA equality (transcript prefix and deleted-base letters dropped).
-- Method 2 'protein': exactly one NM_000492 record whose title carries the same p. name
--   (ClinVar writes some in-frame deletions in repeat notation, e.g. c.1516ATC[1] for I507del).
-- Ambiguous matches are not written. CFTR2 determination is left untouched; disagreements
-- between CFTR2 and ClinVar are listed in nfq_reference.variant_source_concordance.

create or replace function public.nfq_hgvs_cdna_key(p text)
returns text language sql immutable set search_path = '' as $$
  select nullif(regexp_replace(regexp_replace(regexp_replace(lower(btrim(coalesce(p,''))), '\s+', '', 'g'),
                '^.*?(c\.)', '\1'), '(del|dup)[acgt]+$', '\1'), '')
$$;

create table if not exists nfq_reference.variant_clinvar_match(
  variant_id bigint primary key references public.variants(id),
  variation_id bigint not null references nfq_reference.clinvar_records(variation_id),
  method text not null check (method in ('cdna','protein')),
  matched_at timestamptz not null default now());
alter table nfq_reference.variant_clinvar_match enable row level security;

create or replace function public.nfq_clinvar_match_all()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare n_cdna int; n_prot int; n_upd int;
begin
  insert into nfq_reference.variant_clinvar_match(variant_id, variation_id, method)
  select v.id, min(c.variation_id), 'cdna'
    from public.variants v
    join nfq_reference.clinvar_records c
      on c.title like 'NM_000492%'
     and public.nfq_hgvs_cdna_key(c.cdna) = public.nfq_hgvs_cdna_key(split_part(v.cdna_name, '|', 1))
   where v.cdna_name ~ '^c\.' and v.cdna_name !~ '^c\.\['
   group by v.id having count(distinct c.variation_id) = 1
  on conflict (variant_id) do update set variation_id = excluded.variation_id, method = 'cdna', matched_at = now();
  get diagnostics n_cdna = row_count;

  insert into nfq_reference.variant_clinvar_match(variant_id, variation_id, method)
  select v.id, min(c.variation_id), 'protein'
    from public.variants v
    join nfq_reference.clinvar_records c
      on c.title like 'NM_000492%' and position('(' || v.protein_name || ')' in c.title) > 0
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
revoke execute on function public.nfq_clinvar_match_all() from public, anon, authenticated;

-- CFTR2 determination vs ClinVar classification, for curator review.
create or replace view nfq_reference.variant_source_concordance as
select v.id variant_id, v.legacy_name, v.final_determination cftr2, v.clinvar_significance clinvar, v.clinvar_stars stars,
  case
    when v.clinvar_significance is null then 'no_clinvar'
    when v.final_determination is null or v.final_determination = 'No interpretation available' then 'cftr2_uninterpreted'
    when v.final_determination = 'CF-causing' and v.clinvar_significance ~* '^(pathogenic|likely pathogenic|pathogenic/likely pathogenic)' then 'agree'
    when v.final_determination = 'Non CF-causing' and v.clinvar_significance ~* '^(benign|likely benign|benign/likely benign)' then 'agree'
    when v.final_determination = 'Varying clinical consequence' then 'cftr2_varying'
    when v.clinvar_significance ~* 'conflicting' then 'clinvar_conflicting'
    when v.clinvar_significance ~* 'uncertain' then 'clinvar_uncertain'
    else 'disagree' end as concordance
from public.variants v;

-- v1.1: complex-allele ClinVar records (title "c.[...;...]") share their first component's
-- cDNA and must not compete with the single variant; "not provided" and non-disease
-- classifications are not disagreements.
