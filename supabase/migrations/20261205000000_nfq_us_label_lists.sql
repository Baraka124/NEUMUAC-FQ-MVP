-- Complete US column. The responsive-variant lists of the current US labels, read from the
-- structured label (openFDA SPL, section 12.1 table) by the source watch and checked:
--  * Kalydeco (label of 23 Mar 2026): 97 mutations; Symdeko (21 Aug 2026): 154 entries;
--    Alyftrek (26 Aug 2026): 564 entries. The counts equal the labels' own lists.
--  * Control: the same reading of the Trikafta label (22 Jun 2026) reproduces the 515 names held
--    in Table 6, with the same clinical / in vitro sublists, except for two defects it corrects:
--    "I1234V del6aa" is one entry (I1234Vdel6aa), held as two ("I1234V" and "del6aa"); and seven
--    entries of the current label were missing (A141D, G226R, G576A, G576A;R668C, G576A;S1359Y,
--    R74W;V201M, W496R; all in vitro).
-- Names are matched through the variant name index (legacy, cDNA, protein names and aliases), so
-- a label name finds its catalogue record under any of its names. F508del, named in the Symdeko
-- and Alyftrek lists, is handled by its own rule and never counts as "another responsive allele".
-- Rule genotype-answer-v6: the US answer for Kalydeco, Symdeko and Alyftrek is decided from these
-- lists instead of "check the label".

create table nfq_reference.fda_label_list (
  product        text not null check (product in ('kalydeco','symdeko','alyftrek')),
  name           text not null,
  name_key       text not null,
  label_effective date not null,
  source         text not null check (source like 'https://www.accessdata.fda.gov/%'),
  primary key (product, name_key)
);
alter table nfq_reference.fda_label_list enable row level security;
revoke all on nfq_reference.fda_label_list from anon, authenticated;

insert into nfq_reference.fda_label_list (product, name, name_key, label_effective, source)
select 'kalydeco', n, nfq_reference.name_key(n), date '2026-03-23', 'https://www.accessdata.fda.gov/scripts/cder/daf/index.cfm?event=overview.process&ApplNo=203188' from unnest(array[
  '711+3A->G','F311del','I148T','R75Q','S589N','2789+5G->A','F311L','I175V','R117C','S737F','3272-26A->G','F508C',
  'I807M','R117G','S945L','3849+10kbC->T','F508C;S1251N','I1027T','R117H','S977F','A120T','F1052V','I1139V','R117L',
  'S1159F','A234D','F1074L','K1060T','R117P','S1159P','A349V','G178E','L206W','R170H','S1251N','A455E',
  'G178R','L320V','R347H','S1255P','A1067T','G194R','L967S','R347L','T338I','D110E','G314E','L997F',
  'R352Q','T1053I','D110H','G551D','L1480P','R553Q','V232D','D192G','G551S','M152V','R668C','V562I',
  'D579G','G576A','M952I','R792G','V754M','D924N','G970D','M952T','R933G','V1293G','D1152H','G1069R',
  'P67L','R1070Q','W1282R','D1270N','G1244E','Q237E','R1070W','Y1014C','E56K','G1249R','Q237H','R1162L',
  'Y1032C','E193K','G1349D','Q359R','R1283M','E822K','H939R','Q1291R','S549N','E831X','H1375P','R74W',
  'S549R']) n
