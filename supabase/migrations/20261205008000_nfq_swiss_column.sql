-- Third jurisdiction: Switzerland (Swissmedic). Rule genotype-answer-v8 adds a Swiss answer
-- ("ch") to every regimen, from the Swissmedic professional information (Fachinformation, German),
-- read from the official AIPS download by tools/swiss/aips_extract.py (workflow swiss-aips-import):
--  * Trikafta (authorisation 67773; text valid from 1 Jul 2026), Table 7: 184 entries.
--  * Alyftrek (69398; valid from 1 Sep 2026), Table 4: 727 entries, equal to the count Swissmedic
--    publishes for the extension of 23 Sep 2026 (SwissPAR).
--  * Kalydeco (62686): R117H and nine gating mutations named in the indication (tablets, from 6 years,
--    25 kg or more). Symdeko (66742): F508del homozygous, or F508del with one of 14 named mutations.
--    Orkambi: F508del homozygous (tablets, from 6 years).
-- The Swiss indications for Trikafta and Alyftrek are list-based (F508del or a listed responsive
-- mutation); unlike the FDA labels they have no "results in production of CFTR protein" clause.
-- Names are matched through the variant name index (arrow written as ->). Table entries not in the
-- catalogue are held for the record and simply never match.

create table nfq_reference.ch_label_list (
  product     text not null check (product in ('trikafta','alyftrek','kalydeco','symdeko')),
  name        text not null,
  name_key    text not null,
  valid_from  date not null,
  source      text not null check (source like 'https://www.swissmedicinfo-pro.ch/%'),
  primary key (product, name_key)
);
alter table nfq_reference.ch_label_list enable row level security;
revoke all on nfq_reference.ch_label_list from anon, authenticated;

insert into nfq_reference.ch_label_list (product, name, name_key, valid_from, source)
select 'trikafta', n, nfq_reference.name_key(replace(n, '→', '->')), date '2026-07-01', 'https://www.swissmedicinfo-pro.ch/SearchPage?authnr=67773' from unnest(array[
  '2789+5G→A','3141del9','3272-26A→G','3849+10kbC→T','546insCTA','711+3A→G','A1006E','A1067T','A120T','A234D','A349V','A455E','A46D','A554E','D110E','D110H','D1152H','D1270N','D192G','D443Y','D443Y;G576A; R668C','D579G','D614G','D836Y','D924N','D979V','E116K','E193K','E403D','E474K','E56K','E588V','E60K','E822K','E831X','E92K','F1016S','F1052V','F1074L','F1099L','F191V','F311L','F311del','F508C','F508C;S1251N','F508del','F575Y','G1061R','G1069R','G1244E','G1249R','G126D','G1349D','G178E','G178R','G194R','G194V','G27R','G314E','G463V','G480C','G551D','G551S','G576A','G576A;R668C','G622D','G628R','G85E','G970D','H1054D','H1085P','H1085R','H1375P','H139R','H199Y','H939R','I1027T','I1139V','I1269N','I1366N','I148T','I175V','I336K','I502T','I601F','I618T','I807M','I980K','K1060T','L1077P','L1324P','L1335P','L1480P','L15P','L165S','L206W','L320V','L346P','L453S','L967S','L997F','M1101K','M152V','M265R','M952I','M952T','N1303K','P205S','P574H','P5L','P67L','Q1291R','Q237E','Q237H','Q359R','Q98R','R1066H','R1070Q','R1070W','R1162L','R117C','R117G','R117H','R117L','R117P','R1283M','R1283S','R170H','R258G','R31L','R334L','R334Q','R347H','R347L','R347P','R352Q','R352W','R553Q','R668C','R74Q','R74W','R74W; D1270N','R74W;V201M','R74W;V201M; D1270N','R751L','R75Q','R792G','R933G','S1159F','S1159P','S1251N','S1255P','S13F','S341P','S364P','S492F','S549N','S549R','S589N','S737F','S912L','S945L','S977F','T1036N','T1053I','T338I','V1153E','V1240G','V1293G','V201M','V232D','V456A','V456F','V562I','V754M','W1098C','W1282R','W361R','Y1014C','Y1032C','Y109N','Y161D','Y161S','Y563N']) n
