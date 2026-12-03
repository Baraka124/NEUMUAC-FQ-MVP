-- One allele, every official source the platform holds, each with its own date and version.
-- Read-only. Shared by the genotype evidence passport and the Helios verification helper, so the
-- two can never disagree. Facts only: no verdict is computed here.
create or replace function nfq_audit.allele_evidence(p_variant bigint) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare a jsonb; keys text[]; b record;
begin
  a := nfq_audit.genotype_allele(p_variant);
  if a is null then return null; end if;
  select array_agg(distinct i.key) into keys from nfq_reference.variant_name_index i where i.variant_id = p_variant;
  select * into b from nfq_reference.burgel_2025_class_i where variant_id = p_variant limit 1;
  return jsonb_build_object(
    'allele', a,
    'euLabels', jsonb_build_object(
      'kalydecoMonotherapy', nfq_audit.label_list_hit('ema_kalydeco_monotherapy', a),
      'symkeviSecondAllele', nfq_audit.label_list_hit('ema_symkevi_second_allele', a),
      'alyftrekTable4', (select jsonb_agg(jsonb_build_object('name', t.name, 'clinical', t.clinical, 'frtOther', t.frt_other,
                           'nonCanonicalSplice', t.noncanonical_splice, 'complex', t.complex, 'hbe', t.hbe) order by t.name)
                         from nfq_reference.ema_alyftrek_table4 t where t.match_key = any(keys)),
      'source', 'EMA product information (Kalydeco, Symkevi SmPC 4.1; Alyftrek SmPC 5.1 Table 4)', 'checkedOn', '2026-12-03'),
    'usLabels', jsonb_build_object(
      'trikaftaTable6', a->'fdaTable6',
      'kalydecoTable3', nfq_audit.label_list_hit('fda_kalydeco_table3_named', a),
      'kalydecoTable3Complete', false,
      'source', 'FDA prescribing information (Trikafta Table 6 and Kalydeco Table 3, revision 03/2026)'),
    'classI', case when b.name is null then jsonb_build_object('listed', false, 'source', 'Burgel PR et al. eClinicalMedicine 2025;88:103476, Tables 3-4')
      else jsonb_build_object('listed', true, 'name', b.name, 'group', b.burgel_group,
        'meaning', case b.burgel_group when 'T' then 'True class I (no CFTR protein)' when 'R' then 'Exceptional class I, probably ETI-responsive'
                   when 'X' then 'Exceptional class I, probably non-responsive' when 'E' then 'Exceptional class I, no ETI data' else 'Listed' end,
        'variantType', b.variant_type, 'frenchProgramme', b.french_programme_evidence, 'source', b.source) end,
    'laboratory', jsonb_build_object(
      'bihler2026', (select jsonb_agg(jsonb_build_object('name', t.name, 'response', t.response, 'spliceFlag', t.splice_flag, 'cftr2Alleles', t.cftr2_alleles) order by t.name)
                     from nfq_reference.bihler_2026_vti t where t.match_key = any(keys)),
      'source', 'Bihler H et al. J Cyst Fibros 2026, doi:10.1016/j.jcf.2026.08.010, Table 1 (FRT, vanzacaftor/tezacaftor/ivacaftor)'),
    'computedAt', now());
end $$;
revoke all on function nfq_audit.allele_evidence(bigint) from public, anon, authenticated;

create or replace function public.nfq_allele_evidence(p_variant bigint) returns jsonb
language sql stable security definer set search_path to '' as $$ select nfq_audit.allele_evidence(p_variant) $$;
revoke all on function public.nfq_allele_evidence(bigint) from public;
grant execute on function public.nfq_allele_evidence(bigint) to anon, authenticated;
