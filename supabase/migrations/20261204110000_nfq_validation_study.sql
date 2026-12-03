-- Validation study: the platform answer against the multidisciplinary team (MDT) decision.
-- A reviewer enters an anonymised study code, the two alleles and the MDT decision per medicine.
-- The platform answer is computed by the server and frozen at entry, so later rule changes never
-- rewrite past agreement. No patient identifiers: the code is a study code, nothing else is kept.
create table if not exists nfq_audit.validation_cases(
  id bigint generated always as identity primary key,
  case_code text not null unique check (case_code ~ '^[A-Z0-9][A-Z0-9-]{2,23}$'),
  allele1 bigint not null references public.variants(id),
  allele2 bigint not null references public.variants(id),
  rule text not null,
  platform jsonb not null,   -- {regimenId: eligible|not_eligible|undetermined|check} (EU decision)
  mdt jsonb not null,        -- {regimenId: eligible|not_eligible}; a missing key means not assessed
  entered_by uuid not null,
  entered_at timestamptz not null default now()
);
alter table nfq_audit.validation_cases enable row level security;
revoke all on nfq_audit.validation_cases from public, anon, authenticated;

create or replace function public.nfq_validation_record(p_code text, p_allele1 bigint, p_allele2 bigint, p_mdt jsonb)
returns jsonb language plpgsql volatile security definer set search_path to '' as $$
declare actor uuid := auth.uid(); ans jsonb; plat jsonb; k text; v text; code text := upper(btrim(p_code)); new_id bigint;
begin
  if actor is null or coalesce(public.nfq_member_role(actor),'') not in ('reviewer','administrator') then
    raise exception 'Only reviewers can record validation cases' using errcode = '42501'; end if;
  if code is null or code !~ '^[A-Z0-9][A-Z0-9-]{2,23}$' then
    raise exception 'Use a study code of 3-24 letters, digits or hyphens' using errcode = '22023'; end if;
  if p_mdt is null or jsonb_typeof(p_mdt) <> 'object' or p_mdt = '{}'::jsonb then
    raise exception 'Record the MDT decision for at least one medicine' using errcode = '22023'; end if;
  for k, v in select key, value #>> '{}' from jsonb_each(p_mdt) loop
    if k not in ('eti','alyftrek','ivacaftor','tezacaftor_ivacaftor','lumacaftor_ivacaftor') or v not in ('eligible','not_eligible') then
      raise exception 'Unknown medicine or decision: %', k using errcode = '22023'; end if;
  end loop;
  ans := public.nfq_genotype_answer(p_allele1, p_allele2);
  if ans is null or ans->'regimens' is null then raise exception 'No genotype answer for these alleles' using errcode = '22023'; end if;
  select jsonb_object_agg(r->>'id', r->'eu'->>'status') into plat from jsonb_array_elements(ans->'regimens') r;
  insert into nfq_audit.validation_cases(case_code, allele1, allele2, rule, platform, mdt, entered_by)
  values (code, p_allele1, p_allele2, coalesce(ans->>'rule','unknown'), plat, p_mdt, actor)
  returning id into new_id;
  return jsonb_build_object('id', new_id, 'caseCode', code, 'rule', ans->>'rule', 'platform', plat);
exception when unique_violation then
  raise exception 'This study code is already recorded' using errcode = '23505';
end $$;

create or replace function public.nfq_validation_delete(p_code text)
returns boolean language plpgsql volatile security definer set search_path to '' as $$
declare actor uuid := auth.uid(); n int;
begin
  if actor is null or coalesce(public.nfq_member_role(actor),'') <> 'administrator' then
    raise exception 'Only administrators can remove validation cases' using errcode = '42501'; end if;
  delete from nfq_audit.validation_cases where case_code = upper(btrim(p_code));
  get diagnostics n = row_count;
  return n > 0;
end $$;

-- Agreement per medicine: platform EU decision vs MDT decision, with Cohen's kappa on the cases
-- where the platform decided. Undecided platform answers are counted apart, never as agreement.
create or replace function public.nfq_validation_summary()
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare actor uuid := auth.uid(); per jsonb; cases jsonb;
begin
  if actor is null or public.nfq_member_role(actor) is null then
    raise exception 'Members only' using errcode = '42501'; end if;
  with pairs as (
    select c.id, m.key regimen, m.value #>> '{}' mdt, c.platform->>m.key platform
    from nfq_audit.validation_cases c cross join lateral jsonb_each(c.mdt) m),
  t as (
    select regimen,
      count(*) assessed,
      count(*) filter (where platform in ('eligible','not_eligible')) decided,
      count(*) filter (where platform = 'eligible' and mdt = 'eligible') yy,
      count(*) filter (where platform = 'eligible' and mdt = 'not_eligible') yn,
      count(*) filter (where platform = 'not_eligible' and mdt = 'eligible') ny,
      count(*) filter (where platform = 'not_eligible' and mdt = 'not_eligible') nn
    from pairs group by regimen)
  select coalesce(jsonb_agg(jsonb_build_object(
    'regimenId', regimen, 'assessed', assessed, 'decided', decided, 'undecided', assessed - decided,
    'agree', yy + nn, 'platformYesMdtNo', yn, 'platformNoMdtYes', ny,
    'agreement', case when decided > 0 then round((yy + nn)::numeric / decided, 3) end,
    'kappa', case when decided > 0 then (
        select case when pe >= 1 then null else round((po - pe) / (1 - pe), 3) end
        from (select (yy + nn)::numeric / decided po,
                     (((yy + yn)::numeric * (yy + ny)) + ((ny + nn)::numeric * (yn + nn))) / (decided::numeric * decided) pe) k) end
  ) order by regimen), '[]'::jsonb) into per from t;
  select coalesce(jsonb_agg(jsonb_build_object('caseCode', c.case_code, 'allele1', a.legacy_name, 'allele2', b.legacy_name,
           'rule', c.rule, 'platform', c.platform, 'mdt', c.mdt, 'enteredAt', c.entered_at) order by c.entered_at desc), '[]'::jsonb)
    into cases
  from nfq_audit.validation_cases c join public.variants a on a.id = c.allele1 join public.variants b on b.id = c.allele2;
  return jsonb_build_object('perMedicine', per, 'cases', cases, 'total', jsonb_array_length(cases));
end $$;

revoke all on function public.nfq_validation_record(text,bigint,bigint,jsonb), public.nfq_validation_delete(text), public.nfq_validation_summary() from public, anon;
grant execute on function public.nfq_validation_record(text,bigint,bigint,jsonb), public.nfq_validation_delete(text), public.nfq_validation_summary() to authenticated;
