-- Before starting: the checks each EU product information (SmPC) asks for, per regimen, with the
-- section they come from, plus two ECFS standards that apply to every CFTR modulator.
-- Text only, read once; nothing about the patient is asked or stored.
create table if not exists nfq_reference.smpc_safety(
  id bigint generated always as identity primary key,
  regimen_id text not null check (regimen_id in ('all','eti','alyftrek','ivacaftor','tezacaftor_ivacaftor','lumacaftor_ivacaftor')),
  topic text not null check (topic in ('cyp3a_moderate','cyp3a_strong','cyp3a_inducers','hepatic_mild','hepatic_moderate','hepatic_severe',
                                       'liver_monitoring','liver_interrupt','eyes','grapefruit','renal','dosing','respiratory','blood_pressure',
                                       'drug_history','follow_up')),
  recommendation text not null,
  section text not null,
  source_label text not null,
  source_url text not null check (source_url like 'https://%'),
  checked_on date not null,
  unique (regimen_id, topic)
);
alter table nfq_reference.smpc_safety enable row level security;
revoke all on nfq_reference.smpc_safety from public, anon, authenticated;

with src(regimen_id, label, url) as (values
  ('eti', 'Kaftrio SmPC', 'https://www.ema.europa.eu/en/documents/product-information/kaftrio-epar-product-information_en.pdf'),
  ('alyftrek', 'Alyftrek SmPC', 'https://www.ema.europa.eu/en/documents/product-information/alyftrek-epar-product-information_en.pdf'),
  ('ivacaftor', 'Kalydeco SmPC', 'https://www.ema.europa.eu/en/documents/product-information/kalydeco-epar-product-information_en.pdf'),
  ('tezacaftor_ivacaftor', 'Symkevi SmPC', 'https://www.ema.europa.eu/en/documents/product-information/symkevi-epar-product-information_en.pdf'),
  ('lumacaftor_ivacaftor', 'Orkambi SmPC', 'https://www.ema.europa.eu/en/documents/product-information/orkambi-epar-product-information_en.pdf'),
  ('all', 'ECFS standards of care for variant-specific therapy (J Cyst Fibros 2023;22:17-30)', 'https://eprints.soton.ac.uk/487818/')),
