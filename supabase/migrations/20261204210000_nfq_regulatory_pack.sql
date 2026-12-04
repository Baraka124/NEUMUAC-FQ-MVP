-- Regulatory pack for the health-institution exemption (MDR 2017/745 Art. 5(5); MDCG 2023-1;
-- Spain: RD 192/2023 art. 9). Checked on 4 Dec 2026 against:
--   MDCG 2023-1  https://health.ec.europa.eu/system/files/2023-01/mdcg_2023-1_en.pdf
--   RD 192/2023  https://www.boe.es/buscar/pdf/2023/BOE-A-2023-7416-consolidado.pdf
-- What the platform records itself (rule releases, corrective actions and what each touched, the
-- validation study, the quality benchmark, reference dates, the market scan) is assembled live.
-- What only the institution can do (sign the justification, publish the declaration, notify AEMPS,
-- run its QMS) is listed as such: the pack never claims it.

create table nfq_audit.regulatory_identity (
  key   text primary key,
  label text not null,
  value text not null,
  ord   int not null
);
create table nfq_audit.hie_condition (
  code               text primary key,
  ord                int not null,
  source             text not null,
  requirement        text not null,
  platform_evidence  text not null,
  institution_action text,
  status             text not null check (status in ('met','partial','institution','open'))
);
create table nfq_audit.market_scan (
  id                 bigint generated always as identity primary key,
  checked_on         date not null,
  product            text not null,
  maker              text not null,
  regulatory_status  text not null,
  what_it_does       text not null,
  why_not_equivalent text not null,
  source_url         text not null
);
create table nfq_audit.corrective_action (
  id              bigint generated always as identity primary key,
  found_on        date not null,
  closed_at       timestamptz,
  kind            text not null check (kind in ('catalogue','rule','reference','software')),
  trigger         text not null check (trigger in ('internal_review','reference_check','automated_check','literature','user_report')),
  title           text not null,
  problem         text not null,
  action          text not null,
  effect          text,
  variant_ids     bigint[] not null default '{}',
  superseded_rule text,
  migration       text,
  source          text
);
do $$ declare t text; begin
  foreach t in array array['regulatory_identity','hie_condition','market_scan','corrective_action'] loop
    execute format('alter table nfq_audit.%I enable row level security', t);
    execute format('revoke all on nfq_audit.%I from anon, authenticated', t);
  end loop;
end $$;

insert into nfq_audit.regulatory_identity (key, label, value, ord) values
 ('name', 'Device', 'NeumuacFQ: CFTR genotype answer for modulator decisions', 1),
 ('manufacturer', 'Health institution', 'Servicio de Neumología, Complexo Hospitalario Universitario de A Coruña (Área Sanitaria de A Coruña e Cee, SERGAS)', 2),
 ('purpose', 'Intended purpose (draft)', 'Software used by the cystic fibrosis team of the institution to compare a patient''s two CFTR alleles with the EU marketing authorisations of the CFTR modulators, their financing in Spain and the checks in their product information before starting treatment. It supports, and does not replace, the decision of the multidisciplinary team.', 3),
 ('users', 'Intended users', 'Physicians, pharmacists and the multidisciplinary team of the cystic fibrosis unit, signed in through neumDESK, the department''s internal platform.', 4),
 ('data', 'Patient data', 'None stored: the genotype exists only in the request and the answer; saved cases carry a study code, never a patient identifier.', 5),
 ('status', 'Status of this pack', 'Draft prepared from the platform''s own records for the institution to review and approve.', 6);

