-- Spain: public financing (SNS pharmaceutical benefit) of each modulator regimen, as the Ministry of
-- Health published it. Reference facts with their official source; the genotype answer shows them
-- beside the EU decision. Nothing here changes whether a genotype is inside a label.
create table if not exists nfq_reference.es_financing(
  regimen_id text primary key check (regimen_id in ('eti','alyftrek','ivacaftor','tezacaftor_ivacaftor','lumacaftor_ivacaftor')),
  product text not null,
  financed_scope text not null,
  financed_ages text not null,
  outside_financing text,
  conditions text not null,
  decision text not null,
  source_label text not null,
  source_url text not null check (source_url like 'https://%'),
  checked_on date not null
);
alter table nfq_reference.es_financing enable row level security;
revoke all on nfq_reference.es_financing from public, anon, authenticated;

insert into nfq_reference.es_financing values
('eti','Kaftrio + Kalydeco',
 'Cystic fibrosis with at least one non-Class I CFTR mutation (Kaftrio in combination with ivacaftor).',
 'from 2 years', null,
 'Hospital dispensing; VALTERMED pharmacoclinical protocol; annual price-volume review.',
 'Extension of indication financed: CIPM session 269, 28 Apr 2026.',
 'Ministerio de Sanidad, Acuerdos CIPM 269 (Kaftrio pp. 28-30; Kalydeco pp. 31-34)',
 'https://vsf-iwsold-pro-portal.sanidad.gob.es/areas/farmacia/precios/comisionInteministerial/acuerdosNotasInformativas/docs/Acuerdos_CIPM_269.pdf',
 '2026-12-04'),
('alyftrek','Alyftrek',
 'Cystic fibrosis with at least one non-Class I CFTR mutation (the authorised indication).',
 'from 6 years', null,
 'Hospital use; patient follow-up registry in VALTERMED; annual price-volume agreement.',
 'Financing proposed by the CIPM on 28 Apr 2026; public report published 30 Jul 2026.',
 'Ministerio de Sanidad, Informe público Alyftrek (30 Jul 2026)',
 'https://www.sanidad.gob.es/areas/farmacia/precios/comisionInteministerial/informesPublicos/docs/InformePublicoAlyftrek.pdf',
 '2026-12-04'),
('ivacaftor','Kalydeco (monotherapy)',
 'R117H or one of the gating mutations G551D, G1244E, G1349D, G178R, G551S, S1251N, S1255P, S549N, S549R.',
 'from 4 months',
 'Infants from 1 to under 4 months are in the EU authorisation but not in this financing.',
 'Hospital dispensing.',
 'Infant extension (from 4 months) financed: CIPM, 19 Jun 2024.',
 'Ministerio de Sanidad, Nota informativa CIPM junio 2024',
 'https://www.sanidad.gob.es/areas/farmacia/precios/comisionInteministerial/acuerdosNotasInformativas/docs/NOTAINFORMATIVACIPM_JUNIO2024.pdf',
 '2026-12-04'),
('tezacaftor_ivacaftor','Symkevi + Kalydeco',
 'F508del homozygous, or F508del with one of the second-allele mutations named in the indication.',
 'from 6 years', null,
 'Hospital dispensing; VALTERMED pharmacoclinical protocol.',
 'Financed since 1 Nov 2019; conditions revised at CIPM session 269, 28 Apr 2026.',
 'Ministerio de Sanidad, Acuerdos CIPM 269 (Symkevi pp. 18-19)',
 'https://vsf-iwsold-pro-portal.sanidad.gob.es/areas/farmacia/precios/comisionInteministerial/acuerdosNotasInformativas/docs/Acuerdos_CIPM_269.pdf',
 '2026-12-04'),
('lumacaftor_ivacaftor','Orkambi',
 'F508del homozygous: granules from 1 to 5 years, tablets from 6 to 11 years.',
 'from 1 to 11 years',
 'From 12 years Orkambi is not financed; Symkevi or Kaftrio are the financed options.',
 'Hospital dispensing; VALTERMED pharmacoclinical protocol.',
 'Conditions revised at CIPM session 269, 28 Apr 2026.',
 'Ministerio de Sanidad, Acuerdos CIPM 269 (Orkambi pp. 16-18)',
 'https://vsf-iwsold-pro-portal.sanidad.gob.es/areas/farmacia/precios/comisionInteministerial/acuerdosNotasInformativas/docs/Acuerdos_CIPM_269.pdf',
 '2026-12-04')
on conflict (regimen_id) do update set product=excluded.product, financed_scope=excluded.financed_scope,
  financed_ages=excluded.financed_ages, outside_financing=excluded.outside_financing, conditions=excluded.conditions,
  decision=excluded.decision, source_label=excluded.source_label, source_url=excluded.source_url, checked_on=excluded.checked_on;

create or replace function public.nfq_es_financing() returns jsonb
language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'regimenId', f.regimen_id, 'product', f.product, 'scope', f.financed_scope, 'ages', f.financed_ages,
    'outside', f.outside_financing, 'conditions', f.conditions, 'decision', f.decision,
    'sourceLabel', f.source_label, 'sourceUrl', f.source_url, 'checkedOn', f.checked_on) order by f.regimen_id), '[]'::jsonb)
  from nfq_reference.es_financing f
$$;
revoke all on function public.nfq_es_financing() from public;
grant execute on function public.nfq_es_financing() to anon, authenticated;
