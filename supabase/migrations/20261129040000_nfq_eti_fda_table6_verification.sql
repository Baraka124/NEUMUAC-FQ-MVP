-- ETI evidence verification against the FDA TRIKAFTA label (rev. 03/2026) — 29 Nov 2026.
-- 1. Stores Table 6 ("List of CFTR Gene Variants Responsive to TRIKAFTA") as reference data.
-- 2. Variants whose legacy name matches a Table 6 entry exactly: ETI = responsive, tier fda_approved,
--    authority = the label. (Recorded unknown -> responsive; recorded non_responsive -> responsive,
--    each of those 26 confirmed individually against the label.)
-- 3. Seven Burgel-2025 "true Class I" variants recorded as ETI-responsive with no source, and not in
--    Table 6: class I, ETI non_responsive (literature). Their open contradictions are resolved.
-- 4. Q1412X, 4326delTC, 4279insA: textbook Class VI (protein produced) vs Burgel Class I — genuine
--    conflict; left open with the verified evidence appended.
-- Every change is logged with old and new value in nfq_audit.variant_corrections_20261129.
-- Table 6 is non-exhaustive: absence from it is NOT treated as evidence of non-response.

create table if not exists nfq_reference.fda_trikafta_table6(
 name text primary key, sublist text not null check (sublist in ('clinical','in_vitro')),
 label_revision text not null default '03/2026',
 source text not null default 'https://www.accessdata.fda.gov/drugsatfda_docs/label/2026/212273Orig1s014%20,%20217660Orig1s008correctedlbl.pdf');