insert into nfq_audit.hie_condition (code, ord, source, requirement, platform_evidence, institution_action, status) values
 ('a', 1, 'MDR Art. 5(5)(a)', 'The device is not transferred to another legal entity.',
  'Clinical use is through neumDESK sign-in by the department''s staff; signed-in accounts and their roles are recorded.',
  'State in the declaration that the software is used only within the institution.', 'partial'),
 ('b', 2, 'MDR Art. 5(5)(b); MDCG 2023-1 §3.5', 'Manufacture and use under an appropriate quality management system.',
  'Change control: every change is a reviewed pull request with automated tests; database changes are numbered migrations; every rule version is recorded with the moment it went live; corrective actions are logged below.',
  'Adopt the procedures of the institution''s QMS for this software: management responsibility, risk management (ISO 14971) and the software life cycle (IEC 62304), per MDCG 2023-1 §3.5.', 'partial'),
 ('c', 3, 'MDR Art. 5(5)(c); MDCG 2023-1 §3.6', 'Justification that no equivalent CE-marked device meets the patients'' needs at the appropriate level of performance.',
  'Market scan recorded below, with the reason each product is not equivalent.',
  'Review the scan and sign the justification; repeat it regularly.', 'partial'),
 ('d', 4, 'MDR Art. 5(5)(d); MDCG 2023-1 §3.7', 'Information on use, including the justification, provided to the competent authority on request.',
  'This pack: assembled live from the platform''s records, with a PDF.', null, 'met'),
 ('e', 5, 'MDR Art. 5(5)(e); MDCG 2023-1 §3.8', 'A publicly available declaration: the institution''s name and address, details identifying the device, and that it meets the general safety and performance requirements of Annex I (or which are not fully met, with a reasoned justification).',
  'The identity and intended purpose above are the draft content.', 'Approve and publish the declaration.', 'institution'),
 ('f', 6, 'MDR Art. 5(5)(f); MDCG 2023-1 §3.9', 'Documentation of the manufacturing facility and process, the design, the performance data and the intended purpose, enough for the authority to check Annex I.',
  'Design: the rule releases and the reference sources with the dates they were checked. Performance: the validation study against MDT decisions and the quality benchmark.',
  'Add the description of the facility and of the development and hosting process.', 'partial'),
 ('g', 7, 'MDR Art. 5(5)(g)', 'All measures to ensure the device is made in line with that documentation.',
  'The database refuses a release when the live rule differs from the register; saved answers are frozen and cannot be edited; issued PDFs carry a verification code tied to the rules and data used.', null, 'met'),
 ('h', 8, 'MDR Art. 5(5)(h); MDCG 2023-1 §3.10', 'Review of experience from clinical use and all necessary corrective actions.',
  'Corrective-action log below, with what each action touched; automated catalogue checks (Helios); literature watch; validation study.',
  'Adopt an incident procedure and report incidents as national rules require.', 'partial'),
 ('es9', 9, 'RD 192/2023 art. 9', 'Before starting, communicate to AEMPS the person responsible, the Art. 5(5)(e) declaration and the documentation of Art. 5(5)(c), (d) and (f); communicate later changes and the end of the activity.',
  'The pack holds the documentation to attach.', 'Designate the responsible person and send the communication to AEMPS before clinical use.', 'institution'),
 ('qual', 10, 'MDR Annex VIII rule 11; MDCG 2019-11', 'Qualification: medical device software or in vitro diagnostic software.',
  'The software interprets a genotype reported by a laboratory to inform treatment.',
  'Decide the qualification with the institution''s regulatory advisers. If it is IVD software, IVDR Art. 5(5) applies, which also requires the laboratory to comply with EN ISO 15189.', 'open');

insert into nfq_audit.market_scan (checked_on, product, maker, regulatory_status, what_it_does, why_not_equivalent, source_url) values
 ('2026-12-04', 'VarSome Clinical', 'Saphetor SA', 'CE-marked under IVDR (notified body TÜV SÜD, 2024)',
  'Calls, annotates and classifies variants from NGS data.',
  'Classifies variants; does not apply the EU modulator authorisations, Spanish financing or the product-information checks to a CFTR genotype.',
  'https://www.businesswire.com/news/home/20240724536462/en'),
 ('2026-12-04', 'CFTR2', 'Johns Hopkins University', 'Not a medical device (public research database)',
  'Clinical and functional interpretation of CFTR variants.',
  'Reference source used by this platform; gives no EU eligibility answer.', 'https://cftr2.org'),
 ('2026-12-04', 'CFTR-France', 'CHU Montpellier / INSERM', 'Not a medical device (research database)',
  'Genetic and clinical data on rare CFTR variants.',
  'Reference source; gives no EU eligibility answer.', 'https://cftr.iurc.montp.inserm.fr/cftr'),
 ('2026-12-04', 'CF-MAGIC', 'UNC Health (United States)', 'In-house decision support in a US health system; not available in the EU',
  'Flags modulator eligibility from the genotype in the electronic record.',
  'Follows the FDA labels and is not available to other institutions.',
  'https://www.ashp.org/About-ASHP/Awards/Leadership-Awards/ASHP-Best-Practices-Award/Past-Recipients/2024/unc-health');

