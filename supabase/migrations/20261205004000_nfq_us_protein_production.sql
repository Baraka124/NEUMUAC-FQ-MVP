-- Rule genotype-answer-v7: the US indication for Trikafta and Alyftrek includes a variant that
-- results in production of CFTR protein.
--
-- Since 1 Apr 2026 both FDA labels (revised 03/2026) indicate the medicine for "at least one variant
-- in the CFTR gene that is either responsive based on clinical and/or in vitro data or results in
-- production of CFTR protein" (Trikafta section 1, Table 6; Alyftrek section 1, Table 5). Rule v6
-- still answered from the lists alone: F508del or a listed variant, otherwise "not eligible". A
-- genotype with a protein-producing variant absent from the list was wrongly not eligible in the US.
--
-- v7 applies the same protein test the EU column already uses (an allele that is not class I:
-- recorded class, complex allele with F508del and no null change, named as responsive in a label
-- table, or predicted from the change). When the class of an allele cannot be decided the answer is
-- "undetermined", never "not eligible". The FDA indication also requires a clinical diagnosis of CF,
-- so the CFTR2 flag of the EU column is shown when the qualifying allele is not CF-causing in CFTR2.
--
-- Also corrected: the Alyftrek US source pointed to a label PDF (S-003) whose indication predates the
-- expansion; it now points to the label carrying it (S-001, Indications and Usage 03/2026). The
-- answer stamp still read genotype-answer-v5 after v6; it now reads the released rule.

