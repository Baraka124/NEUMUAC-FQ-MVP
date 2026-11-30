-- Genotype answer: two alleles -> each allele's official verdicts and the two highly effective
-- modulators under the FDA label and under the EU (EMA) authorisation, side by side.
-- Stores nothing about the person: the genotype exists only in the request and the answer.
--
-- Label rules (verified 30 Nov 2026 against the official texts):
--  * ETI, FDA (Trikafta): age >= 2, at least one F508del or a mutation responsive per label
--    Table 6 (held in nfq_reference.fda_trikafta_table6, revision noted per row).
--  * ETI, EU (Kaftrio + Kalydeco): age >= 2, at least one non-class I mutation
--    (CHMP opinion 27 Feb 2025, extension of indication).
--  * Alyftrek, FDA: age >= 6, at least one F508del or another responsive mutation per the
--    Alyftrek label table. That table is not held here, so only F508del is decided; any other
--    genotype is "check the label", never "not eligible".
--  * Alyftrek, EU: age >= 6, at least one non-class I mutation (authorised 30 June 2025).
-- Class comes from the curated catalogue. The EU texts define class I as mutations producing no
-- CFTR protein; an unrecorded class leaves the EU answer undetermined. A qualifying allele that
-- CFTR2 does not list as CF-causing is flagged for the CF team.

create or replace function nfq_audit.genotype_allele(p_id bigint) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', v.id, 'legacyName', v.legacy_name, 'proteinName', v.protein_name, 'cdnaName', v.cdna_name,
    'cftrClass', nullif(btrim(coalesce(v.cftr_class, '')), ''),
    'f508del', upper(btrim(coalesce(v.legacy_name, ''))) = 'F508DEL' or upper(btrim(coalesce(v.protein_name, ''))) = 'P.PHE508DEL',
    'fdaTable6', (select jsonb_build_object('name', t.name, 'sublist', t.sublist, 'revision', t.label_revision, 'source', t.source)
                    from nfq_reference.fda_trikafta_table6 t
                    join nfq_reference.variant_name_index i on i.key = nfq_reference.name_key(t.name)
                   where i.variant_id = v.id
                   order by t.sublist = 'clinical' desc limit 1),
    'sources', public.nfq_variant_sources(v.id))
  from public.variants v where v.id = p_id
$$;
revoke execute on function nfq_audit.genotype_allele(bigint) from public, anon, authenticated;

create or replace function public.nfq_genotype_answer(p_allele1 bigint, p_allele2 bigint) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare a jsonb; b jsonb; al jsonb[]; x jsonb;
  us_eti text; us_eti_basis text; us_aly text; us_aly_basis text; eu text; eu_basis text; eu_flag text := null;
  f508 int := 0; t6 jsonb := null; t6_allele int; nonI int := null; unknown_cls boolean := false; i int;