union all
select 'symdeko', n, nfq_reference.name_key(n), date '2026-08-21', 'https://www.accessdata.fda.gov/scripts/cder/daf/index.cfm?event=overview.process&ApplNo=210491' from unnest(array[
  '546insCTA','E92K','G576A','L346P','R117G','S589N','711+3A->G','E116K','G576A;R668C','L967S','R117H','S737F',
  '2789+5G->A','E193K','G622D','L997F','R117L','S912L','3272-26A->G','E403D','G970D','L1324P','R117P','S945L',
  '3849+10kbC->T','E588V','G1069R','L1335P','R170H','S977F','A120T','E822K','G1244E','L1480P','R258G','S1159F',
  'A234D','E831X','G1249R','M152V','R334L','S1159P','A349V','F191V','G1349D','M265R','R334Q','S1251N',
  'A455E','F311del','H939R','M952I','R347H','S1255P','A554E','F311L','H1054D','M952T','R347L','T338I',
  'A1006E','F508C','H1375P','P5L','R347P','T1036N','A1067T','F508C;S1251N','I148T','P67L','R352Q','T1053I',
  'D110E','F508del','I175V','P205S','R352W','V201M','D110H','F575Y','I336K','Q98R','R553Q','V232D',
  'D192G','F1016S','I601F','Q237E','R668C','V562I','D443Y','F1052V','I618T','Q237H','R751L','V754M',
  'D443Y;G576A;R668C','F1074L','I807M','Q359R','R792G','V1153E','D579G','F1099L','I980K','Q1291R','R933G','V1240G',
  'D614G','G126D','I1027T','R31L','R1066H','V1293G','D836Y','G178E','I1139V','R74Q','R1070Q','W1282R',
  'D924N','G178R','I1269N','R74W','R1070W','Y109N','D979V','G194R','I1366N','R74W;D1270N','R1162L','Y161S',
  'D1152H','G194V','K1060T','R74W;V201M','R1283M','Y1014C','D1270N','G314E','L15P','R74W;V201M;D1270N','R1283S','Y1032C',
  'E56K','G551D','L206W','R75Q','S549N','E60K','G551S','L320V','R117C','S549R']) n