insert into nfq_audit.corrective_action (found_on, closed_at, kind, trigger, title, problem, action, effect, variant_ids, superseded_rule, migration, source) values
 ('2026-11-25', '2026-11-25 17:45:05+00', 'catalogue', 'internal_review', 'Catalogue accuracy audit',
  'Duplicate, unverified or inconsistent catalogue records.',
  '7,578 changes on 2,237 records (inserted, merged, quarantined, updated); 65 records removed or merged; the Burgel 2025 class I reference loaded.',
  'Before any saved case or issued document.', '{}', null, 'nfq_accuracy_audit_20261125_*', null),
 ('2026-11-29', '2026-11-29 03:05:26+00', 'reference', 'reference_check', 'ETI predictions checked against FDA Trikafta Table 6',
  'Catalogue ETI predictions and classes did not follow the FDA label.',
  '831 changes on 471 records (class, ETI prediction, evidence tier), each citing Table 6 (rev. 03/2026).',
  null, '{}', null, 'nfq_eti_fda_table6_verification', 'FDA Trikafta prescribing information, Table 6 (rev. 03/2026)'),
 ('2026-11-29', '2026-11-29 14:24:29+00', 'rule', 'internal_review', 'Evidence grade from the study design',
  'The original score was driven by journal impact factor and a threshold error graded every reference HIGH.',
  'Rule evidence-design-v1: the grade follows the study design (GRADE starting level).',
  null, '{}', null, 'nfq_evidence_grade_v1', null),
 ('2026-11-30', '2026-11-30 18:17:56+00', 'catalogue', 'reference_check', 'N1303K: ETI recommendation',
  'The ETI recommendation did not follow the FDA label.',
  'Corrected to the FDA label (Table 6, in vitro, rev. 03/2026); approved by the administrator.',
  null, array[15]::bigint[], null, null, 'FDA Trikafta prescribing information, Table 6 (rev. 03/2026)'),
 ('2026-12-04', '2026-12-04 12:40:21+00', 'catalogue', 'automated_check', 'c.120del23: wrong names',
  'Recorded as p.Phe580del, so a search for F580del opened this record.',
  'Renamed c.-13_10del / p.Met1? (loss of the start codon); the name index refreshed. Found by Helios (finding 671).',
  null, array[2830]::bigint[], null, 'nfq_fix_c120del23_names', 'Ramalho et al. 2009, PMC2793277'),
 ('2026-12-04', '2026-12-04 13:18:32+00', 'catalogue', 'internal_review', 'F508del;I1027T recorded as class I',
  'Class I made the EU answer "not eligible".',
  'Class II (protein is made); ETI prediction unknown (one patient responded).',
  null, array[2323]::bigint[], null, 'nfq_complex_alleles', null),
 ('2026-12-04', '2026-12-04 13:18:32+00', 'catalogue', 'literature', 'L467F;F508del recorded as ETI-responsive',
  'Published reports show no rescue by ETI in patients and nasal epithelia.',
  'ETI prediction non-responsive; the evidence is shown with the answer.',
  null, array[540]::bigint[], null, 'nfq_complex_alleles', 'Sondo E et al. Int J Mol Sci 2022;23:3175'),
 ('2026-12-04', '2026-12-04 13:18:32+00', 'rule', 'internal_review', 'Complex alleles counted as their parts',
  'An allele such as L467F;F508del met the F508del criterion silently.',
  'Rule genotype-answer-v4: an unlisted complex allele with F508del is a clinical check; a null component makes it class I-like; published response evidence and a phase note are shown.',
  null, '{}', 'genotype-answer-v3', 'nfq_complex_alleles', null),
 ('2026-12-04', '2026-12-04 14:22:36+00', 'reference', 'reference_check', 'Burgel 2025 class I list incomplete',
  'Three frameshifts were missing and the complex allele 2380_2387del;S753S was split into two rows.',
  '2672delA, 2951insA and 2954delT added; the complex allele restored; the stray row removed (approved by B). Table 4 matches exactly; Table 3 matches 948 of 953 names and every footnote.',
  null, array[2208,1612,675,2667]::bigint[], null, 'nfq_burgel_table3_fixes; nfq_burgel_drop_stray_s753s', 'Burgel PR et al. eClinicalMedicine 2025;88:103476'),
 ('2026-12-04', '2026-12-04 14:34:26+00', 'catalogue', 'reference_check', 'Class I recorded where a protein is made',
  '28 records said "true class I": 3 missense changes at Trp1282, 8 in-frame changes and 17 splice changes that Burgel does not list as true class I. With a class I partner the EU answer said "not eligible".',
  'Class cleared; rule null-prediction-v3 treats in-frame changes as not class I. Measured on 21,720 answers: 54 variants changed, only with a class I partner and only in the EU column.',
  null, array[724,390,929,1521,1522,402,753,1199,863,1523,1200,397,80,370,351,2696,965,763,420,568,515,2697,558,566,86,500,71,448]::bigint[],
  'null-prediction-v2', 'nfq_class_i_protein_made', 'Burgel 2025; FDA Trikafta Table 6 (rev. 03/2026)'),
 ('2026-12-04', '2026-12-04 16:49:52+00', 'software', 'internal_review', 'Rule version stamped as v2',
  'The data-version stamp named genotype-answer-v2 after v3 and v4 went live.',
  'The stamp is read from the rule release register; the database refuses a release that disagrees with it.',
  'No issued document affected. One nightly quality snapshot (4 Dec 2026 03:13 UTC) records v2; it is kept as recorded.',
  '{}', null, 'nfq_one_genotype_answer', null),
 ('2026-12-04', '2026-12-04 16:49:52+00', 'rule', 'internal_review', 'Saved cases and the MDT report used the original rules',
  'The original rules follow the FDA label; with a class I partner they gave a different ETI answer from the EU answer for about 400 genotypes, while cases were labelled EU.',
  'One answer everywhere: saved cases freeze the genotype answer; the MDT report shows it; the original rules retired.',
  null, '{}', 'original-ef2d371', 'nfq_one_genotype_answer', null),
 ('2026-12-04', '2026-12-04 18:02:00+00', 'software', 'user_report', 'PDF download failed after a deploy',
  'Pages opened before a deploy asked for the previous build''s PDF engine, which the deploy had deleted.',
  'Earlier builds'' files are kept for 7 days; an out-of-date page is told to reload.',
  'No document content affected.', '{}', null, null, null);