union all
select 'alyftrek', n, nfq_reference.name_key(replace(n, '→', '->')), date '2026-09-01', 'https://www.swissmedicinfo-pro.ch/SearchPage?authnr=69398' from unnest(array[
  '1140-1151dup','1341G→A','1461insGAT','1507_1515del9','1650C/G','1898+3A→G','2055del9','2183A→G','2752-26A→G','2789+2insA','2789+5G→A','2851A/G','293A→G','296+28A→G','3007del6','3041-15T→G','3131del15','3132T→G','3141del9','3143del9','314del9','3195del6','3199del6','3272-26A→G','3331del6','3410T→C','3523A→G','3600G→A','3601A→C','3761T→G','3791C/T','3849+10kbC→T','3849+40A→G','3849+4A→G','3850-3T→G','3850G→A','3978G→C','4005+2T→C','4193T→G','546insCTA','548insTAC','5T;TG12','5T;TG13','621+3A→G','711+3A→G','A1006E','A1018E','A1025D','A1067P','A1067T','A1067V','A107G','A1081V','A1087P','A1136T','A120T','A1285G','A1285V','A1319E','A1364V','A1374D','A141D','A1466S','A155P','A209S','A234D','A234V','A238V','A300D','A309D','A349V','A357T','A455E','A455V','A457P','A457T','A462P','A46D','A46V','A534E','A554E','A559T','A559V','A561E','A566D','A613T','A62P','A72D','A872E','A959V','A9V','C128R','C1355F','C225R','C225Y','C491R','C590Y','C76W','C866W','C866Y','CFTRdup1-3','CFTRdup22,23','D110E','D110H','D110N','D112N','D1152A','D1152H','D1154G','D1154N','D1168G','D1270N','D1270Y','D1305E','D1312G','D1377H','D1445N','D192G','D192N','D249Y','D373N','D426N','D443Y','D443Y;G576A; R668C','D44G','D513G','D529G','D537N','D565G','D567N','D572N','D579G','D58H','D58V','D614G','D651H','D651N','D806G','D828G','D836Y','D891G','D924N','D979A','D979V','D985H','D985Y','D993A','D993G','D993Y','E1104K','E1104V','E1123del','E1126K','E116K','E116Q','E1221V','E1228K','E1401G','E1409K','E1433K','E193K','E217G','E257G','E264V','E279D','E282D','E292K','E384K','E403D','E474K','E479D','E527G','E528A','E56K','E588K','E588V','E60K','E725K','E822K','E826K','E831X','E92K','F1016S','F1052V','F1074L','F1078S','F1099L','F1107L','F1286S','F191V','F200I','F311L','F311del','F312del','F433L','F508C','F508C; S1251N','F508del','F508del; R1438W','F575Y','F587I','F587L','F693L(TTG)','F834L','F87L','F932S','F994C','G1047D','G1047R','G1061R','G1069R','G1123R','G1127E','G1173S','G1237V','G1244E','G1244R','G1247R','G1249E','G1249R','G1265V','G126D','G1298V','G1349D','G149R','G149R;G576A; R668C','G178E','G178R','G194R','G194V','G213E','G213E; R668C','G213V','G226R','G239R','G241W','G253R','G27E','G27R','G314A','G314E','G314R','G424S','G437D','G451V','G461R','G461V','G463D','G463V','G480C','G480D','G480S','G500D','G544S','G545R','G551A','G551D','G551R','G551S','G576A','G576A; R668C','G576A; S1359Y','G622D','G622V','G628A','G628R','G723V','G85E','G85V','G91R','G930E','G970D','G970S','G970V','H1054D','H1054Y','H1079P','H1085P','H1085R','H1197L','H1375N','H1375P','H1375R','H139L','H139R','H139Y','H146R','H147P','H147del','H199Q','H199R','H199Y','H609L','H609R','H620P','H620Q','H939R','H939R; H949L','H949L','H954P','I1023R','I1027T','I1051V','I105N','I1139V','I119M','I119V','I1203V','I1230T','I1234L','I1234Vdel6aa','I125T','I1269N','I1366N','I1366T','I1398S','I148L','I148N','I148T','I148T; H609R','I175V','I203M','I331N','I336K','I336L','I444S','I444T','I497S','I502N','I502T','I506L','I506T','I506V','I506V; D1168G','I521S','I530N','I539T','I556V','I586V','I601F','I601T','I616T','I618N','I618T','I807M','I86M','I980K','I982M','I991M','K1060T','K1080Q','K162E','K464E','K464N','K481E','K522E','K522Q','K536E','K564E','K598E','K68E','K951E','L100V','L1011S','L102R','L102R;F1016S','L1040F','L1065P','L1065R','L1077P','L1227S','L1260P','L1324P','L1335F','L1335P','L1339F','L137P','L137R','L1388P','L145H','L145V','L1480P','L159S','L15P','L15P;L1253F','L165S','L167R','L183I','L206W','L210P','L227P','L293P','L320V','L327P','L32P','L333F','L333H','L346P','L365P','L441P','L453S','L467F','L558F','L568F','L594P','L610S','L619S','L633P','L636P','L88S','L927P','L967F; L1096R','L967S','L973F','L986P','L997F','M1028R','M1101K','M1101R','M1137R','M1137V','M1157I','M1210K','M1354T','M150K','M150R','M152L','M152V','M265R','M348K','M394L','M469V','M498I','M595V','M952I','M952T','M961L','N1088D','N1195T','N1303I','N1303K','N186K','N187K','N287K','N287Y','N396Y','N418S','N847S','N900K','P1013H','P1013L','P1021L','P1021T','P1050A','P111A','P111L','P1372T','P140S','P205S','P355L','P41R','P439S','P477S','P499A','P499S','P574H','P5L','P67L','P731L','P750L','P798S','P988R','P99L','P99R','Q1012P','Q1100P','Q1209P','Q1238R','Q1291H','Q1291R','Q1309H','Q1313K','Q1352H','Q151K','Q179K','Q237E','Q237H','Q237P','Q2X','Q30P','Q359K/T360K','Q359R','Q372H','Q452P','Q493L','Q493R','Q552P','Q715H','Q799K','Q890R','Q98P','Q98R','R1048G','R1066C','R1066G','R1066H','R1066L','R1066M','R1066P','R1070P','R1070Q','R1070W','R1097H','R1128G','R1162L','R1162Q','R117C','R117C;G576A; R668C','R117G','R117H','R117L','R117L;L997F','R117P','R1239S','R1283G','R1283M','R1283S','R1422W','R1438W','R1453W','R170C','R170H','R248K','R248T','R258G','R297Q','R31C','R31L','R334L','R334Q','R334W','R347H','R347L','R347P','R352G','R352Q','R352W','R3M','R516G','R516S','R553Q','R555G','R55K','R560S','R560T','R600S','R668C','R709Q','R74Q','R74Q;R297Q','R74Q;V201M; D1270N','R74W','R74W;D1270N','R74W;R1070W; D1270N','R74W;S945L','R74W;V201M','R74W;V201M; D1270N','R74W;V201M; L997F','R74W;V201M; Q1268R','R751L','R75L','R75Q','R75Q;L1065P','R75Q;N1088D','R75Q;S549N','R765S','R766K','R792G','R792Q','R810G','R851L','R933G','S1045Y','S108F','S1118F','S1141N','S1159F','S1159P','S1188L','S1188P','S1235R','S1251N','S1255P','S1362N','S13F','S13P','S1426F','S158G','S158N','S158R','S158T','S182R','S18I','S18N','S308P','S341P','S364P','S42F','S434P','S485C','S492F','S50P','S519G','S531P','S549I','S549N','S549R','S557F','S589I','S589N','S624R','S686Y','S737F','S821G','S898R','S912L','S912L; G1244V','S912T','S912W','S945L','S955P','S977F','S977F; R1438W','T1036I','T1036N','T1053I','T1057R','T1086A','T1086I','T1246I','T1299I','T1299K','T1396P','T164P','T338I','T351I','T351S','T351S; R851L','T388M','T465I','T465N','T501A','T582I','T582S','T604I','T896I','T908N','T990I','V1008D','V1010D','V1108L','V1114L','V1153E','V11I','V1240G','V1293G','V1293I','V1318A','V1415F','V201M','V232A','V232D','V317A','V322M','V392G','V393L','V456A','V456F','V520F','V520I','V562I','V562I; A1006E','V562L','V591A','V603F','V754M','V855I','V915L','V920L','V920M','V938G','V93D','V93G','W1098C','W1282G','W1282R','W202C','W361R','W496R','W79R','Y1014C','Y1014DEL','Y1032C','Y1032N','Y1073C','Y1092H','Y109C','Y109H','Y109N','Y122C','Y1381H','Y161C','Y161D','Y161S','Y301C','Y517C','Y563N','Y569C','Y569H','Y577F','Y84H','Y89C','Y913C','Y913S','Y919C','c.1367_ 1369dupTTG','deltaM1140']) n