rows(regimen_id, topic, recommendation, section) as (values
 -- Kaftrio (with ivacaftor)
 ('eti','cyp3a_moderate','Alternate days: two Kaftrio tablets on day 1 and one ivacaftor tablet on day 2, with no evening ivacaftor dose. Granules: one Kaftrio sachet, then one ivacaftor sachet the next day, no evening sachet. Strengths by age and weight in Table 2.','4.2 (Table 2), 4.5'),
 ('eti','cyp3a_strong','Two Kaftrio tablets twice a week, about 3 to 4 days apart, with no evening ivacaftor dose. Granules: one Kaftrio sachet twice a week, about 3 to 4 days apart. Strengths in Table 2.','4.2 (Table 2), 4.5'),
 ('eti','cyp3a_inducers','Strong CYP3A inducers are not recommended (for example rifampicin, rifabutin, phenobarbital, carbamazepine, phenytoin, St John''s wort): exposure falls and efficacy may be reduced.','4.4, 4.5'),
 ('eti','hepatic_mild','Child-Pugh A: no dose adjustment.','4.2 (Table 3)'),
 ('eti','hepatic_moderate','Child-Pugh B: not recommended. Consider only with a clear medical need when benefits outweigh risks, then at a reduced dose with caution (tablets: two on day 1 and one on day 2, alternating, no evening ivacaftor; granules: days 1 to 3 and 5 to 6 each week).','4.2 (Table 3), 4.4'),
 ('eti','hepatic_severe','Child-Pugh C: should not be treated.','4.2 (Table 3)'),
 ('eti','liver_monitoring','ALT, AST and total bilirubin before starting, every 3 months in the first year, then once a year; more often after liver disease or earlier transaminase rises.','4.4'),
 ('eti','liver_interrupt','Interrupt if ALT or AST is above 5 × ULN, or above 3 × ULN with total bilirubin above 2 × ULN.','4.4'),
 ('eti','eyes','Children: eye examination before starting and during follow-up (lens opacities reported).','4.4'),
 ('eti','grapefruit','Avoid food or drink containing grapefruit.','4.2, 4.5'),
 ('eti','renal','Mild or moderate impairment: no adjustment. Severe impairment or end-stage renal disease: no experience, use with caution.','4.2, 4.4'),
 -- Alyftrek
 ('alyftrek','dosing','Once daily with fat-containing food, at about the same time each day.','4.2'),
 ('alyftrek','cyp3a_moderate','Under 40 kg: two 50/20/4 mg tablets every other day. 40 kg and over: one 125/50/10 mg tablet every other day.','4.2 (Table 2)'),
 ('alyftrek','cyp3a_strong','Under 40 kg: two 50/20/4 mg tablets once a week. 40 kg and over: one 125/50/10 mg tablet once a week.','4.2 (Table 2)'),
 ('alyftrek','cyp3a_inducers','Moderate or strong CYP3A inducers are not recommended (for example rifampicin, rifabutin, phenobarbital, carbamazepine, phenytoin, St John''s wort, efavirenz).','4.4, 4.5'),
 ('alyftrek','hepatic_mild','Child-Pugh A: no dose adjustment; monitor liver function tests closely.','4.2'),
 ('alyftrek','hepatic_moderate','Child-Pugh B: not recommended. Consider only with a clear medical need when benefits outweigh risks; if used, no dose adjustment.','4.2'),
 ('alyftrek','hepatic_severe','Child-Pugh C: should not be used.','4.2'),
 ('alyftrek','liver_monitoring','ALT, AST and total bilirubin before starting, every 3 months in the first year, then once a year; more often after liver disease.','4.2, 4.4'),
 ('alyftrek','liver_interrupt','Interrupt if ALT or AST is above 5 × ULN, or above 3 × ULN with total bilirubin above 2 × ULN.','4.4'),
 ('alyftrek','eyes','Under 18 years: eye examination before starting and during follow-up.','4.4'),
 ('alyftrek','grapefruit','Avoid food or drink containing grapefruit.','4.2, 4.5'),
 ('alyftrek','renal','Mild or moderate impairment: no adjustment. Severe impairment or end-stage renal disease: no experience, use with caution.','4.2, 4.4'),
 -- Kalydeco monotherapy
 ('ivacaftor','cyp3a_moderate','Tablets (25 kg or more): 150 mg once daily in the morning, no evening dose. Granules: once daily, strength by weight. Infants 1 to under 6 months: not recommended with a CYP3A inhibitor.','4.2, 4.5'),
 ('ivacaftor','cyp3a_strong','Tablets: 150 mg twice a week, 3 to 4 days apart. Granules: twice a week, strength by weight. Infants 1 to under 6 months: not recommended with a CYP3A inhibitor.','4.2, 4.5'),
 ('ivacaftor','cyp3a_inducers','Strong CYP3A inducers are not recommended (rifampicin lowered ivacaftor exposure by 89%). No adjustment with moderate or weak inducers.','4.4, 4.5'),
 ('ivacaftor','hepatic_mild','Child-Pugh A: no dose adjustment. Infants 1 to under 6 months with any hepatic impairment: not recommended.','4.2'),
 ('ivacaftor','hepatic_moderate','Child-Pugh B: tablets 150 mg once daily; granules once daily by weight band. Infants 1 to under 6 months: not recommended.','4.2'),
 ('ivacaftor','hepatic_severe','Child-Pugh C: not recommended unless benefits outweigh risks; if used, dose every other day or less often. Infants 1 to under 6 months: not recommended.','4.2'),
 ('ivacaftor','liver_monitoring','ALT, AST and total bilirubin before starting, every 3 months in the first year, then once a year; more often after liver disease or earlier transaminase rises.','4.4'),
 ('ivacaftor','liver_interrupt','Interrupt if ALT or AST is above 5 × ULN, or above 3 × ULN with total bilirubin above 2 × ULN, until the values return to normal.','4.4'),
 ('ivacaftor','eyes','Children: eye examination before starting and during follow-up (lens opacities reported).','4.4'),
 ('ivacaftor','grapefruit','Avoid food or drink containing grapefruit.','4.2, 4.5'),
 ('ivacaftor','renal','Mild or moderate impairment: no adjustment. Severe impairment (creatinine clearance 30 mL/min or less) or end-stage renal disease: caution.','4.2, 4.4'),
 -- Symkevi (with ivacaftor)
 ('tezacaftor_ivacaftor','cyp3a_moderate','12 years and older: alternate days, one morning Symkevi tablet on day 1 and one ivacaftor tablet on day 2, no evening ivacaftor dose. Younger children: lower strengths in Table 2.','4.2 (Table 2), 4.5'),
 ('tezacaftor_ivacaftor','cyp3a_strong','12 years and older: one morning Symkevi tablet twice a week, about 3 to 4 days apart, no evening ivacaftor dose. Younger children: lower strengths in Table 2.','4.2 (Table 2), 4.5'),
 ('tezacaftor_ivacaftor','cyp3a_inducers','Strong CYP3A inducers are not recommended (for example rifampicin, St John''s wort).','4.4, 4.5'),
 ('tezacaftor_ivacaftor','hepatic_mild','Child-Pugh A: no dose adjustment.','4.2'),
 ('tezacaftor_ivacaftor','hepatic_moderate','Child-Pugh B: one morning Symkevi tablet once daily, no evening ivacaftor dose.','4.2'),
 ('tezacaftor_ivacaftor','hepatic_severe','Child-Pugh C: no experience; not recommended unless benefits outweigh risks, then at a reduced dose.','4.2'),
 ('tezacaftor_ivacaftor','liver_monitoring','Liver function tests before starting, every 3 months in the first year, then once a year.','4.4'),
 ('tezacaftor_ivacaftor','liver_interrupt','Interrupt if ALT or AST is above 5 × ULN, or above 3 × ULN with total bilirubin above 2 × ULN.','4.4'),
 ('tezacaftor_ivacaftor','eyes','Children: eye examination before starting and during follow-up (lens opacities reported).','4.4'),
 ('tezacaftor_ivacaftor','grapefruit','Avoid food or drink containing grapefruit.','4.2, 4.5'),
 ('tezacaftor_ivacaftor','renal','Mild or moderate impairment: no adjustment. Severe impairment or end-stage renal disease: caution.','4.2, 4.4'),
 -- Orkambi
 ('lumacaftor_ivacaftor','cyp3a_strong','No change when a CYP3A inhibitor is started during Orkambi. Starting Orkambi while already on a strong inhibitor: one tablet a day for the first week, then the usual dose.','4.2, 4.5'),
 ('lumacaftor_ivacaftor','cyp3a_inducers','Strong CYP3A inducers are not recommended (for example rifampicin, St John''s wort). Lumacaftor is itself a strong CYP3A inducer: review CYP3A substrates, and hormonal contraceptives cannot be relied on.','4.4, 4.5'),
 ('lumacaftor_ivacaftor','hepatic_mild','Child-Pugh A: no dose adjustment.','4.2'),
 ('lumacaftor_ivacaftor','hepatic_moderate','Child-Pugh B: reduced dose (section 4.2).','4.2'),
 ('lumacaftor_ivacaftor','hepatic_severe','Child-Pugh C: no experience; use with caution at a reduced dose after weighing benefits and risks.','4.2'),
 ('lumacaftor_ivacaftor','liver_monitoring','ALT, AST and bilirubin before starting, every 3 months in the first year, then once a year.','4.4'),
 ('lumacaftor_ivacaftor','liver_interrupt','Interrupt when transaminases or bilirubin reach the thresholds in section 4.4.','4.4'),
 ('lumacaftor_ivacaftor','respiratory','Respiratory events are more frequent at initiation: extra monitoring when ppFEV1 is below 40; starting during a pulmonary exacerbation is not advised.','4.4'),
 ('lumacaftor_ivacaftor','blood_pressure','Monitor blood pressure periodically in all patients.','4.4'),
 ('lumacaftor_ivacaftor','eyes','Children: eye examination before starting and during follow-up (lens opacities reported).','4.4'),
 -- ECFS, every modulator
 ('all','drug_history','Take a detailed drug history and check it against the product information for interactions before starting.','Statement 10'),
 ('all','follow_up','Review at least every 3 months after starting; assess depression and anxiety before starting and within 3 months.','Statements 11 and 18'))
insert into nfq_reference.smpc_safety(regimen_id, topic, recommendation, section, source_label, source_url, checked_on)
select r.regimen_id, r.topic, r.recommendation, r.section, s.label, s.url, date '2026-12-04'
from rows r join src s using (regimen_id)
on conflict (regimen_id, topic) do update set recommendation = excluded.recommendation, section = excluded.section,
  source_label = excluded.source_label, source_url = excluded.source_url, checked_on = excluded.checked_on;

create or replace function public.nfq_smpc_safety() returns jsonb
language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('regimenId', regimen_id, 'topic', topic, 'recommendation', recommendation,
    'section', section, 'sourceLabel', source_label, 'sourceUrl', source_url, 'checkedOn', checked_on) order by regimen_id, id), '[]'::jsonb)
  from nfq_reference.smpc_safety
$$;
revoke all on function public.nfq_smpc_safety() from public;
grant execute on function public.nfq_smpc_safety() to anon, authenticated;