union all
select 'alyftrek', n, nfq_reference.name_key(n), date '2026-08-26', 'https://www.accessdata.fda.gov/drugsatfda_docs/label/2026/218730s003lbl.pdf' from unnest(array[
  'A455E','G551D','L1077P','R352Q','S1251N','S945L','W1098C','D1152H','G85E','L206W','R75Q','S549N',
  'V562I','W1282R','F508del','H1054D','M1101K','S1159F','S549R','V754M','Y563N','G1244E','I336K','R1066H',
  '1140-1151dup','D443Y','G1265V','I1398S','M150R','R1283M','S977F','1461insGAT','D443Y;G576A;R668C','G126D','I148L','M152L',
  'R1283S','S977F;R1438W','1507_1515del9','D513G','G1298V','I148N','M152V','R1438W','T1036N','2055del9','D529G','G1349D',
  'I148T','M265R','R170H','T1053I','2183A->G','D565G','G149R','I148T;H609R','M348K','R248K','T1057R','2851A/G',
  'D567N','G149R;G576A;R668C','I175V','M394L','R258G','T1086A','293A->G','D572N','G178E','I331N','M469V','R297Q',
  'T1086I','3007del6','D579G','G178R','I336L','M498I','R31C','T1246I','3131del15','D58H','G194R','I444S',
  'M952I','R31L','T1299I','3132T->G','D58V','G194V','I497S','M952T','R334L','T1299K','3141del9','D614G',
  'G213E','I502T','M961L','R334Q','T164P','3143del9','D651H','G213E;R668C','I506L','N1088D','R347H','T338I',
  '314del9','D651N','G213V','I506T','N1195T','R347L','T351I','3195del6','D806G','G226R','I506V','N1303I',
  'R347P','T351S','3199del6','D836Y','G239R','I506V;D1168G','N1303K','R352W','T351S;R851L','3331del6','D924N','G253R',
  'I521S','N186K','R516G','T388M','3410T->C','D979A','G27E','I530N','N187K','R516S','T465I','3523A->G',
  'D979V','G27R','I556V','N396Y','R553Q','T465N','3601A->C','D985H','G314E','I586V','N418S','R555G',
  'T501A','3761T->G','D985Y','G314R','I601F','N900K','R560S','T582S','3791C/T','D993A','G424S','I601T',
  'P1013H','R560T','T604I','3850G->A','D993G','G437D','I618N','P1013L','R600S','T908N','3978G->C','D993Y',
  'G451V','I618T','P1021L','R668C','T990I','4193T->G','E1104K','G461R','I807M','P1021T','R709Q','V1008D',
  '546insCTA','E1104V','G461V','I86M','P111L','R74Q','V1010D','548insTAC','E1126K','G463V','I980K','P1372T',
  'R74Q;R297Q','V1153E','A1006E','E116K','G480C','K1060T','P140S','R74Q;V201M;D1270N','V11I','A1025D','E116Q','G480D',
  'K162E','P205S','R74W','V1240G','A1067P','E1221V','G480S','K464E','P439S','R74W;D1270N','V1293G','A1067T',
  'E1228K','G500D','K464N','P499A','R74W;R1070W;D1270N','V1293I','A1067V','E1409K','G545R','K522E','P574H','R74W;S945L',
  'V1415F','A107G','E1433K','G551A','K522Q','P5L','R74W;V201M','V201M','A1081V','E193K','G551R','K951E',
  'P67L','R74W;V201M;D1270N','V232A','A1087P','E217G','G551S','L1011S','P750L','R74W;V201M;L997F','V232D','A120T','E264V',
  'G576A','L102R','P798S','R751L','V317A','A1319E','E282D','G576A;R668C','L102R;F1016S','P988R','R75L','V322M',
  'A1374D','E292K','G576A;S1359Y','L1065P','P99L','R75Q;L1065P','V392G','A141D','E384K','G622D','L1065R','Q1012P',
  'R75Q;N1088D','V456A','A1466S','E403D','G622V','L1227S','Q1100P','R75Q;S549N','V456F','A155P','E474K','G628A',
  'L1324P','Q1209P','R792G','V520F','A234D','E527G','G628R','L1335P','Q1291H','R792Q','V520I','A234V',
  'E56K','G85V','L137P','Q1291R','R810G','V562I;A1006E','A238V','E588V','G91R','L137R','Q1313K','R851L',
  'V562L','A309D','E60K','G930E','L1388P','Q1352H','R933G','V591A','A349V','E822K','G970D','L1480P',
  'Q151K','S1045Y','V603F','A357T','E92K','G970S','L159S','Q179K','S108F','V920L','A455V','F1016S',
  'G970V','L15P','Q237E','S1118F','V920M','A457T','F1052V','H1079P','L15P;L1253F','Q237H','S1159P','V93D',
  'A462P','F1074L','H1085P','L165S','Q237P','S1188L','W1282G','A46D','F1078S','H1085R','L167R','Q30P',
  'S1235R','W202C','A534E','F1099L','H1375N','L210P','Q359K/T360K','S1255P','W361R','A554E','F1107L','H1375P',
  'L293P','Q359R','S13F','W496R','A559T','F191V','H139L','L320V','Q372H','S13P','Y1014C','A559V',
  'F200I','H139R','L327P','Q452P','S158N','Y1032C','A561E','F311del','H146R','L32P','Q493L','S182R',
  'Y1032N','A566D','F311L','H147del','L333F','Q493R','S18I','Y1073C','A613T','F312del','H147P','L333H',
  'Q552P','S18N','Y1092H','A62P','F433L','H199Q','L346P','Q98P','S308P','Y109C','A72D','F508C',
  'H199R','L441P','Q98R','S341P','Y109H','A872E','F508C;S1251N','H199Y','L453S','R1048G','S364P','Y109N',
  'c.1367_1369dupTTG','F508del;R1438W','H609L','L467F','R1066C','S434P','Y122C','C225R','F575Y','H609R','L558F','R1066G',
  'S492F','Y1381H','C491R','F587I','H620P','L594P','R1066L','S50P','Y161C','C590Y','F587L','H620Q',
  'L610S','R1066M','S519G','Y161D','C866Y','F693L(TTG)','H939R','L619S','R1070P','S531P','Y161S','D110E',
  'F87L','H939R;H949L','L633P','R1070Q','S549I','Y301C','D110H','F932S','H954P','L636P','R1070W','S557F',
  'Y517C','D110N','G1047D','I1023R','L88S','R1162L','S589I','Y569C','D1152A','G1047R','I1027T','L927P',
  'R1162Q','S589N','Y89C','D1270N','G1061R','I105N','L967F;L1096R','R117C','S624R','Y913C','D1270Y','G1069R',
  'I1139V','L967S','R117C;G576A;R668C','S686Y','Y913S','D1312G','G1123R','I1203V','L973F','R117G','S737F','Y919C',
  'D1377H','G1173S','I1234L','L997F','R117H','S821G','D1445N','G1237V','I1234Vdel6aa','M1101R','R117L','S898R',
  'D192G','G1244R','I125T','M1137R','R117L;L997F','S912L','D192N','G1247R','I1269N','M1137V','R117P','S912L;G1244V',
  'D373N','G1249E','I1366N','M1210K','R1239S','S912T','D426N','G1249R','I1366T','M150K','R1283G','S955P']) n;

