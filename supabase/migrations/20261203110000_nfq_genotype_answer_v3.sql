-- Genotype answer v3: the three older modulator regimens join ETI and Alyftrek.
-- Every list below was checked against the official product information on 2026-12-03:
--  * EMA Kalydeco SmPC 4.1: monotherapy for R117H or one of nine gating (class III) mutations,
--    granules from 1 month (3 kg to <25 kg), tablets from 6 years (>=25 kg).
--  * FDA Kalydeco PI (rev. 03/2026) Table 3 lists the same ten names (it also lists many more,
--    which this platform does not hold: those genotypes get "check the label").
--  * EMA Symkevi SmPC 4.1 (with ivacaftor), from 6 years: F508del homozygous, or F508del plus
--    one of fourteen named mutations.
--  * Orkambi (EMA and FDA): F508del homozygous, from 1 year.
-- Approved by B (product owner) on 2026-12-03.
create table if not exists nfq_reference.label_genotype_list(
  list_key text not null,
  name text not null,
  name_key text generated always as (upper(replace(replace(replace(name,'→','->'),'−','-'),' ',''))) stored,
  source_url text not null,
  source_note text not null,
  checked_on date not null,
  primary key (list_key, name_key));
alter table nfq_reference.label_genotype_list enable row level security;
revoke all on nfq_reference.label_genotype_list from public, anon, authenticated;

insert into nfq_reference.label_genotype_list(list_key,name,source_url,source_note,checked_on)
select 'ema_kalydeco_monotherapy', n, 'https://www.ema.europa.eu/en/medicines/human/EPAR/kalydeco',
       'EMA Kalydeco SmPC section 4.1, monotherapy (tablets and granules)', date '2026-12-03'
  from unnest(array['R117H','G551D','G1244E','G1349D','G178R','G551S','S1251N','S1255P','S549N','S549R']) n
union all
select 'fda_kalydeco_table3_named', n, 'https://www.accessdata.fda.gov/scripts/cder/daf/index.cfm?event=overview.process&ApplNo=203188',
       'FDA Kalydeco prescribing information Table 3, revision 03/2026 (subset held: these ten)', date '2026-12-03'
  from unnest(array['R117H','G551D','G1244E','G1349D','G178R','G551S','S1251N','S1255P','S549N','S549R']) n
union all
select 'ema_symkevi_second_allele', n, 'https://www.ema.europa.eu/en/medicines/human/EPAR/symkevi',
       'EMA Symkevi SmPC section 4.1, second allele with F508del', date '2026-12-03'
  from unnest(array['P67L','R117C','L206W','R352Q','A455E','D579G','711+3A->G','S945L','S977F','R1070W','D1152H','2789+5G->A','3272-26A->G','3849+10kbC->T']) n
on conflict do nothing;

create or replace function nfq_audit.label_list_hit(p_list text, p_allele jsonb) returns text
language sql stable security definer set search_path to '' as $$
  select l.name from nfq_reference.label_genotype_list l
   where l.list_key = p_list
     and l.name_key = upper(replace(replace(replace(coalesce(p_allele->>'legacyName',''),'→','->'),'−','-'),' ',''))
   limit 1 $$;
revoke all on function nfq_audit.label_list_hit(text,jsonb) from public, anon, authenticated;