-- What a corrective action touched (refined in 20261204211000).
create or replace function nfq_audit.corrective_action_affected(p_id bigint)
returns jsonb language sql stable security definer set search_path to '' as $$
  with ca as (select * from nfq_audit.corrective_action where id = p_id),
  names as (select v.legacy_name from public.variants v, ca where v.id = any(ca.variant_ids))
  select jsonb_build_object(
    'savedCases', (select count(*) from public.genotype_assessments g, ca
       where g.assessed_at < coalesce(ca.closed_at, now())
         and (g.allele1_id = any(ca.variant_ids) or g.allele2_id = any(ca.variant_ids) or g.rule_version = ca.superseded_rule)),
    'validationCases', (select count(*) from nfq_audit.validation_cases c, ca
       where c.entered_at < coalesce(ca.closed_at, now())
         and (c.allele1 = any(ca.variant_ids) or c.allele2 = any(ca.variant_ids) or c.rule = ca.superseded_rule)),
    'issuedDocuments', (select count(*) from nfq_audit.issued_documents d, ca
       where d.issued_at < coalesce(ca.closed_at, now())
         and (exists (select 1 from names n where position(n.legacy_name in d.content::text) > 0)
              or ca.superseded_rule in (d.data_versions->'rules'->>'genotypeAnswer', d.data_versions->'rules'->>'nullPrediction', d.data_versions->'rules'->>'evidenceGrade'))))
$$;
revoke all on function nfq_audit.corrective_action_affected(bigint) from public, anon, authenticated;