do $$
declare def text := pg_get_functiondef('public.nfq_genotype_answer(bigint,bigint)'::regprocedure);
  parts text[][] := array[
   -- 1. new variables
   ['  cx_null boolean; complex_note text := null; cis_note text;',
    '  cx_null boolean; complex_note text := null; cis_note text;' || chr(10) ||
    '  us_prot text; us_unknown text; us_none text; us_eti_p boolean := false; us_aly_p boolean := false;'],
   -- 2. the protein reason, built once from the allele the EU rule already found
   [chr(10) || '  if f508 > 0 then us_eti := ''eligible''; us_eti_basis := ''Allele '' || f508 || '' is F508del.'';',
    chr(10) || '  if nonI is not null then' || chr(10) ||
    '    us_prot := ''Allele '' || nonI || '' ('' || (al[nonI]->>''legacyName'') || '') produces CFTR protein: '' || case' || chr(10) ||
    '      when nonI_t4 then ''it is named as responsive in the Alyftrek EU product information (Table 4), so a protein is made''' || chr(10) ||
    '      when nonI_cis then ''it is a complex allele that includes F508del and no change that stops protein production''' || chr(10) ||
    '      when nonI_pred then ''no class is recorded, and it is predicted not class I: '' || lower(left(al[nonI]->''predictedNull''->>''basis'', 1)) || substr(al[nonI]->''predictedNull''->>''basis'', 2)' || chr(10) ||
    '      else ''it is class '' || (al[nonI]->>''cftrClass'') || '' in the catalogue (not class I)'' end ||' || chr(10) ||
    '      ''. The label indication includes a variant that results in production of CFTR protein (label revised 03/2026).'';' || chr(10) ||
    '  end if;' || chr(10) ||
    '  us_unknown := ''No allele is F508del or listed, and the CFTR class of '' || case when (a->>''cftrClass'') is null and (b->>''cftrClass'') is null then ''both alleles is''' || chr(10) ||
    '    when (a->>''cftrClass'') is null then ''allele 1 is'' else ''allele 2 is'' end || '' not recorded and cannot be predicted from the change, so whether a CFTR protein is produced cannot be decided.'';' || chr(10) ||
    '  us_none := ''neither allele produces CFTR protein (both class I).'';' || chr(10) ||
    chr(10) || '  if f508 > 0 then us_eti := ''eligible''; us_eti_basis := ''Allele '' || f508 || '' is F508del.'';'],
   -- 3. Trikafta: protein-producing allele
   ['  elsif cis > 0 then us_eti := ''check''; us_eti_basis := cis_note;' || chr(10) ||
    '  else us_eti := ''not_eligible''; us_eti_basis := ''Neither allele is F508del or listed in label Table 6 (revision '' ||' || chr(10) ||
    '      coalesce((select max(label_revision) from nfq_reference.fda_trikafta_table6), ''unknown'') || '').'';',
    '  elsif nonI is not null then us_eti := ''eligible''; us_eti_basis := us_prot; us_eti_p := true;' || chr(10) ||
    '  elsif unknown_cls then us_eti := ''undetermined''; us_eti_basis := us_unknown;' || chr(10) ||
    '  else us_eti := ''not_eligible''; us_eti_basis := ''Neither allele is F508del or listed in label Table 6 (revision '' ||' || chr(10) ||
    '      coalesce((select max(label_revision) from nfq_reference.fda_trikafta_table6), ''unknown'') || ''), and '' || us_none;'],
   -- 4. Alyftrek: protein-producing allele
   ['  elsif cis > 0 then us_aly := ''check''; us_aly_basis := cis_note;' || chr(10) ||
    '  else us_aly := ''not_eligible''; us_aly_basis := ''Neither allele is F508del or listed among the responsive variants in the label (label of 26 Aug 2026). The label notes that its list is not exhaustive.'';',
    '  elsif nonI is not null then us_aly := ''eligible''; us_aly_basis := us_prot; us_aly_p := true;' || chr(10) ||
    '  elsif unknown_cls then us_aly := ''undetermined''; us_aly_basis := us_unknown;' || chr(10) ||
    '  else us_aly := ''not_eligible''; us_aly_basis := ''Neither allele is F508del or listed among the responsive variants in the label (Table 5), and '' || us_none;'],
   -- 5. flags and sources
   ['''us'', jsonb_build_object(''product'', ''Trikafta'', ''status'', us_eti, ''basis'', us_eti_basis, ''flag'', null::text,',
    '''us'', jsonb_build_object(''product'', ''Trikafta'', ''status'', us_eti, ''basis'', us_eti_basis, ''flag'', case when us_eti_p then eu_flag end,'],
   ['''us'', jsonb_build_object(''product'', ''Alyftrek'', ''status'', us_aly, ''basis'', us_aly_basis, ''flag'', null::text, ''minAge'', 6,' || chr(10) ||
    '               ''source'', ''https://www.accessdata.fda.gov/drugsatfda_docs/label/2026/218730s003lbl.pdf''),',
    '''us'', jsonb_build_object(''product'', ''Alyftrek'', ''status'', us_aly, ''basis'', us_aly_basis, ''flag'', case when us_aly_p then eu_flag end, ''minAge'', 6,' || chr(10) ||
    '               ''source'', ''https://www.accessdata.fda.gov/drugsatfda_docs/label/2026/218730s001lbl.pdf''),'],
   ['''rule'', ''genotype-answer-v5''', '''rule'', ''genotype-answer-v7''']];
  i int;
begin
  for i in 1 .. array_length(parts, 1) loop
    if position(parts[i][1] in def) = 0 then raise exception 'nfq_genotype_answer has changed (part %); patch not applied', i; end if;
    def := replace(def, parts[i][1], parts[i][2]);
  end loop;
  execute def;
end $$;

update nfq_reference.source_registry
   set url = 'https://www.accessdata.fda.gov/drugsatfda_docs/label/2026/218730s001lbl.pdf', revision = '03/2026 (S-001)'
 where key = 'fda_alyftrek';

update nfq_audit.rule_release set retired_at = now() where rule_id = 'genotype-answer-v6' and retired_at is null;
insert into nfq_audit.rule_release (rule_id, family, released_at, summary, migration) values
 ('genotype-answer-v7', 'genotypeAnswer', now(),
  'US Trikafta and Alyftrek: a variant that results in production of CFTR protein is within the indication (FDA labels revised 03/2026), as well as F508del and the listed variants.',
  '20261205004000_nfq_us_protein_production');

insert into nfq_audit.corrective_action (found_on, closed_at, kind, trigger, title, problem, action, variant_ids, superseded_rule, migration, source) values
 ('2026-12-05', now(), 'rule', 'internal_review', 'US answer ignored the protein-production indication of Trikafta and Alyftrek',
  'Since 1 Apr 2026 the FDA labels include a variant that results in production of CFTR protein. Rule v6 answered from the lists alone, so a protein-producing variant absent from Table 6 / Table 5 was answered not eligible in the US.',
  'Rule genotype-answer-v7 applies the protein test (not class I) to the US column for Trikafta and Alyftrek; undecidable class gives "undetermined". Alyftrek US source moved to the label carrying the indication (S-001).',
  '{}', 'genotype-answer-v6', '20261205004000_nfq_us_protein_production',
  'FDA Trikafta label revised 03/2026 (section 1); FDA Alyftrek label revised 03/2026, S-001 (section 1); openFDA SPL');

-- Self-checks on known genotypes.
do $$
declare r jsonb; f int; n int; g int;
begin
  select id into f from public.variants where legacy_name = 'F508del' limit 1;
  select id into n from public.variants where legacy_name = 'N1303K' limit 1;
  select id into g from public.variants where legacy_name = 'G542X' limit 1;
  r := public.nfq_genotype_answer(g, g);
  if r->>'rule' <> 'genotype-answer-v7' then raise exception 'v7: stamp'; end if;
  if r->'regimens'->0->'us'->>'status' <> 'not_eligible' or r->'regimens'->1->'us'->>'status' <> 'not_eligible' then
    raise exception 'v7: G542X/G542X (class I) must stay not eligible in the US'; end if;
  r := public.nfq_genotype_answer(n, g);
  if r->'regimens'->0->'us'->>'status' <> 'eligible' or r->'regimens'->1->'us'->>'status' <> 'eligible' then
    raise exception 'v7: N1303K/G542X must be eligible in the US'; end if;
  r := public.nfq_genotype_answer(f, g);
  if r->'regimens'->0->'us'->>'basis' <> 'Allele 1 is F508del.' then raise exception 'v7: F508del basis'; end if;
end $$;
