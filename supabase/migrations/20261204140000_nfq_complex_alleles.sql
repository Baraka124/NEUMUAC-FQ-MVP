-- Complex alleles (several variants in cis on one chromosome).
-- Regulators treat a complex allele as its own allele: FDA Trikafta Table 6 lists F508del;R1438W
-- separately (in vitro) and EMA Alyftrek SmPC Table 4 lists 31 complex alleles. So a complex allele
-- that contains F508del is NOT taken as "an F508del mutation" automatically: the answer says
-- "check" and names the allele, unless the label lists that exact complex allele.
-- A component that is class I (no full-length protein) makes the whole allele class I-like.
-- Published response evidence per complex allele is shown as a flag; it never changes the label status.

create table if not exists nfq_reference.complex_allele_evidence(
  id bigint generated always as identity primary key,
  name text not null,
  name_key text generated always as (nfq_reference.name_key(name)) stored,
  regimen_id text not null check (regimen_id in ('eti','alyftrek','ivacaftor','tezacaftor_ivacaftor','lumacaftor_ivacaftor')),
  finding text not null check (finding in ('reduced','responds','mixed')),
  summary text not null,
  citation text not null,
  url text not null check (url like 'https://%'),
  checked_on date not null
);
alter table nfq_reference.complex_allele_evidence enable row level security;
revoke all on nfq_reference.complex_allele_evidence from public, anon, authenticated;
create index if not exists complex_allele_evidence_key on nfq_reference.complex_allele_evidence(name_key);