union all
select 'kalydeco', n, nfq_reference.name_key(replace(n, '→', '->')), date '2026-06-01', 'https://www.swissmedicinfo-pro.ch/SearchPage?authnr=62686' from unnest(array[
  'R117H','G551D','G1244E','G1349D','G178R','G551S','S1251N','S1255P','S549N','S549R']) n
union all
select 'symdeko', n, nfq_reference.name_key(replace(n, '→', '->')), date '2026-06-01', 'https://www.swissmedicinfo-pro.ch/SearchPage?authnr=66742' from unnest(array[
  'P67L','R117C','L206W','R352Q','A455E','D579G','711+3A→G','S945L','S977F','R1070W','D1152H','2789+5G→A','3272-26A→G','3849+10kbC→T']) n;

create function nfq_audit.ch_list_hit(p_product text, p_allele jsonb) returns text
language sql stable security definer set search_path to '' as $$
  select l.name from nfq_reference.ch_label_list l
   where l.product = p_product and l.name_key <> 'f508del'
     and (l.name_key = nfq_reference.name_key(coalesce(p_allele->>'legacyName', ''))
          or exists (select 1 from nfq_reference.variant_name_index i
                      where i.key = l.name_key and i.variant_id = (p_allele->>'id')::bigint))
   order by l.name limit 1