alter table nfq_reference.fda_trikafta_table6 enable row level security;
revoke all on nfq_reference.fda_trikafta_table6 from anon, authenticated;
insert into nfq_reference.fda_trikafta_table6(name,sublist)
select x,'clinical' from unnest(array['2789+5G->A','D1152H','L206W','R1066H','S945L','3272-26A->G','F508del','L997F','R117C','T338I','3849+10kbC->T','G85E','M1101K','R347H','V232D','A455E','L1077P','P5L','R347P']) x
union all select x,'in_vitro' from unnest(array['1140-1151dup','1461insGAT','1507_1515del9','2055del9','2183A->G','2851A/G','293A->G','3007del6','3132T->G','3141del9','3143del9','314del9','3331del6','3410T->C','3523A->G','3601A->C','3761T->G','3791C/T','3850G->A','3978G->C','546insCTA','548insTAC','E264V','E282D','E292K','E384K','E403D','E474K','E527G','E56K','E588V','E60K','E822K','E92K','del6aa','F1016S','F1052V','F1074L','F1078S','F1099L','F1107L','F191V','F200I','F311del','F311L','A1006E','F312del','A1025D','F433L','A1067P','F508C','A1067T','F508C;S1251N','A1067V','F508del;R1438W','A107G','F575Y','A1081V','F587I','A1087P','F587L','A120T','F693L(TTG)','A1319E','F87L','A1374D','F932S','A1466S','A155P','A234D','A234V','A238V','A309D','A349V','A357T','A455V','A457T','A462P','A46D','A534E','A554E','A566D','A62P','A872E','c.1367_1369dupTTG','C225R','C491R','C590Y','C866Y','D110E','D110H','D110N','D1152A','D1270N','D1270Y','D1312G','D1377H','D1445N','D192G','D192N','D373N','D426N','D443Y','D443Y;G576A;R668C','D529G','D565G','D567N','D579G','D58H','D58V','D614G','D651H','D651N','D806G','D836Y','D924N','D979A','D979V','D985H','D985Y','D993A','D993G','D993Y','E1104K','E1104V','E1126K','E116K','E116Q','E1221V','E1228K','E1409K','E1433K','E193K','E217G','H620P','N396Y','H620Q','N418S','H939R','N900K','H939R;H949L','P1013H','H954P','P1013L','I1023R','P1021L','I1027T','P1021T','I105N','P111L','I1139V','P1372T','I1203V','P140S','I1234L','P205S','I1234V','P439S','I125T','P499A','I1269N','P574H','I1366N','P67L','I1366T','P750L','I148L','P798S','I148N','P988R','I148T','I175V','I331N','I336K','I336L','I444S','I497S','I502T','I506L','I506V','I506V;D1168G','I521S','I530N','I556V','I586V','G1047D','I601F','G1047R','I618N','G1061R','I618T','G1069R','I807M','G1123R','I86M','G1173S','I980K','G1237V','K1060T','G1244E','K162E','G1244R','K464E','G1247R','K464N','G1249E','K522E','G1249R','K522Q','G1265V','K951E','G126D','L1011S','L102R;F1016S','G1298V','L1065R','G1349D','G149R;G576A;R668C','L1227S','G178E','L1324P','G178R','L1335P','G194R','L137P','G194V','L1388P','G213E','L1480P','G213E;R668C','L159S','G213V','L15P','L15P;L1253F','G239R','L165S','G253R','L167R','G27E','L210P','G27R','L293P','G314E','L320V','G314R','L327P','G424S','L32P','G437D','L333F','G461R','L333H','G461V','L346P','G463V','L441P','G480C','L453S','G480D','L467F','G480S','L558F','G500D','L619S','G545R','L633P','G551A','L636P','G551D','L88S','G551R','L927P','G551S','L967F;L1096R','L967S','L973F','M1137R','G622D','M1137V','G622V','M1210K','G628A','M150K','G628R','M150R','G930E','M152L','G970D','M152V','G970S','M265R','G970V','M348K','H1054D','M394L','H1079P','M469V','H1085P','M498I','H1085R','M952I','H1375N','M952T','H1375P','M961L','H139L','N1088D','H139R','N1195T','H146R','N1303I','H199Q','N1303K','H199Y','N186K','H609L','N187K','S1251N','S1255P','S13F','S13P','S158N','S182R','S18I','S18N','S308P','S341P','S364P','S434P','S492F','S50P','S519G','S531P','S549I','S549N','Q1012P','S549R','Q1209P','S557F','Q1291H','S589I','Q1291R','S589N','Q1313K','S624R','S686Y','Q1352H','Q151K','S737F','Q179K','S821G','Q237E','S898R','Q237H','S912L','Q237P','S912L;G1244V','Q30P','S912T','Q359K/T360K','S955P','Q359R','S977F','Q372H','S977F;R1438W','Q493L','T1036N','Q493R','T1053I','Q552P','T1057R','Q98P','T1086A','Q98R','T1086I','R1048G','T1246I','R1066G','T1299I','R1070P','T1299K','R1070Q','T351I','R1070W','T351S','R1162L','T351S;R851L','R1162Q','T388M','R117C;G576A;R668C','T465I','R117G','T501A','R117H','T582S','R117L','T908N','R117L;L997F','T990I','R117P','V1008D','R1239S','V1010D','R1283G','V1153E','R1283M','V11I','R1283S','V1240G','R1438W','V1293G','R170H','V1293I','R248K','V1415F','R258G','V201M','R297Q','V232A','R31C','V317A','R31L','V322M','R334L','V392G','R334Q','V456A','R347L','V456F','R352Q','V520I','R352W','V562I','R516S','V562I;A1006E','R553Q','V562L','R555G','V591A','R600S','V603F','R668C','V754M','R709Q','V920L','R74Q','V920M','R74Q;R297Q','V93D','R74Q;V201M;D1270N','W1098C','R74W','W1282G','R74W;D1270N','W1282R','R74W;R1070W;D1270N','W202C','R74W;S945L','W361R','R74W;V201M;D1270N','Y1014C','R74W;V201M;L997F','Y1032C','R751L','Y1032N','R75L','Y1073C','R75Q','Y1092H','R75Q;L1065P','Y109H','R75Q;N1088D','Y109N','R75Q;S549N','Y122C','R792G','Y1381H','R792Q','Y161C','R810G','Y161D','R851L','Y161S','R933G','Y301C','S1045Y','Y563N','S108F','Y89C','S1118F','Y913S','S1159F','Y919C','S1159P','S1188L','S1235R']) x
on conflict (name) do nothing;

create table if not exists nfq_audit.variant_corrections_20261129(
 id bigserial primary key, variant_id bigint not null, field text not null, old_value text, new_value text,
 reason text not null, source text not null, logged_at timestamptz not null default now());

-- 2. FDA Table 6 matches
with t as (
 select v.id, v.eti_prediction, v.eti_evidence_tier, v.eti_authority_source
 from public.variants v join nfq_reference.fda_trikafta_table6 f on f.name=btrim(v.legacy_name)
 where coalesce(v.eti_prediction,'')<>'responsive' or coalesce(v.eti_evidence_tier,'')<>'fda_approved'),
