-- Where each piece of information comes from and how old it is. The date that matters first is the
-- date of the information itself (the revision of the product information, the date of a financing
-- decision, the year a study was published, the release of a database); the date the platform last
-- checked it against the original comes second, with a recheck limit so an overdue check shows.
-- Revisions of the EMA product information as stated on each EPAR page, checked 4 Dec 2026.

create table nfq_reference.source_registry (
  key          text primary key,
  title        text not null,
  issuer       text not null,
  kind         text not null check (kind in ('regulatory','financing','database','publication','guidance','law')),
  url          text not null,
  revision     text,
  issued_on    date,
  issued_year  int  not null check (issued_year between 1990 and 2100),
  issued_text  text not null,
  checked_on   date not null,
  recheck_days int  not null check (recheck_days between 1 and 730),
  regimen_id   text,
  role         text check (role in ('eu','us','sns')),
  unique (regimen_id, role)
);
alter table nfq_reference.source_registry enable row level security;
revoke all on nfq_reference.source_registry from anon, authenticated;

insert into nfq_reference.source_registry (key, title, issuer, kind, url, revision, issued_on, issued_year, issued_text, checked_on, recheck_days, regimen_id, role) values
 ('ema_kaftrio', 'Kaftrio product information (EU)', 'EMA', 'regulatory', 'https://www.ema.europa.eu/en/medicines/human/EPAR/kaftrio', 'VR/0000333715', '2026-03-18', 2026, 'revised 18 Mar 2026', '2026-12-04', 30, 'eti', 'eu'),
 ('ema_alyftrek', 'Alyftrek product information (EU)', 'EMA', 'regulatory', 'https://www.ema.europa.eu/en/medicines/human/EPAR/alyftrek', 'VR/0000332466', '2026-07-23', 2026, 'revised 23 Jul 2026', '2026-12-04', 30, 'alyftrek', 'eu'),
 ('ema_kalydeco', 'Kalydeco product information (EU)', 'EMA', 'regulatory', 'https://www.ema.europa.eu/en/medicines/human/EPAR/kalydeco', 'WS2551', '2025-04-04', 2025, 'revised 4 Apr 2025', '2026-12-04', 30, 'ivacaftor', 'eu'),
 ('ema_symkevi', 'Symkevi product information (EU)', 'EMA', 'regulatory', 'https://www.ema.europa.eu/en/medicines/human/EPAR/symkevi', 'PSUR/0000269024', '2025-11-17', 2025, 'revised 17 Nov 2025', '2026-12-04', 30, 'tezacaftor_ivacaftor', 'eu'),
 ('ema_orkambi', 'Orkambi product information (EU)', 'EMA', 'regulatory', 'https://www.ema.europa.eu/en/medicines/human/EPAR/orkambi', 'PSUR/0000296584', '2026-03-26', 2026, 'revised 26 Mar 2026', '2026-12-04', 30, 'lumacaftor_ivacaftor', 'eu'),
 ('fda_trikafta', 'Trikafta prescribing information (US)', 'FDA', 'regulatory', 'https://www.accessdata.fda.gov/drugsatfda_docs/label/2026/212273Orig1s014%20,%20217660Orig1s008correctedlbl.pdf', '03/2026', null, 2026, 'revised 03/2026', '2026-12-04', 30, 'eti', 'us'),
 ('fda_kalydeco', 'Kalydeco prescribing information (US)', 'FDA', 'regulatory', 'https://www.accessdata.fda.gov/scripts/cder/daf/index.cfm?event=overview.process&ApplNo=203188', '03/2026', null, 2026, 'revised 03/2026', '2026-12-04', 30, 'ivacaftor', 'us'),
 ('fda_alyftrek', 'Alyftrek prescribing information (US)', 'FDA', 'regulatory', 'https://www.accessdata.fda.gov/drugsatfda_docs/label/2026/218730s003lbl.pdf', 'S-003', null, 2026, 'label of 2026 (supplement 003)', '2026-12-04', 30, 'alyftrek', 'us'),
 ('fda_symdeko', 'Symdeko prescribing information (US)', 'FDA', 'regulatory', 'https://www.accessdata.fda.gov/scripts/cder/daf/index.cfm?event=overview.process&ApplNo=210491', null, null, 2026, 'current label (Drugs@FDA)', '2026-12-04', 30, 'tezacaftor_ivacaftor', 'us'),
 ('fda_orkambi', 'Orkambi prescribing information (US)', 'FDA', 'regulatory', 'https://www.accessdata.fda.gov/drugsatfda_docs/label/2024/206038s018%2C211358s006lbl.pdf', 'S-018', null, 2024, 'label of 2024 (supplement 018)', '2026-12-04', 30, 'lumacaftor_ivacaftor', 'us'),
 ('cipm_269', 'Interministerial Pricing Commission, session 269', 'Ministerio de Sanidad (CIPM)', 'financing', 'https://vsf-iwsold-pro-portal.sanidad.gob.es/areas/farmacia/precios/comisionInteministerial/acuerdosNotasInformativas/docs/Acuerdos_CIPM_269.pdf', 'Session 269', '2026-04-28', 2026, 'agreed 28 Apr 2026', '2026-12-04', 30, null, null),
 ('sns_alyftrek', 'Alyftrek public report (financing)', 'Ministerio de Sanidad', 'financing', 'https://www.sanidad.gob.es/areas/farmacia/precios/comisionInteministerial/informesPublicos/docs/InformePublicoAlyftrek.pdf', null, '2026-07-30', 2026, 'published 30 Jul 2026', '2026-12-04', 30, 'alyftrek', 'sns'),
 ('sns_kalydeco', 'CIPM note, June 2024 (Kalydeco infants)', 'Ministerio de Sanidad (CIPM)', 'financing', 'https://www.sanidad.gob.es/areas/farmacia/precios/comisionInteministerial/acuerdosNotasInformativas/docs/NOTAINFORMATIVACIPM_JUNIO2024.pdf', null, '2024-06-19', 2024, 'agreed 19 Jun 2024', '2026-12-04', 30, 'ivacaftor', 'sns'),
 ('sns_eti', 'CIPM session 269 (Kaftrio)', 'Ministerio de Sanidad (CIPM)', 'financing', 'https://vsf-iwsold-pro-portal.sanidad.gob.es/areas/farmacia/precios/comisionInteministerial/acuerdosNotasInformativas/docs/Acuerdos_CIPM_269.pdf', 'Session 269', '2026-04-28', 2026, 'agreed 28 Apr 2026', '2026-12-04', 30, 'eti', 'sns'),
 ('sns_symkevi', 'CIPM session 269 (Symkevi)', 'Ministerio de Sanidad (CIPM)', 'financing', 'https://vsf-iwsold-pro-portal.sanidad.gob.es/areas/farmacia/precios/comisionInteministerial/acuerdosNotasInformativas/docs/Acuerdos_CIPM_269.pdf', 'Session 269', '2026-04-28', 2026, 'agreed 28 Apr 2026', '2026-12-04', 30, 'tezacaftor_ivacaftor', 'sns'),
 ('sns_orkambi', 'CIPM session 269 (Orkambi)', 'Ministerio de Sanidad (CIPM)', 'financing', 'https://vsf-iwsold-pro-portal.sanidad.gob.es/areas/farmacia/precios/comisionInteministerial/acuerdosNotasInformativas/docs/Acuerdos_CIPM_269.pdf', 'Session 269', '2026-04-28', 2026, 'agreed 28 Apr 2026', '2026-12-04', 30, 'lumacaftor_ivacaftor', 'sns'),
 ('cftr2', 'CFTR2 variant list', 'Johns Hopkins University', 'database', 'https://cftr2.org', '30 Jan 2026 release', '2026-01-30', 2026, 'release of 30 Jan 2026', '2026-11-30', 30, null, null),
 ('clinvar', 'ClinVar', 'NCBI', 'database', 'https://www.ncbi.nlm.nih.gov/clinvar/', 'snapshot 2 Dec 2026', '2026-12-02', 2026, 'snapshot of 2 Dec 2026', '2026-12-02', 7, null, null),
 ('burgel_2025', 'Burgel PR et al., class I CFTR variants and ETI', 'eClinicalMedicine 2025;88:103476', 'publication', 'https://doi.org/10.1016/j.eclinm.2025.103476', null, null, 2025, 'published 2025', '2026-12-04', 365, null, null),
 ('bihler_2026', 'Bihler H et al., vanzacaftor response in FRT cells', 'J Cyst Fibros 2026', 'publication', 'https://doi.org/10.1016/j.jcf.2026.08.010', null, null, 2026, 'published 2026', '2026-12-03', 365, null, null),
 ('ecfs_vst_2023', 'ECFS standards of care for variant-specific therapy', 'J Cyst Fibros 2023;22:17-30', 'guidance', 'https://eprints.soton.ac.uk/487818/', null, '2022-10-28', 2022, 'published online 28 Oct 2022', '2026-12-04', 365, null, null),
 ('rd_1015_2009', 'Real Decreto 1015/2009 (medicines in special situations)', 'BOE', 'law', 'https://www.boe.es/buscar/pdf/2009/BOE-A-2009-12002-consolidado.pdf', 'consolidated text', '2009-06-19', 2009, 'in force since 2009 (consolidated)', '2026-12-04', 365, null, null);

-- Every source, with its own date first, the check second, and whether the check is overdue.
create or replace function public.nfq_source_freshness()
returns jsonb language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'key', key, 'title', title, 'issuer', issuer, 'kind', kind, 'url', url, 'revision', revision,
    'issuedOn', issued_on, 'issuedYear', issued_year, 'issuedText', issued_text, 'checkedOn', checked_on, 'recheckDays', recheck_days,
    'overdue', checked_on + recheck_days < current_date, 'regimenId', regimen_id, 'role', role) order by kind, key), '[]'::jsonb)
  from nfq_reference.source_registry
$$;
revoke all on function public.nfq_source_freshness() from public;
grant execute on function public.nfq_source_freshness() to anon, authenticated;