$$;
revoke all on function nfq_audit.ch_list_hit(text, jsonb) from public, anon, authenticated;

do $$
declare def text := pg_get_functiondef('public.nfq_genotype_answer(bigint,bigint)'::regprocedure);
  calc text := $c$
  -- Switzerland (Swissmedic professional information).
  c_eti_hit := coalesce(nfq_audit.ch_list_hit('trikafta', a), nfq_audit.ch_list_hit('trikafta', b));
  if f508 > 0 then c_eti := 'eligible'; c_eti_basis := 'Allele ' || f508 || ' is F508del.';
  elsif c_eti_hit is not null then c_eti := 'eligible';
    c_eti_basis := 'Allele ' || case when nfq_audit.ch_list_hit('trikafta', a) is not null then '1' else '2' end || ' is ' || c_eti_hit || ', listed in the Swiss product information (Table 7, valid from 1 Jul 2026).';
  elsif cis > 0 then c_eti := 'check'; c_eti_basis := cis_note;
  else c_eti := 'not_eligible'; c_eti_basis := 'Neither allele is F508del or listed in the Swiss product information (Table 7, valid from 1 Jul 2026).'; end if;
  c_aly_hit := coalesce(nfq_audit.ch_list_hit('alyftrek', a), nfq_audit.ch_list_hit('alyftrek', b));
  if f508 > 0 then c_aly := 'eligible'; c_aly_basis := 'Allele ' || f508 || ' is F508del.';
  elsif c_aly_hit is not null then c_aly := 'eligible';
    c_aly_basis := 'Allele ' || case when nfq_audit.ch_list_hit('alyftrek', a) is not null then '1' else '2' end || ' is ' || c_aly_hit || ', listed in the Swiss product information (Table 4, valid from 1 Sep 2026).';
  elsif cis > 0 then c_aly := 'check'; c_aly_basis := cis_note;
  else c_aly := 'not_eligible'; c_aly_basis := 'Neither allele is F508del or listed in the Swiss product information (Table 4, valid from 1 Sep 2026).'; end if;
  c_kal_hit := coalesce(nfq_audit.ch_list_hit('kalydeco', a), nfq_audit.ch_list_hit('kalydeco', b));
  if c_kal_hit is not null then c_kal := 'eligible';
    c_kal_basis := 'Allele ' || case when nfq_audit.ch_list_hit('kalydeco', a) is not null then '1' else '2' end || ' is ' || c_kal_hit || ', named in the Swiss indication (R117H or a gating mutation).';
  else c_kal := 'not_eligible'; c_kal_basis := 'Neither allele is R117H or one of the nine gating mutations named in the Swiss indication.'; end if;
  if f508n = 2 then c_sym := 'eligible'; c_sym_basis := 'Both alleles are F508del.';
  elsif f508 > 0 and nfq_audit.ch_list_hit('symdeko', al[3 - f508]) is not null then c_sym := 'eligible';
    c_sym_basis := 'Allele ' || f508 || ' is F508del and allele ' || (3 - f508) || ' is ' || nfq_audit.ch_list_hit('symdeko', al[3 - f508]) || ', one of the fourteen named in the Swiss indication.';
  elsif f508 > 0 then c_sym := 'not_eligible'; c_sym_basis := 'Allele ' || f508 || ' is F508del, but allele ' || (3 - f508) || ' is not one of the fourteen mutations named in the Swiss indication.';
  else c_sym := 'not_eligible'; c_sym_basis := 'The Swiss indication requires at least one F508del allele; neither allele is F508del.'; end if;
