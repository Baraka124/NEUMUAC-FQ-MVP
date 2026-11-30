-- Field-level witnesses for curation: for each curatable field, the catalogue value
-- next to what CFTR2 (latest release) and the matched ClinVar record say. Read-only,
-- public reference data (same exposure as nfq_variant_sources). The comparison
-- (same / equivalent notation / different) is done by the client domain rules.
create or replace function public.nfq_variant_field_witnesses(p_variant_id bigint) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare v public.variants;c2 nfq_reference.cftr2_variant_list;cv nfq_reference.clinvar_records;latest date;last_listed date;
begin
  select * into v from public.variants where id=p_variant_id;
  if not found then return null; end if;
  select max(snapshot_date) into latest from nfq_reference.source_snapshots where source='cftr2';
  select * into c2 from nfq_reference.cftr2_variant_list where release=latest and legacy_name=v.legacy_name limit 1;
  if c2.legacy_name is null then
    select max(release) into last_listed from nfq_reference.cftr2_variant_list where legacy_name=v.legacy_name;
  end if;
  select r.* into cv from nfq_reference.variant_clinvar_match m join nfq_reference.clinvar_records r using(variation_id)
   where m.variant_id=v.id order by r.stars desc nulls last limit 1;
  return jsonb_build_object(
    'variantId',v.id,
    'catalogue',jsonb_build_object('legacy_name',v.legacy_name,'protein_name',v.protein_name,'cdna_name',v.cdna_name,'alt_names',v.alt_names),
    'cftr2',case when c2.legacy_name is null then jsonb_build_object('listed',false,'release',latest,'lastListedRelease',last_listed)
      else jsonb_build_object('listed',true,'release',c2.release,'legacy_name',c2.legacy_name,'protein_name',c2.protein_name,
        'cdna_name',c2.cdna_name,'alt_names',c2.alt_names) end,
    'clinvar',case when cv.variation_id is null then jsonb_build_object('listed',false)
      else jsonb_build_object('listed',true,'accession',cv.accession,'variationId',cv.variation_id,'title',cv.title,
        'cdna',cv.cdna,'proteinChange',cv.protein_change,'fetchedAt',cv.fetched_at) end);
end $$;
revoke all on function public.nfq_variant_field_witnesses(bigint) from public;
grant execute on function public.nfq_variant_field_witnesses(bigint) to anon,authenticated;