log as (
 insert into nfq_audit.variant_corrections_20261129(variant_id,field,old_value,new_value,reason,source)
 select id,'eti_prediction',eti_prediction,'responsive','Listed in FDA TRIKAFTA Table 6 (responsive)','FDA TRIKAFTA label rev. 03/2026, Section 12.1 Table 6 (https://www.accessdata.fda.gov/drugsatfda_docs/label/2026/212273Orig1s014%20,%20217660Orig1s008correctedlbl.pdf)' from t where coalesce(eti_prediction,'')<>'responsive'
 union all
 select id,'eti_evidence_tier',eti_evidence_tier,'fda_approved','Listed in FDA TRIKAFTA Table 6 (responsive)','FDA TRIKAFTA label rev. 03/2026, Section 12.1 Table 6 (https://www.accessdata.fda.gov/drugsatfda_docs/label/2026/212273Orig1s014%20,%20217660Orig1s008correctedlbl.pdf)' from t
 returning 1)
update public.variants v set eti_prediction='responsive', eti_evidence_tier='fda_approved',
 eti_authority_source='FDA TRIKAFTA label rev. 03/2026, Section 12.1 Table 6 (https://www.accessdata.fda.gov/drugsatfda_docs/label/2026/212273Orig1s014%20,%20217660Orig1s008correctedlbl.pdf)', updated_at=now()
from t where v.id=t.id;

-- 3. Seven Burgel true-Class-I variants with unsupported ETI responsive
with t as (
 select v.id, v.cftr_class, v.eti_prediction, v.eti_evidence_tier from public.variants v
 join nfq_reference.burgel_2025_class_i b on b.variant_id=v.id and b.burgel_group='T'
 where btrim(v.legacy_name) in ('R1158X','E1371X','1609delCA','M1I','M1K','M1R','710_711+5del7') and v.eti_prediction='responsive' and v.eti_evidence_tier is null),
log as (
 insert into nfq_audit.variant_corrections_20261129(variant_id,field,old_value,new_value,reason,source)
 select id,'cftr_class',cftr_class,'I','Burgel 2025 true Class I; no source found for recorded class; not in FDA Table 6','Burgel et al., eClinicalMedicine 88 (Oct 2025), Table 3: true Class I, predicted non-responsive to ETI' from t where coalesce(cftr_class,'')<>'I'
 union all select id,'eti_prediction',eti_prediction,'non_responsive','No source for ETI response; Burgel 2025 predicts non-response; not in FDA Table 6','Burgel et al., eClinicalMedicine 88 (Oct 2025), Table 3: true Class I, predicted non-responsive to ETI' from t
 union all select id,'eti_evidence_tier',eti_evidence_tier,'literature','Burgel 2025 Table 3','Burgel et al., eClinicalMedicine 88 (Oct 2025), Table 3: true Class I, predicted non-responsive to ETI' from t
 returning 1)
update public.variants v set cftr_class='I', eti_prediction='non_responsive', eti_evidence_tier='literature',
 eti_authority_source='Burgel et al., eClinicalMedicine 88 (Oct 2025), Table 3: true Class I, predicted non-responsive to ETI', updated_at=now()
from t where v.id=t.id;

update public.contradictions c set resolved=true,
 details=c.details||jsonb_build_object('resolution','2026-11-29: verified — not in FDA TRIKAFTA Table 6 (rev. 03/2026); no source for recorded class or ETI response; corrected to Class I / ETI non_responsive per Burgel 2025.')
from public.variants v where v.id=c.variant_id and c.details->>'detected_by'='accuracy audit 2026-11-25'
 and btrim(v.legacy_name) in ('R1158X','E1371X','1609delCA','M1I','M1K','M1R','710_711+5del7') and coalesce(c.resolved,false)=false;

-- 4. Genuine conflicts kept open, evidence appended
update public.contradictions c set
 details=c.details||jsonb_build_object('verification_20261129','Not in FDA TRIKAFTA Table 6 (rev. 03/2026, non-exhaustive). Classic Class VI example (C-terminal truncation, protein produced but unstable): Hum Mol Genet 2018;27(R2):R173 Table 1; Eur Respir Rev 2018;27:170124 Table 1. The 2026 US indication includes variants that result in production of CFTR protein. Burgel 2025 lists it as true Class I. Reviewer decision required.')
from public.variants v where v.id=c.variant_id and c.details->>'detected_by'='accuracy audit 2026-11-25'
 and btrim(v.legacy_name) in ('Q1412X','4326delTC','4279insA') and coalesce(c.resolved,false)=false;