$c$;
  parts text[][] := array[
   ['  us_prot text; us_unknown text; us_none text;',
    '  c_eti text; c_eti_basis text; c_eti_hit text; c_aly text; c_aly_basis text; c_aly_hit text; c_kal text; c_kal_basis text; c_kal_hit text; c_sym text; c_sym_basis text;' || chr(10) || '  us_prot text; us_unknown text; us_none text;'],
   [chr(10) || '  return jsonb_build_object(', calc || chr(10) || '  return jsonb_build_object('],
   ['''eu'', jsonb_build_object(''product'', ''Kaftrio + Kalydeco'', ''status'', eu, ''basis'', eu_basis, ''flag'', eu_flag, ''minAge'', 2,' || chr(10) ||
    '               ''source'', ''https://www.ema.europa.eu/en/medicines/human/EPAR/kaftrio'')),',
    '''eu'', jsonb_build_object(''product'', ''Kaftrio + Kalydeco'', ''status'', eu, ''basis'', eu_basis, ''flag'', eu_flag, ''minAge'', 2,' || chr(10) ||
    '               ''source'', ''https://www.ema.europa.eu/en/medicines/human/EPAR/kaftrio''),' || chr(10) ||
    '        ''ch'', jsonb_build_object(''product'', ''Trikafta'', ''status'', c_eti, ''basis'', c_eti_basis, ''flag'', null::text, ''minAge'', 2,' || chr(10) ||
    '               ''source'', ''https://www.swissmedicinfo-pro.ch/SearchPage?authnr=67773'')),'],
   ['''eu'', jsonb_build_object(''product'', ''Alyftrek'', ''status'', eu, ''basis'', eu_basis, ''flag'', eu_flag, ''minAge'', 6,' || chr(10) ||
    '               ''source'', ''https://www.ema.europa.eu/en/medicines/human/EPAR/alyftrek'')),',
    '''eu'', jsonb_build_object(''product'', ''Alyftrek'', ''status'', eu, ''basis'', eu_basis, ''flag'', eu_flag, ''minAge'', 6,' || chr(10) ||
    '               ''source'', ''https://www.ema.europa.eu/en/medicines/human/EPAR/alyftrek''),' || chr(10) ||
    '        ''ch'', jsonb_build_object(''product'', ''Alyftrek'', ''status'', c_aly, ''basis'', c_aly_basis, ''flag'', null::text, ''minAge'', 6,' || chr(10) ||
    '               ''source'', ''https://www.swissmedicinfo-pro.ch/SearchPage?authnr=69398'')),'],
   ['               ''source'', ''https://www.ema.europa.eu/en/medicines/human/EPAR/kalydeco'')),',
    '               ''source'', ''https://www.ema.europa.eu/en/medicines/human/EPAR/kalydeco''),' || chr(10) ||
    '        ''ch'', jsonb_build_object(''product'', ''Kalydeco'', ''status'', c_kal, ''basis'', c_kal_basis, ''flag'', null::text, ''minAge'', 6, ''ageText'', ''tablets from 6 years (25 kg)'',' || chr(10) ||
    '               ''source'', ''https://www.swissmedicinfo-pro.ch/SearchPage?authnr=62686'')),'],
   ['               ''source'', ''https://www.ema.europa.eu/en/medicines/human/EPAR/symkevi'')),',
    '               ''source'', ''https://www.ema.europa.eu/en/medicines/human/EPAR/symkevi''),' || chr(10) ||
    '        ''ch'', jsonb_build_object(''product'', ''Symdeko'', ''status'', c_sym, ''basis'', c_sym_basis, ''flag'', null::text, ''minAge'', 6,' || chr(10) ||
    '               ''source'', ''https://www.swissmedicinfo-pro.ch/SearchPage?authnr=66742'')),'],
   ['               ''source'', ''https://www.ema.europa.eu/en/medicines/human/EPAR/orkambi''))),',
    '               ''source'', ''https://www.ema.europa.eu/en/medicines/human/EPAR/orkambi''),' || chr(10) ||
    '        ''ch'', jsonb_build_object(''product'', ''Orkambi'', ''status'', o, ''basis'', o_basis, ''flag'', null::text, ''minAge'', 6, ''ageText'', ''tablets from 6 years'',' || chr(10) ||
    '               ''source'', ''https://www.swissmedicinfo-pro.ch/SearchPage?authnr=65981''))),'],
   ['''rule'', ''genotype-answer-v7''', '''rule'', ''genotype-answer-v8'''],
   ['''In Spain the EU (EMA) marketing authorisation applies. The FDA label is shown for comparison.''',
    '''In Spain the EU (EMA) marketing authorisation applies. The FDA (US) and Swissmedic (Switzerland) texts are shown for comparison; each column follows its own authority.''']];
  i int;
begin
  for i in 1 .. array_length(parts, 1) loop
    if position(parts[i][1] in def) = 0 then raise exception 'nfq_genotype_answer has changed (part %); patch not applied', i; end if;
    def := replace(def, parts[i][1], parts[i][2]);
  end loop;
  execute def;
end $$;

alter table nfq_reference.source_registry drop constraint source_registry_role_check;
alter table nfq_reference.source_registry add constraint source_registry_role_check check (role in ('eu','us','sns','ch'));
insert into nfq_reference.source_registry (key, title, issuer, kind, url, revision, issued_on, issued_year, issued_text, checked_on, recheck_days, regimen_id, role)
select k, t, 'Swissmedic', 'regulatory', u, null, d, 2026, 'valid from ' || to_char(d, 'FMDD Mon YYYY'), date '2026-12-05', 90, g, 'ch' from (values
 ('ch_trikafta', 'Trikafta professional information (CH)', 'https://www.swissmedicinfo-pro.ch/SearchPage?authnr=67773', date '2026-07-01', 'eti'),
 ('ch_alyftrek', 'Alyftrek professional information (CH)', 'https://www.swissmedicinfo-pro.ch/SearchPage?authnr=69398', date '2026-09-01', 'alyftrek'),
 ('ch_kalydeco', 'Kalydeco professional information (CH)', 'https://www.swissmedicinfo-pro.ch/SearchPage?authnr=62686', date '2026-06-01', 'ivacaftor'),
 ('ch_symdeko',  'Symdeko professional information (CH)',  'https://www.swissmedicinfo-pro.ch/SearchPage?authnr=66742', date '2026-06-01', 'tezacaftor_ivacaftor'),
 ('ch_orkambi',  'Orkambi professional information (CH)',  'https://www.swissmedicinfo-pro.ch/SearchPage?authnr=65981', date '2026-06-01', 'lumacaftor_ivacaftor')) v(k, t, u, d, g);

update nfq_audit.rule_release set retired_at = now() where rule_id = 'genotype-answer-v7' and retired_at is null;
insert into nfq_audit.rule_release (rule_id, family, released_at, summary, migration) values
 ('genotype-answer-v8', 'genotypeAnswer', now(),
  'Adds the Swiss answer (Swissmedic professional information: Trikafta Table 7, Alyftrek Table 4 with 727 entries, Kalydeco, Symdeko and Orkambi indications). EU and US answers unchanged.',
  '20261205008000_nfq_swiss_column');

do $$
declare r jsonb; n int; g int; f int;
begin
  if (select count(*) from nfq_reference.ch_label_list where product = 'alyftrek') <> 727
     or (select count(*) from nfq_reference.ch_label_list where product = 'trikafta') <> 184 then raise exception 'Swiss list counts'; end if;
  select id into n from public.variants where legacy_name = 'N1303K' limit 1;
  select id into g from public.variants where legacy_name = 'G542X' limit 1;
  select id into f from public.variants where legacy_name = 'F508del' limit 1;
  r := public.nfq_genotype_answer(n, g);
  if r->>'rule' <> 'genotype-answer-v8' or r->'regimens'->0->'ch'->>'status' <> 'eligible' or r->'regimens'->1->'ch'->>'status' <> 'eligible' then raise exception 'v8: N1303K/G542X'; end if;
  r := public.nfq_genotype_answer(g, g);
  if r->'regimens'->0->'ch'->>'status' <> 'not_eligible' then raise exception 'v8: G542X/G542X'; end if;
  r := public.nfq_genotype_answer(f, f);
  if r->'regimens'->4->'ch'->>'status' <> 'eligible' or r->'regimens'->3->'ch'->>'status' <> 'eligible' then raise exception 'v8: F508del homozygous'; end if;
end $$;