insert into nfq_reference.complex_allele_evidence(name, regimen_id, finding, summary, citation, url, checked_on) values
('L467F;F508del','eti','reduced',
 'Two patients with this allele and a minimal-function variant had no benefit from elexacaftor/tezacaftor/ivacaftor; their nasal epithelia showed no rescue. A 2026 case report describes long-term clinical benefit despite unchanged chloride biomarkers.',
 'Sondo E et al. Int J Mol Sci 2022;23:3175 (PMID 35328596)', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC8952007/', '2026-12-04'),
('L467F;F508del','alyftrek','reduced',
 'No clinical data for vanzacaftor/tezacaftor/deutivacaftor. The allele did not respond to elexacaftor/tezacaftor/ivacaftor (Sondo 2022); treat response as uncertain.',
 'Sondo E et al. Int J Mol Sci 2022;23:3175 (PMID 35328596)', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC8952007/', '2026-12-04'),
('L467F;F508del','lumacaftor_ivacaftor','reduced',
 'One child (L467F;F508del / F508del) had no change in sweat chloride (106 to 101) and lost 10 FEV1 points after 4 weeks of lumacaftor/ivacaftor.',
 'Case series, J Pers Med 2022;12:1421', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC9504164/', '2026-12-04'),
('F508del;I1027T','eti','responds',
 'One patient responded to elexacaftor/tezacaftor/ivacaftor at 4 weeks: sweat chloride 104 to 64 mmol/L, FEV1 +9 points.',
 'Case series, J Pers Med 2022;12:1421', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC9504164/', '2026-12-04'),
('A238V;F508del','tezacaftor_ivacaftor','responds',
 'One patient responded to tezacaftor/ivacaftor at 4 weeks: sweat chloride 51 to 13 mEq/L, FEV1 80% to 87%.',
 'Case series, J Pers Med 2022;12:1421', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC9504164/', '2026-12-04');

-- Catalogue corrections, from the components and the evidence above.
-- F508del;I1027T: F508del is a class II defect and I1027T a missense change, so no component stops
-- protein production: class II, not class I. One patient responded to ETI: not "non_responsive".
update public.variants set cftr_class = 'II', eti_prediction = 'unknown'
 where id = 2323 and legacy_name = 'F508del;I1027T' and cftr_class = 'I';
-- L467F;F508del: no rescue by ETI in patients and nasal epithelia (Sondo 2022): not "responsive".
update public.variants set eti_prediction = 'non_responsive'
 where id = 540 and legacy_name = 'L467F;F508del' and eti_prediction = 'responsive';

-- The components of a complex allele, resolved to catalogue records where possible.
-- Poly-T / TG tract descriptors (5T, TG12) describe an intron-9 haplotype, not a second variant.
create or replace function nfq_audit.complex_allele(p_id bigint) returns jsonb
language sql stable security definer set search_path to '' as $$
  with v as (select id, legacy_name from public.variants where id = p_id),
  parts as (
    select ord, btrim(p) part from v, unnest(string_to_array(v.legacy_name, ';')) with ordinality as t(p, ord)
    where btrim(p) <> '' and btrim(p) !~* '^(\d+T|TG\d+)$'),
  resolved as (
    select p.ord, p.part,
      (select c.id from nfq_reference.variant_name_index i join public.variants c on c.id = i.variant_id
        where i.key = nfq_reference.name_key(p.part) and c.id <> p_id order by (i.origin = 'catalogue') desc, c.id limit 1) cid
    from parts p)
  select case when count(*) < 2 then null else jsonb_build_object(
    'components', jsonb_agg(jsonb_build_object('name', r.part, 'variantId', r.cid, 'cftrClass', c.cftr_class,
                     'nullChange', (nfq_reference.null_prediction(c.cdna_name, c.protein_name)->>'category') = 'null') order by r.ord),
    'containsF508del', bool_or(upper(r.part) = 'F508DEL'),
    'nullComponent', coalesce(bool_or(c.cftr_class = 'I' or (nfq_reference.null_prediction(c.cdna_name, c.protein_name)->>'category') = 'null'), false),
    'evidence', (select coalesce(jsonb_agg(jsonb_build_object('regimenId', e.regimen_id, 'finding', e.finding, 'summary', e.summary,
                     'citation', e.citation, 'url', e.url) order by e.id), '[]'::jsonb)
                   from nfq_reference.complex_allele_evidence e, v where e.name_key = nfq_reference.name_key(v.legacy_name)))
  end
  from resolved r left join public.variants c on c.id = r.cid
$$;
revoke all on function nfq_audit.complex_allele(bigint) from public, anon, authenticated;

create or replace function nfq_audit.genotype_allele(p_id bigint) returns jsonb
language sql stable security definer set search_path to '' as $$
  select jsonb_build_object(
    'id', v.id, 'legacyName', v.legacy_name, 'proteinName', v.protein_name, 'cdnaName', v.cdna_name,
    'cftrClass', nullif(btrim(coalesce(v.cftr_class, '')), ''),
    'f508del', upper(btrim(coalesce(v.legacy_name, ''))) = 'F508DEL' or upper(btrim(coalesce(v.protein_name, ''))) = 'P.PHE508DEL',
    'fdaTable6', (select jsonb_build_object('name', t.name, 'sublist', t.sublist, 'revision', t.label_revision, 'source', t.source)
                    from nfq_reference.fda_trikafta_table6 t
                    join nfq_reference.variant_name_index i on i.key = nfq_reference.name_key(t.name)
                   where i.variant_id = v.id
                   order by t.sublist = 'clinical' desc limit 1),
    'predictedNull', nfq_reference.null_prediction(v.cdna_name, v.protein_name),
    'complex', nfq_audit.complex_allele(v.id),
    'sources', public.nfq_variant_sources(v.id))
  from public.variants v where v.id = p_id
$$;

-- Published response evidence for the complex alleles of a genotype, for one regimen.
create or replace function nfq_audit.complex_evidence(p_a jsonb, p_b jsonb, p_regimen text) returns jsonb
language sql immutable set search_path to '' as $$
  select coalesce(jsonb_agg(e || jsonb_build_object('allele', x.ord, 'alleleName', x.al->>'legacyName') order by x.ord), '[]'::jsonb)
  from (values (1, p_a), (2, p_b)) x(ord, al)
  cross join lateral jsonb_array_elements(coalesce(x.al->'complex'->'evidence', '[]'::jsonb)) e
  where e->>'regimenId' = p_regimen
$$;

create or replace function public.nfq_genotype_answer(p_allele1 bigint, p_allele2 bigint) returns jsonb
language plpgsql stable security definer set search_path to '' as $function$
declare a jsonb; b jsonb; al jsonb[]; x jsonb; cx jsonb;
  us_eti text; us_eti_basis text; us_aly text; us_aly_basis text; eu text; eu_basis text; eu_flag text := null;
  f508 int := 0; f508n int := 0; cis int := 0; cisn int := 0; cis_name text; kal1 text; kal2 text; kal_us1 text; kal_us2 text; sym_other text;
  k_eu text; k_eu_basis text; k_eu_flag text := null; k_us text; k_us_basis text; s_eu text; s_eu_basis text; s_us text; s_us_basis text; o text; o_basis text;
  t6 jsonb := null; t6_allele int; nonI int := null; nonI_pred boolean := false; nonI_cis boolean := false; unknown_cls boolean := false; i int; pc text; cls text;
  cx_null boolean; complex_note text := null; cis_note text;
begin
  if p_allele1 is null or p_allele2 is null then raise exception 'Two variant ids are required' using errcode = '22023'; end if;
  a := nfq_audit.genotype_allele(p_allele1); b := nfq_audit.genotype_allele(p_allele2);
  if a is null or b is null then raise exception 'Unknown variant id' using errcode = 'P0002'; end if;
  al := array[a, b];
  for i in 1..2 loop
    x := al[i]; cx := x->'complex'; cx_null := coalesce((cx->>'nullComponent')::boolean, false);
    if (x->>'f508del')::boolean then f508 := coalesce(nullif(f508, 0), i); f508n := f508n + 1; end if;
    if t6 is null and jsonb_typeof(x->'fdaTable6') = 'object' then t6 := x->'fdaTable6'; t6_allele := i; end if;
    -- A complex allele with F508del in cis (and no component stopping protein production) that the
    -- label does not list by name: counted apart, never silently as F508del.
    if cx is not null and (cx->>'containsF508del')::boolean and not cx_null and jsonb_typeof(x->'fdaTable6') is distinct from 'object' then
      cis := coalesce(nullif(cis, 0), i); cisn := cisn + 1; cis_name := x->>'legacyName';
    end if;
    if cx is not null then
      complex_note := concat_ws(' ', complex_note, 'Allele ' || i || ' (' || (x->>'legacyName') || ') is a complex allele: several variants in cis. Response to modulators can differ from that of its parts.');
    end if;
    -- Class used by the EU non-class I rule. A complex allele with a component that stops protein
    -- production behaves as class I; one whose record has no class but contains F508del is class II-like.
    cls := x->>'cftrClass'; pc := x->'predictedNull'->>'category';
    if cx_null then cls := 'I';
    elsif cls is null and cx is not null and (cx->>'containsF508del')::boolean then
      if nonI is null or nonI_pred then nonI := i; nonI_pred := false; nonI_cis := true; end if;
      continue;
    end if;
    if cls is null then
      if pc = 'not_null' and nonI is null then nonI := i; nonI_pred := true;
      elsif pc is distinct from 'null' then unknown_cls := true; end if;
    elsif cls <> 'I' and (nonI is null or nonI_pred) then nonI := i; nonI_pred := false; nonI_cis := false; end if;
  end loop;

  cis_note := case when cis > 0 then 'Allele ' || cis || ' is the complex allele ' || cis_name ||
    ', which includes F508del. The labels list some complex alleles separately (for example F508del;R1438W); this one is not listed, so whether it meets the F508del criterion is a clinical judgement.' end;

  if f508 > 0 then us_eti := 'eligible'; us_eti_basis := 'Allele ' || f508 || ' is F508del.';
  elsif t6 is not null then us_eti := 'eligible';
    us_eti_basis := 'Allele ' || t6_allele || ' is listed in label Table 6 as ' || (t6->>'name') || ' (' ||
      case t6->>'sublist' when 'clinical' then 'clinical data' else 'in vitro data' end || ', revision ' || (t6->>'revision') || ').';
  elsif cis > 0 then us_eti := 'check'; us_eti_basis := cis_note;
  else us_eti := 'not_eligible'; us_eti_basis := 'Neither allele is F508del or listed in label Table 6 (revision ' ||
      coalesce((select max(label_revision) from nfq_reference.fda_trikafta_table6), 'unknown') || ').';
  end if;

  if f508 > 0 then us_aly := 'eligible'; us_aly_basis := 'Allele ' || f508 || ' is F508del.';
  elsif cis > 0 then us_aly := 'check'; us_aly_basis := cis_note;
  else us_aly := 'check'; us_aly_basis := 'No F508del. The Alyftrek label lists other responsive mutations in its own table, which this platform does not hold: check the label.';
  end if;

  if nonI is not null then eu := 'eligible';
    eu_basis := case
      when nonI_cis then 'Allele ' || nonI || ' is the complex allele ' || (al[nonI]->>'legacyName') || ', which includes F508del (class II) and no change that stops protein production: not class I.'
      when nonI_pred then 'Allele ' || nonI || ' has no recorded class but is predicted not class I: ' || lower(left(al[nonI]->'predictedNull'->>'basis', 1)) || substr(al[nonI]->'predictedNull'->>'basis', 2) || '. The EU texts define class I as mutations producing no CFTR protein.'
      else 'Allele ' || nonI || ' is class ' || (al[nonI]->>'cftrClass') || ' in the catalogue (not class I).' end;
    if coalesce(al[nonI]->'sources'->'cftr2'->>'value', '') <> 'CF-causing' then
      eu_flag := 'The qualifying allele is ' || coalesce('listed in CFTR2 as "' || (al[nonI]->'sources'->'cftr2'->>'value') || '"', 'not listed in CFTR2') ||
                 '. Confirm with the CF team that it explains the disease.';
    end if;
  elsif unknown_cls then eu := 'undetermined';
    eu_basis := 'The CFTR class of ' || case when (a->>'cftrClass') is null and (b->>'cftrClass') is null then 'both alleles is'
      when (a->>'cftrClass') is null then 'allele 1 is' else 'allele 2 is' end || ' not recorded and cannot be predicted from the change, so the non-class I rule cannot be applied.';
  else eu := 'not_eligible'; eu_basis := case
      when coalesce((a->'complex'->>'nullComponent')::boolean, false) or coalesce((b->'complex'->>'nullComponent')::boolean, false)
        then 'Neither allele qualifies: ' || concat_ws('; ',
          case when coalesce((a->'complex'->>'nullComponent')::boolean, false) then 'allele 1 is a complex allele with a change that stops protein production' else 'allele 1 is class I' end,
          case when coalesce((b->'complex'->>'nullComponent')::boolean, false) then 'allele 2 is a complex allele with a change that stops protein production' else 'allele 2 is class I' end) || '.'
      when (a->>'cftrClass') is null or (b->>'cftrClass') is null
      then 'Both alleles are class I (no CFTR protein produced): ' || concat_ws('; ', case when (a->>'cftrClass') is null then 'allele 1 predicted from the change, ' || lower(left(a->'predictedNull'->>'basis', 1)) || substr(a->'predictedNull'->>'basis', 2) else 'allele 1 recorded as class I' end,
        case when (b->>'cftrClass') is null then 'allele 2 predicted from the change, ' || lower(left(b->'predictedNull'->>'basis', 1)) || substr(b->'predictedNull'->>'basis', 2) else 'allele 2 recorded as class I' end) || '.'
      else 'Both alleles are class I in the catalogue (no CFTR protein produced).' end;
  end if;

  kal1 := nfq_audit.label_list_hit('ema_kalydeco_monotherapy', a); kal2 := nfq_audit.label_list_hit('ema_kalydeco_monotherapy', b);
  if coalesce(kal1, kal2) is not null then k_eu := 'eligible';
    k_eu_basis := 'Allele ' || case when kal1 is not null then '1 is ' || kal1 else '2 is ' || kal2 end || ', named in the EU monotherapy indication (R117H or a gating mutation). Granules from 1 month (3 kg to under 25 kg); tablets from 6 years (25 kg or more).';
    if 'R117H' in (coalesce(kal1,''), coalesce(kal2,'')) then k_eu_flag := 'For R117H the EU text asks for the poly-T phase to be determined following local clinical recommendations.'; end if;
  else k_eu := 'not_eligible'; k_eu_basis := 'Neither allele is R117H or one of the nine gating mutations named in the EU monotherapy indication.'; end if;
  kal_us1 := nfq_audit.label_list_hit('fda_kalydeco_table3_named', a); kal_us2 := nfq_audit.label_list_hit('fda_kalydeco_table3_named', b);
  if coalesce(kal_us1, kal_us2) is not null then k_us := 'eligible';
    k_us_basis := 'Allele ' || case when kal_us1 is not null then '1 is ' || kal_us1 else '2 is ' || kal_us2 end || ', listed in label Table 3 (revision 03/2026). From 1 month.';
  elsif f508n = 2 then k_us := 'not_eligible'; k_us_basis := 'Both alleles are F508del, which is not listed in label Table 3 (revision 03/2026).';
  else k_us := 'check'; k_us_basis := 'Label Table 3 lists further ivacaftor-responsive mutations that this platform does not hold: check the label.'; end if;

  if f508n = 2 then s_eu := 'eligible'; s_eu_basis := 'Both alleles are F508del.';
  elsif f508n + cisn = 2 then s_eu := 'check'; s_eu_basis := cis_note;
  elsif f508 > 0 then
    sym_other := nfq_audit.label_list_hit('ema_symkevi_second_allele', al[3 - f508]);
    if sym_other is not null then s_eu := 'eligible'; s_eu_basis := 'Allele ' || f508 || ' is F508del and allele ' || (3 - f508) || ' is ' || sym_other || ', one of the fourteen named in the EU indication.';
    else s_eu := 'not_eligible'; s_eu_basis := 'Allele ' || f508 || ' is F508del, but allele ' || (3 - f508) || ' is not one of the fourteen mutations named in the EU indication.'; end if;
  elsif cis > 0 and nfq_audit.label_list_hit('ema_symkevi_second_allele', al[3 - cis]) is not null then
    s_eu := 'check'; s_eu_basis := cis_note;
  else s_eu := 'not_eligible'; s_eu_basis := 'The EU indication requires at least one F508del allele; neither allele is F508del.'; end if;
  if f508n = 2 then s_us := 'eligible'; s_us_basis := 'Both alleles are F508del.';
  else s_us := 'check'; s_us_basis := coalesce(cis_note || ' ', '') || 'Not F508del homozygous. Label Table 6 lists responsive mutations that this platform does not hold: check the label.'; end if;

  if f508n = 2 then o := 'eligible'; o_basis := 'Both alleles are F508del.';
  elsif f508n + cisn = 2 then o := 'check'; o_basis := cis_note || ' The indication is F508del homozygous.';
  else o := 'not_eligible'; o_basis := 'Only F508del homozygous genotypes are indicated.'; end if;

  return jsonb_build_object(
    'rule', 'genotype-answer-v4', 'computedAt', now(), 'phaseAssumed', 'trans',
    'alleles', jsonb_build_array(a, b),
    'regimens', jsonb_build_array(
      jsonb_build_object('id', 'eti', 'name', 'Elexacaftor / tezacaftor / ivacaftor', 'complexEvidence', nfq_audit.complex_evidence(a, b, 'eti'),
        'us', jsonb_build_object('product', 'Trikafta', 'status', us_eti, 'basis', us_eti_basis, 'flag', complex_note, 'minAge', 2,
               'source', coalesce(t6->>'source', (select min(source) from nfq_reference.fda_trikafta_table6))),
        'eu', jsonb_build_object('product', 'Kaftrio + Kalydeco', 'status', eu, 'basis', eu_basis, 'flag', nullif(concat_ws(' ', eu_flag, complex_note), ''), 'minAge', 2,
               'source', 'https://www.ema.europa.eu/en/medicines/human/EPAR/kaftrio')),
      jsonb_build_object('id', 'alyftrek', 'name', 'Vanzacaftor / tezacaftor / deutivacaftor', 'complexEvidence', nfq_audit.complex_evidence(a, b, 'alyftrek'),
        'us', jsonb_build_object('product', 'Alyftrek', 'status', us_aly, 'basis', us_aly_basis, 'flag', complex_note, 'minAge', 6,
               'source', 'https://www.accessdata.fda.gov/drugsatfda_docs/label/2026/218730s003lbl.pdf'),
        'eu', jsonb_build_object('product', 'Alyftrek', 'status', eu, 'basis', eu_basis, 'flag', nullif(concat_ws(' ', eu_flag, complex_note), ''), 'minAge', 6,
               'source', 'https://www.ema.europa.eu/en/medicines/human/EPAR/alyftrek')),
      jsonb_build_object('id', 'ivacaftor', 'name', 'Ivacaftor (monotherapy)', 'complexEvidence', nfq_audit.complex_evidence(a, b, 'ivacaftor'),
        'us', jsonb_build_object('product', 'Kalydeco', 'status', k_us, 'basis', k_us_basis, 'flag', complex_note, 'minAge', 0, 'ageText', 'from 1 month',
               'source', 'https://www.accessdata.fda.gov/scripts/cder/daf/index.cfm?event=overview.process&ApplNo=203188'),
        'eu', jsonb_build_object('product', 'Kalydeco', 'status', k_eu, 'basis', k_eu_basis, 'flag', nullif(concat_ws(' ', k_eu_flag, complex_note), ''), 'minAge', 0, 'ageText', 'from 1 month',
               'source', 'https://www.ema.europa.eu/en/medicines/human/EPAR/kalydeco')),
      jsonb_build_object('id', 'tezacaftor_ivacaftor', 'name', 'Tezacaftor / ivacaftor', 'complexEvidence', nfq_audit.complex_evidence(a, b, 'tezacaftor_ivacaftor'),
        'us', jsonb_build_object('product', 'Symdeko', 'status', s_us, 'basis', s_us_basis, 'flag', complex_note, 'minAge', 6,
               'source', 'https://www.accessdata.fda.gov/scripts/cder/daf/index.cfm?event=overview.process&ApplNo=210491'),
        'eu', jsonb_build_object('product', 'Symkevi + Kalydeco', 'status', s_eu, 'basis', s_eu_basis, 'flag', complex_note, 'minAge', 6,
               'source', 'https://www.ema.europa.eu/en/medicines/human/EPAR/symkevi')),
      jsonb_build_object('id', 'lumacaftor_ivacaftor', 'name', 'Lumacaftor / ivacaftor', 'complexEvidence', nfq_audit.complex_evidence(a, b, 'lumacaftor_ivacaftor'),
        'us', jsonb_build_object('product', 'Orkambi', 'status', o, 'basis', o_basis, 'flag', complex_note, 'minAge', 1,
               'source', 'https://www.accessdata.fda.gov/drugsatfda_docs/label/2024/206038s018%2C211358s006lbl.pdf'),
        'eu', jsonb_build_object('product', 'Orkambi', 'status', o, 'basis', o_basis, 'flag', complex_note, 'minAge', 1,
               'source', 'https://www.ema.europa.eu/en/medicines/human/EPAR/orkambi'))),
    'jurisdictionNote', 'In Spain the EU (EMA) marketing authorisation applies. The FDA label is shown for comparison.',
    'phaseNote', 'The two alleles are assumed to be on different chromosomes (in trans). If phase is not confirmed, or a targeted panel was used, a variant in cis (for example L467F with F508del) may be missed and change the answer.',
    'notice', 'Label rules applied to the catalogue record for clinician and MDT review. Not a prescription; age, phase (assumed in trans) and the full product information must be checked.');
end $function$;
