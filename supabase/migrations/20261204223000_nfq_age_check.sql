-- Age-aware answer. The genotype answer stays age-free (it is what a saved case freezes); the age
-- check is a separate rule that turns the authorised age and the Spanish financing age window into a
-- direct answer for one age, and names the formulation for that age. The age is never stored.
--
-- EU authorisation and formulation, checked on 4 Dec 2026 against EMA documents:
--  * Kalydeco granules: infants from 1 month, 3 kg to under 25 kg (EMA/110324/2024); tablets from
--    6 years and 25 kg (EPAR). With Kaftrio: granules 2 to under 6 years, tablets from 6 years.
--  * Kaftrio granules: 2 to under 6 years (CHMP opinion); tablets from 6 years.
--  * Alyftrek: tablets from 6 years. Symkevi with Kalydeco: tablets from 6 years.
--  * Orkambi granules: from 1 year (SmPC 4.1); tablets from 6 years.
-- Spanish financing ages: nfq_reference.es_financing (CIPM 269 and public reports, checked 4 Dec 2026).

create table nfq_reference.eu_age_band (
  regimen_id   text not null check (regimen_id in ('eti','alyftrek','ivacaftor','tezacaftor_ivacaftor','lumacaftor_ivacaftor')),
  from_months  int  not null check (from_months >= 0),
  to_months    int  check (to_months is null or to_months > from_months),
  formulation  text not null,
  source_label text not null,
  source_url   text not null,
  checked_on   date not null,
  primary key (regimen_id, from_months)
);
alter table nfq_reference.eu_age_band enable row level security;
revoke all on nfq_reference.eu_age_band from anon, authenticated;

insert into nfq_reference.eu_age_band values
 ('eti', 24, 72, 'Kaftrio granules in the morning and Kalydeco granules in the evening; dose by weight (SmPC 4.2).',
  'Kaftrio product information (granules, 2 to under 6 years)', 'https://www.ema.europa.eu/en/medicines/human/EPAR/kaftrio', '2026-12-04'),
 ('eti', 72, null, 'Kaftrio tablets in the morning and Kalydeco tablets in the evening; dose by age and weight (SmPC 4.2).',
  'Kaftrio product information (tablets, 6 years and older)', 'https://www.ema.europa.eu/en/medicines/human/EPAR/kaftrio', '2026-12-04'),
 ('alyftrek', 72, null, 'Alyftrek tablets once daily; dose by age and weight (SmPC 4.2).',
  'Alyftrek product information (6 years and older)', 'https://www.ema.europa.eu/en/medicines/human/EPAR/alyftrek', '2026-12-04'),
 ('ivacaftor', 1, 72, 'Kalydeco granules, 3 kg to under 25 kg; dose by age and weight (SmPC 4.2).',
  'Kalydeco product information (granules, from 1 month)', 'https://www.ema.europa.eu/en/medicines/human/EPAR/kalydeco', '2026-12-04'),
 ('ivacaftor', 72, null, 'Kalydeco tablets from 25 kg; under 25 kg the granules (SmPC 4.2).',
  'Kalydeco product information (tablets, 6 years and 25 kg)', 'https://www.ema.europa.eu/en/medicines/human/EPAR/kalydeco', '2026-12-04'),
 ('tezacaftor_ivacaftor', 72, null, 'Symkevi tablets in the morning and Kalydeco tablets in the evening; dose by age and weight (SmPC 4.2).',
  'Symkevi product information (6 years and older)', 'https://www.ema.europa.eu/en/medicines/human/EPAR/symkevi', '2026-12-04'),
 ('lumacaftor_ivacaftor', 12, 72, 'Orkambi granules every 12 hours; dose by age and weight (SmPC 4.2).',
  'Orkambi product information (granules, from 1 year)', 'https://www.ema.europa.eu/en/medicines/human/EPAR/orkambi', '2026-12-04'),
 ('lumacaftor_ivacaftor', 72, null, 'Orkambi tablets every 12 hours; dose by age (SmPC 4.2).',
  'Orkambi product information (tablets, 6 years and older)', 'https://www.ema.europa.eu/en/medicines/human/EPAR/orkambi', '2026-12-04');

alter table nfq_reference.es_financing add column from_months int, add column to_months int;
update nfq_reference.es_financing set from_months = case regimen_id when 'eti' then 24 when 'alyftrek' then 72 when 'ivacaftor' then 4
  when 'tezacaftor_ivacaftor' then 72 when 'lumacaftor_ivacaftor' then 12 end,
  to_months = case regimen_id when 'lumacaftor_ivacaftor' then 144 end;
do $$ begin
  if exists (select 1 from nfq_reference.es_financing where from_months is null) then raise exception 'financing ages incomplete'; end if;
end $$;

-- For one age (months, 0 to 1,440): per medicine, inside or outside the EU authorised age, the
-- formulation for that age, and inside, below or above the Spanish financing window.
create or replace function public.nfq_age_check(p_age_months int)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
begin
  if p_age_months is null or p_age_months < 0 or p_age_months > 1440 then
    raise exception 'Age must be 0 to 1,440 months' using errcode = '22023';
  end if;
  return (select jsonb_agg(jsonb_build_object(
      'regimenId', r.id,
      'euFromMonths', (select min(b.from_months) from nfq_reference.eu_age_band b where b.regimen_id = r.id),
      'euAge', case when p_age_months >= (select min(b.from_months) from nfq_reference.eu_age_band b where b.regimen_id = r.id) then 'within' else 'below' end,
      'formulation', (select jsonb_build_object('text', b.formulation, 'source', b.source_label, 'url', b.source_url)
                        from nfq_reference.eu_age_band b
                       where b.regimen_id = r.id and p_age_months >= b.from_months and (b.to_months is null or p_age_months < b.to_months)),
      'snsAge', (select case when p_age_months < f.from_months then 'below' when f.to_months is not null and p_age_months >= f.to_months then 'above' else 'within' end
                   from nfq_reference.es_financing f where f.regimen_id = r.id),
      'snsFromMonths', (select f.from_months from nfq_reference.es_financing f where f.regimen_id = r.id),
      'snsToMonths', (select f.to_months from nfq_reference.es_financing f where f.regimen_id = r.id)) order by r.ord)
    from (values ('eti',1),('alyftrek',2),('ivacaftor',3),('tezacaftor_ivacaftor',4),('lumacaftor_ivacaftor',5)) r(id, ord));
end $$;
revoke all on function public.nfq_age_check(int) from public;
grant execute on function public.nfq_age_check(int) to anon, authenticated;