-- Trikafta Table 6, brought to the current label.
delete from nfq_reference.fda_trikafta_table6 where name in ('I1234V','del6aa');
insert into nfq_reference.fda_trikafta_table6 (name, sublist, label_revision, source) values

 ('I1234V del6aa', 'in_vitro', '06/2026', 'https://www.accessdata.fda.gov/scripts/cder/daf/index.cfm?event=overview.process&ApplNo=212273'),
 ('A141D', 'in_vitro', '06/2026', 'https://www.accessdata.fda.gov/scripts/cder/daf/index.cfm?event=overview.process&ApplNo=212273'),
 ('G226R', 'in_vitro', '06/2026', 'https://www.accessdata.fda.gov/scripts/cder/daf/index.cfm?event=overview.process&ApplNo=212273'),
 ('G576A', 'in_vitro', '06/2026', 'https://www.accessdata.fda.gov/scripts/cder/daf/index.cfm?event=overview.process&ApplNo=212273'),
 ('G576A;R668C', 'in_vitro', '06/2026', 'https://www.accessdata.fda.gov/scripts/cder/daf/index.cfm?event=overview.process&ApplNo=212273'),
 ('G576A;S1359Y', 'in_vitro', '06/2026', 'https://www.accessdata.fda.gov/scripts/cder/daf/index.cfm?event=overview.process&ApplNo=212273'),
 ('R74W;V201M', 'in_vitro', '06/2026', 'https://www.accessdata.fda.gov/scripts/cder/daf/index.cfm?event=overview.process&ApplNo=212273'),
 ('W496R', 'in_vitro', '06/2026', 'https://www.accessdata.fda.gov/scripts/cder/daf/index.cfm?event=overview.process&ApplNo=212273');

-- The name of the listed allele, matched by any of the allele's names; F508del never counts here.
create function nfq_audit.fda_list_hit(p_product text, p_allele jsonb) returns text
language sql stable security definer set search_path to '' as $$
  select l.name from nfq_reference.fda_label_list l
   where l.product = p_product and l.name_key <> 'f508del'
     and (l.name_key = nfq_reference.name_key(coalesce(p_allele->>'legacyName', ''))
          or exists (select 1 from nfq_reference.variant_name_index i
                      where i.key = l.name_key and i.variant_id = (p_allele->>'id')::bigint))
   order by l.name limit 1
$$;
revoke all on function nfq_audit.fda_list_hit(text, jsonb) from public, anon, authenticated;