begin
  if p_allele1 is null or p_allele2 is null then raise exception 'Two variant ids are required' using errcode = '22023'; end if;
  a := nfq_audit.genotype_allele(p_allele1); b := nfq_audit.genotype_allele(p_allele2);
  if a is null or b is null then raise exception 'Unknown variant id' using errcode = 'P0002'; end if;
  al := array[a, b];
  for i in 1..2 loop
    x := al[i];
    if (x->>'f508del')::boolean then f508 := coalesce(nullif(f508, 0), i); end if;
    if t6 is null and jsonb_typeof(x->'fdaTable6') = 'object' then t6 := x->'fdaTable6'; t6_allele := i; end if;
    if x->>'cftrClass' is null then unknown_cls := true;
    elsif x->>'cftrClass' <> 'I' and nonI is null then nonI := i; end if;
  end loop;

  if f508 > 0 then us_eti := 'eligible'; us_eti_basis := 'Allele ' || f508 || ' is F508del.';
  elsif t6 is not null then us_eti := 'eligible';
    us_eti_basis := 'Allele ' || t6_allele || ' is listed in label Table 6 as ' || (t6->>'name') || ' (' ||
      case t6->>'sublist' when 'clinical' then 'clinical data' else 'in vitro data' end || ', revision ' || (t6->>'revision') || ').';
  else us_eti := 'not_eligible'; us_eti_basis := 'Neither allele is F508del or listed in label Table 6 (revision ' ||
      coalesce((select max(label_revision) from nfq_reference.fda_trikafta_table6), 'unknown') || ').';
  end if;

  if f508 > 0 then us_aly := 'eligible'; us_aly_basis := 'Allele ' || f508 || ' is F508del.';
  else us_aly := 'check'; us_aly_basis := 'No F508del. The Alyftrek label lists other responsive mutations in its own table, which this platform does not hold: check the label.';
  end if;

  if nonI is not null then eu := 'eligible';
    eu_basis := 'Allele ' || nonI || ' is class ' || (al[nonI]->>'cftrClass') || ' in the catalogue (not class I).';
    if coalesce(al[nonI]->'sources'->'cftr2'->>'value', '') <> 'CF-causing' then
      eu_flag := 'The qualifying allele is ' || coalesce('"' || (al[nonI]->'sources'->'cftr2'->>'value') || '" in CFTR2', 'not listed in CFTR2') ||
                 ', not CF-causing. Confirm with the CF team that it explains the disease.';
    end if;
  elsif unknown_cls then eu := 'undetermined';
    eu_basis := 'The CFTR class of ' || case when (a->>'cftrClass') is null and (b->>'cftrClass') is null then 'both alleles is'
      when (a->>'cftrClass') is null then 'allele 1 is' else 'allele 2 is' end || ' not recorded, so the non-class I rule cannot be applied.';
  else eu := 'not_eligible'; eu_basis := 'Both alleles are class I in the catalogue (no CFTR protein produced).';
  end if;

  return jsonb_build_object(
    'rule', 'genotype-answer-v1', 'computedAt', now(), 'phaseAssumed', 'trans',
    'alleles', jsonb_build_array(a, b),
    'regimens', jsonb_build_array(
      jsonb_build_object('id', 'eti', 'name', 'Elexacaftor / tezacaftor / ivacaftor',
        'us', jsonb_build_object('product', 'Trikafta', 'status', us_eti, 'basis', us_eti_basis, 'minAge', 2,
               'source', coalesce(t6->>'source', (select min(source) from nfq_reference.fda_trikafta_table6))),
        'eu', jsonb_build_object('product', 'Kaftrio + Kalydeco', 'status', eu, 'basis', eu_basis, 'flag', eu_flag, 'minAge', 2,
               'source', 'https://www.ema.europa.eu/en/medicines/human/EPAR/kaftrio')),
      jsonb_build_object('id', 'alyftrek', 'name', 'Vanzacaftor / tezacaftor / deutivacaftor',
        'us', jsonb_build_object('product', 'Alyftrek', 'status', us_aly, 'basis', us_aly_basis, 'minAge', 6,
               'source', 'https://www.accessdata.fda.gov/drugsatfda_docs/label/2026/218730s003lbl.pdf'),
        'eu', jsonb_build_object('product', 'Alyftrek', 'status', eu, 'basis', eu_basis, 'flag', eu_flag, 'minAge', 6,
               'source', 'https://www.ema.europa.eu/en/medicines/human/EPAR/alyftrek'))),
    'jurisdictionNote', 'In Spain the EU (EMA) marketing authorisation applies. The FDA label is shown for comparison.',
    'notice', 'Label rules applied to the catalogue record for clinician and MDT review. Not a prescription; age, phase (assumed in trans) and the full product information must be checked.');
end $$;
revoke execute on function public.nfq_genotype_answer(bigint, bigint) from public;
grant execute on function public.nfq_genotype_answer(bigint, bigint) to anon, authenticated;