do $$
declare src text;
begin
  src := pg_get_functiondef('public.nfq_genotype_answer(bigint,bigint)'::regprocedure);
  -- declarations
  src := replace(src, 'f508 int := 0;', 'f508 int := 0; f508n int := 0; kal1 text; kal2 text; kal_us1 text; kal_us2 text; sym_other text;
  k_eu text; k_eu_basis text; k_eu_flag text := null; k_us text; k_us_basis text; s_eu text; s_eu_basis text; s_us text; s_us_basis text; o text; o_basis text;');
  src := replace(src, 'if (x->>''f508del'')::boolean then f508 := coalesce(nullif(f508, 0), i); end if;',
                      'if (x->>''f508del'')::boolean then f508 := coalesce(nullif(f508, 0), i); f508n := f508n + 1; end if;');
  -- the three regimens, computed just before the result is built
  src := replace(src, '  return jsonb_build_object(
    ''rule'', ''genotype-answer-v2''', $r$
  kal1 := nfq_audit.label_list_hit('ema_kalydeco_monotherapy', a); kal2 := nfq_audit.label_list_hit('ema_kalydeco_monotherapy', b);
  if coalesce(kal1, kal2) is not null then k_eu := 'eligible';
    k_eu_basis := 'Allele ' || case when kal1 is not null then '1 is ' || kal1 else '2 is ' || kal2 end || ', named in the EU monotherapy indication (R117H or a gating mutation). Granules from 1 month (3 kg to under 25 kg); tablets from 6 years (25 kg or more).';
    if 'R117H' in (coalesce(kal1,''), coalesce(kal2,'')) then k_eu_flag := 'For R117H the EU text asks for the poly-T phase to be determined following local clinical recommendations.'; end if;
  else k_eu := 'not_eligible'; k_eu_basis := 'Neither allele is R117H or one of the nine gating mutations named in the EU monotherapy indication.'; end if;
  kal_us1 := nfq_audit.label_list_hit('fda_kalydeco_table3_named', a); kal_us2 := nfq_audit.label_list_hit('fda_kalydeco_table3_named', b);
  if coalesce(kal_us1, kal_us2) is not null then k_us := 'eligible';
    k_us_basis := 'Allele ' || case when kal_us1 is not null then '1 is ' || kal_us1 else '2 is ' || kal_us2 end || ', listed in label Table 3 (revision 03/2026). From 1 month.';
  else k_us := 'check'; k_us_basis := 'Label Table 3 lists further ivacaftor-responsive mutations that this platform does not hold: check the label.'; end if;

  if f508n = 2 then s_eu := 'eligible'; s_eu_basis := 'Both alleles are F508del.';
  elsif f508 > 0 then
    sym_other := nfq_audit.label_list_hit('ema_symkevi_second_allele', al[3 - f508]);
    if sym_other is not null then s_eu := 'eligible'; s_eu_basis := 'Allele ' || f508 || ' is F508del and allele ' || (3 - f508) || ' is ' || sym_other || ', one of the fourteen named in the EU indication.';
    else s_eu := 'not_eligible'; s_eu_basis := 'Allele ' || f508 || ' is F508del, but allele ' || (3 - f508) || ' is not one of the fourteen mutations named in the EU indication.'; end if;
  else s_eu := 'not_eligible'; s_eu_basis := 'The EU indication requires at least one F508del allele; neither allele is F508del.'; end if;
  if f508n = 2 then s_us := 'eligible'; s_us_basis := 'Both alleles are F508del.';
  else s_us := 'check'; s_us_basis := 'Not F508del homozygous. Label Table 6 lists responsive mutations that this platform does not hold: check the label.'; end if;

  if f508n = 2 then o := 'eligible'; o_basis := 'Both alleles are F508del.';
  else o := 'not_eligible'; o_basis := 'Only F508del homozygous genotypes are indicated.'; end if;

  return jsonb_build_object(
    'rule', 'genotype-answer-v3'$r$);
  -- append the regimens after Alyftrek
  src := replace(src, '''source'', ''https://www.ema.europa.eu/en/medicines/human/EPAR/alyftrek''))),',
    $r$'source', 'https://www.ema.europa.eu/en/medicines/human/EPAR/alyftrek')),
      jsonb_build_object('id', 'ivacaftor', 'name', 'Ivacaftor (monotherapy)',
        'us', jsonb_build_object('product', 'Kalydeco', 'status', k_us, 'basis', k_us_basis, 'minAge', 0, 'ageText', 'from 1 month',
               'source', 'https://www.accessdata.fda.gov/scripts/cder/daf/index.cfm?event=overview.process&ApplNo=203188'),
        'eu', jsonb_build_object('product', 'Kalydeco', 'status', k_eu, 'basis', k_eu_basis, 'flag', k_eu_flag, 'minAge', 0, 'ageText', 'from 1 month',
               'source', 'https://www.ema.europa.eu/en/medicines/human/EPAR/kalydeco')),
      jsonb_build_object('id', 'tezacaftor_ivacaftor', 'name', 'Tezacaftor / ivacaftor',
        'us', jsonb_build_object('product', 'Symdeko', 'status', s_us, 'basis', s_us_basis, 'minAge', 6,
               'source', 'https://www.accessdata.fda.gov/scripts/cder/daf/index.cfm?event=overview.process&ApplNo=210491'),
        'eu', jsonb_build_object('product', 'Symkevi + Kalydeco', 'status', s_eu, 'basis', s_eu_basis, 'minAge', 6,
               'source', 'https://www.ema.europa.eu/en/medicines/human/EPAR/symkevi')),
      jsonb_build_object('id', 'lumacaftor_ivacaftor', 'name', 'Lumacaftor / ivacaftor',
        'us', jsonb_build_object('product', 'Orkambi', 'status', o, 'basis', o_basis, 'minAge', 1,
               'source', 'https://www.accessdata.fda.gov/drugsatfda_docs/label/2024/206038s018%2C211358s006lbl.pdf'),
        'eu', jsonb_build_object('product', 'Orkambi', 'status', o, 'basis', o_basis, 'minAge', 1,
               'source', 'https://www.ema.europa.eu/en/medicines/human/EPAR/orkambi'))),$r$);
  if position('genotype-answer-v3' in src) = 0 or position('lumacaftor_ivacaftor' in src) = 0 or position('f508n := f508n + 1' in src) = 0 then
    raise exception 'nfq_genotype_answer patch did not apply';
  end if;
  execute src;
end $$;