do $$
declare def text := pg_get_functiondef('public.nfq_genotype_answer(bigint,bigint)'::regprocedure);
  procedure_parts text[][] := array[
   ['  kal_us1 := nfq_audit.label_list_hit(''fda_kalydeco_table3_named'', a); kal_us2 := nfq_audit.label_list_hit(''fda_kalydeco_table3_named'', b);',
    '  kal_us1 := nfq_audit.fda_list_hit(''kalydeco'', a); kal_us2 := nfq_audit.fda_list_hit(''kalydeco'', b);'],
   ['  else k_us := ''check''; k_us_basis := ''Label Table 3 lists further ivacaftor-responsive mutations that this platform does not hold: check the label.''; end if;',
    '  else k_us := ''not_eligible''; k_us_basis := ''Neither allele is among the 97 ivacaftor-responsive mutations listed in the label (label of 23 Mar 2026).''; end if;'],
   ['  elsif cis > 0 then us_aly := ''check''; us_aly_basis := cis_note;' || chr(10) ||
    '  else us_aly := ''check''; us_aly_basis := ''No F508del. The Alyftrek label lists other responsive mutations in its own table, which this platform does not hold: check the label.'';',
    '  elsif coalesce(nfq_audit.fda_list_hit(''alyftrek'', a), nfq_audit.fda_list_hit(''alyftrek'', b)) is not null then us_aly := ''eligible'';' || chr(10) ||
    '    us_aly_basis := ''Allele '' || case when nfq_audit.fda_list_hit(''alyftrek'', a) is not null then ''1 is '' || nfq_audit.fda_list_hit(''alyftrek'', a) else ''2 is '' || nfq_audit.fda_list_hit(''alyftrek'', b) end || '', listed among the responsive variants in the label (label of 26 Aug 2026).'';' || chr(10) ||
    '  elsif cis > 0 then us_aly := ''check''; us_aly_basis := cis_note;' || chr(10) ||
    '  else us_aly := ''not_eligible''; us_aly_basis := ''Neither allele is F508del or listed among the responsive variants in the label (label of 26 Aug 2026). The label notes that its list is not exhaustive.'';'],
   ['  else s_us := ''check''; s_us_basis := coalesce(cis_note || '' '', '''') || ''Not F508del homozygous. Label Table 6 lists responsive mutations that this platform does not hold: check the label.''; end if;',
    '  elsif coalesce(nfq_audit.fda_list_hit(''symdeko'', a), nfq_audit.fda_list_hit(''symdeko'', b)) is not null then s_us := ''eligible'';' || chr(10) ||
    '    s_us_basis := ''Allele '' || case when nfq_audit.fda_list_hit(''symdeko'', a) is not null then ''1 is '' || nfq_audit.fda_list_hit(''symdeko'', a) else ''2 is '' || nfq_audit.fda_list_hit(''symdeko'', b) end || '', listed among the responsive mutations in the label (label of 21 Aug 2026).'';' || chr(10) ||
    '  elsif cis > 0 then s_us := ''check''; s_us_basis := cis_note;' || chr(10) ||
    '  else s_us := ''not_eligible''; s_us_basis := ''Not F508del homozygous, and neither allele is listed among the responsive mutations in the label (label of 21 Aug 2026).''; end if;']];
  i int;
begin
  for i in 1 .. array_length(procedure_parts, 1) loop
    if position(procedure_parts[i][1] in def) = 0 then raise exception 'nfq_genotype_answer has changed (part %); patch not applied', i; end if;
    def := replace(def, procedure_parts[i][1], procedure_parts[i][2]);
  end loop;
  execute def;
end $$;

update nfq_audit.rule_release set retired_at = now() where rule_id = 'genotype-answer-v5' and retired_at is null;
insert into nfq_audit.rule_release (rule_id, family, released_at, summary, migration) values
 ('genotype-answer-v6', 'genotypeAnswer', now(),
  'The US answer for Kalydeco, Symdeko and Alyftrek is decided from the full responsive lists of the current labels; Trikafta Table 6 brought to the label of 22 Jun 2026.',
  '20261205000000_nfq_us_label_lists');

insert into nfq_audit.corrective_action (found_on, closed_at, kind, trigger, title, problem, action, variant_ids, superseded_rule, migration, source) values
 ('2026-12-05', now(), 'rule', 'reference_check', 'US column incomplete for Kalydeco, Symdeko and Alyftrek',
  'Only the 10 gating and R117H mutations were held for Kalydeco and none for Symdeko or Alyftrek, so most US answers for these medicines said "check the label".',
  'Full responsive lists of the current US labels held (97, 154 and 564 entries) and used by rule genotype-answer-v6.',
  '{}', 'genotype-answer-v5', '20261205000000_nfq_us_label_lists',
  'FDA labels: Kalydeco 23 Mar 2026, Symdeko 21 Aug 2026, Alyftrek 26 Aug 2026 (openFDA SPL)'),
 ('2026-12-05', now(), 'reference', 'reference_check', 'Trikafta Table 6 split I1234Vdel6aa and missed seven entries',
  'Table 6 held "I1234V" and "del6aa" as two entries for the single entry I1234Vdel6aa, and lacked A141D, G226R, G576A, G576A;R668C, G576A;S1359Y, R74W;V201M and W496R of the current label.',
  'I1234Vdel6aa held as one entry; the seven entries added (in vitro). I1234V alone is not listed in the label.',
  coalesce((select array_agg(id) from public.variants where legacy_name in ('I1234V','A141D','G226R','G576A','W496R')), '{}'), null, '20261205000000_nfq_us_label_lists',
  'FDA Trikafta label of 22 Jun 2026 (openFDA SPL, section 12.1)');

do $$ begin
  if (select count(*) from nfq_reference.fda_label_list where product = 'kalydeco') <> 97
     or (select count(*) from nfq_reference.fda_label_list where product = 'symdeko') <> 154
     or (select count(*) from nfq_reference.fda_label_list where product = 'alyftrek') <> 564 then
    raise exception 'US label lists do not have the label counts';
  end if;
  if exists (select 1 from nfq_reference.fda_trikafta_table6 where name in ('I1234V','del6aa')) then raise exception 'Table 6 still splits I1234Vdel6aa'; end if;
  if position('does not hold' in pg_get_functiondef('public.nfq_genotype_answer(bigint,bigint)'::regprocedure)) > 0 then
    raise exception 'An answer still says the platform does not hold a list';
  end if;
end $$;