-- The pack, assembled live. Reviewers and administrators only.
create or replace function public.nfq_regulatory_pack()
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare uid uuid := auth.uid(); role text := public.nfq_member_role(auth.uid()); q jsonb := public.nfq_quality_latest()::jsonb;
begin
  if uid is null or role is null or role not in ('reviewer','administrator') then
    raise exception 'The regulatory pack is for reviewers and administrators' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'generatedAt', now(),
    'identity', (select jsonb_agg(jsonb_build_object('key', key, 'label', label, 'value', value) order by ord) from nfq_audit.regulatory_identity),
    'dataVersions', public.nfq_data_versions(),
    'conditions', (select jsonb_agg(jsonb_build_object('code', code, 'source', source, 'requirement', requirement, 'platformEvidence', platform_evidence,
                     'institutionAction', institution_action, 'status', status) order by ord) from nfq_audit.hie_condition),
    'releases', (select jsonb_agg(jsonb_build_object('rule', rule_id, 'family', family, 'releasedAt', released_at, 'retiredAt', retired_at,
                     'summary', summary, 'migration', migration) order by released_at, rule_id) from nfq_audit.rule_release),
    'correctiveActions', (select jsonb_agg(jsonb_build_object('id', a.id, 'foundOn', a.found_on, 'closedAt', a.closed_at, 'kind', a.kind, 'trigger', a.trigger,
                     'title', a.title, 'problem', a.problem, 'action', a.action, 'effect', a.effect, 'variants', cardinality(a.variant_ids),
                     'supersededRule', a.superseded_rule, 'migration', a.migration, 'source', a.source,
                     'affected', nfq_audit.corrective_action_affected(a.id)) order by a.found_on desc, a.closed_at desc nulls first, a.id desc)
                   from nfq_audit.corrective_action a),
    'helios', (select coalesce(jsonb_object_agg(status, n), '{}'::jsonb) from (select status, count(*) n from public.helios_pending_review group by status) h),
    'validation', public.nfq_validation_summary(),
    'benchmark', q->'metrics'->'benchmark',
    'qualityTakenAt', q->'takenAt',
    'references', jsonb_build_array(
       jsonb_build_object('name', 'EU product information (labels, Alyftrek Table 4)', 'checkedOn', (select max(checked_on) from nfq_reference.label_genotype_list)),
       jsonb_build_object('name', 'SmPC checks before starting', 'checkedOn', (select max(checked_on) from nfq_reference.smpc_safety)),
       jsonb_build_object('name', 'Spanish SNS financing', 'checkedOn', (select max(checked_on) from nfq_reference.es_financing)),
       jsonb_build_object('name', 'Beyond the label: ECFS and RD 1015/2009', 'checkedOn', (select max(checked_on) from nfq_reference.rare_route_step)),
       jsonb_build_object('name', 'Complex-allele response evidence', 'checkedOn', (select max(checked_on) from nfq_reference.complex_allele_evidence)),
       jsonb_build_object('name', 'Bihler 2026 laboratory response', 'checkedOn', (select max(checked_on) from nfq_reference.bihler_2026_vti)),
       jsonb_build_object('name', 'FDA Trikafta Table 6', 'checkedOn', (select max(label_revision) from nfq_reference.fda_trikafta_table6)),
       jsonb_build_object('name', 'CFTR2', 'checkedOn', public.nfq_data_versions()->'cftr2'->>'release'),
       jsonb_build_object('name', 'ClinVar', 'checkedOn', public.nfq_data_versions()->'clinvar'->>'snapshot')),
    'marketScan', (select jsonb_agg(jsonb_build_object('product', product, 'maker', maker, 'regulatoryStatus', regulatory_status, 'whatItDoes', what_it_does,
                     'whyNotEquivalent', why_not_equivalent, 'sourceUrl', source_url, 'checkedOn', checked_on) order by id) from nfq_audit.market_scan),
    'access', jsonb_build_object(
       'members', (select coalesce(jsonb_object_agg(r, n), '{}'::jsonb) from (select m.role r, count(*) n from public.nfq_research_memberships m where m.revoked_at is null group by m.role) x),
       'neumdeskLinked', (select count(*) from nfq_audit.desk_links where unlinked_at is null)));
end $$;
revoke all on function public.nfq_regulatory_pack() from public, anon;
grant execute on function public.nfq_regulatory_pack() to authenticated;
