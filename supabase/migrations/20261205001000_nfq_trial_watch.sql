-- Trial watch. Every night the nfq-source-watch edge function (mode "trials") reads the cystic
-- fibrosis studies updated on ClinicalTrials.gov and sends, for each, the CFTR variant names found
-- in its title, keywords and eligibility criteria. Names are resolved to catalogue records with
-- the same rule as the search (nfq_audit.resolve_allele); a study that names no catalogue variant
-- is not kept. public.nfq_trial_watch_record() keeps the register and opens an alert when a study
-- that names a variant is new, starts recruiting, or posts results: posted results are what can
-- change what is known about a variant, and a reviewer decides whether they do (and drafts a
-- change passport if so). The first run records the register without alerts.

create table nfq_reference.clinical_trial (
  nct_id        text primary key check (nct_id ~ '^NCT\d{8}$'),
  title         text not null,
  status        text not null,
  phases        text[] not null default '{}',
  sponsor       text,
  interventions text[] not null default '{}',
  start_date    text,
  last_update   date,
  results_posted date,
  variant_ids   bigint[] not null,
  variant_names text[] not null,
  first_seen    date not null default current_date,
  last_seen     date not null default current_date
);
alter table nfq_reference.clinical_trial enable row level security;
revoke all on nfq_reference.clinical_trial from anon, authenticated;
create index clinical_trial_variants on nfq_reference.clinical_trial using gin (variant_ids);

alter table nfq_audit.source_alert drop constraint source_alert_kind_check;
alter table nfq_audit.source_alert add constraint source_alert_kind_check
  check (kind in ('revised','new_session','safety_letter','unreadable','trial_new','trial_recruiting','trial_results'));

-- p: {"studies":[{"nctId","title","status","phases":[],"sponsor","interventions":[],"start","lastUpdate","resultsPosted","names":[...]}],"errors":[]}
create function public.nfq_trial_watch_record(p jsonb) returns jsonb language plpgsql security definer set search_path to '' as $$
declare st jsonb; ids bigint[]; names text[]; old nfq_reference.clinical_trial; baseline boolean := not exists (select 1 from nfq_reference.clinical_trial);
        kept int := 0; al int := 0; url text; label text;
begin
  for st in select * from jsonb_array_elements(coalesce(p->'studies', '[]'::jsonb)) loop
    if coalesce(st->>'nctId', '') !~ '^NCT\d{8}$' then continue; end if;
    select array_agg(distinct (r->>'id')::bigint), array_agg(distinct r->>'name')
      into ids, names
      from jsonb_array_elements_text(coalesce(st->'names', '[]'::jsonb)) n
      cross join lateral (select nfq_audit.resolve_allele(n) r) q
     where r ? 'id';
    if ids is null then continue; end if;
    select * into old from nfq_reference.clinical_trial where nct_id = st->>'nctId';
    insert into nfq_reference.clinical_trial (nct_id, title, status, phases, sponsor, interventions, start_date, last_update, results_posted, variant_ids, variant_names)
    values (st->>'nctId', left(st->>'title', 400), coalesce(st->>'status', 'UNKNOWN'),
            coalesce((select array_agg(x) from jsonb_array_elements_text(st->'phases') x), '{}'), left(st->>'sponsor', 200),
            coalesce((select array_agg(left(x, 200)) from jsonb_array_elements_text(st->'interventions') x), '{}'),
            st->>'start', nullif(st->>'lastUpdate', '')::date, nullif(st->>'resultsPosted', '')::date, ids, names)
    on conflict (nct_id) do update set title = excluded.title, status = excluded.status, phases = excluded.phases, sponsor = excluded.sponsor,
      interventions = excluded.interventions, start_date = excluded.start_date, last_update = excluded.last_update,
      results_posted = excluded.results_posted, variant_ids = excluded.variant_ids, variant_names = excluded.variant_names, last_seen = current_date;
    kept := kept + 1;
    if baseline then continue; end if;
    url := 'https://clinicaltrials.gov/study/' || (st->>'nctId');
    label := (st->>'nctId') || ' (' || array_to_string(names[1:6], ', ') || case when cardinality(names) > 6 then ', …' else '' end || ')';
    if old.nct_id is null then
      insert into nfq_audit.source_alert (kind, title, now_value, url, detail)
      values ('trial_new', left('New trial naming ' || label, 300), st->>'nctId', url,
              left(coalesce(st->>'title', '') || ' · ' || coalesce(st->>'status', '') || '. A new study that names these variants: no answer changes until it reports.', 2000))
      on conflict do nothing;
      if found then al := al + 1; end if;
    elsif old.status <> 'RECRUITING' and st->>'status' = 'RECRUITING' then
      insert into nfq_audit.source_alert (kind, title, now_value, url, detail)
      values ('trial_recruiting', left('Now recruiting: ' || label, 300), (st->>'nctId') || ' recruiting', url,
              left(coalesce(st->>'title', '') || '. Patients with these variants may be eligible to enrol.', 2000))
      on conflict do nothing;
      if found then al := al + 1; end if;
    end if;
    if nullif(st->>'resultsPosted', '') is not null and (old.nct_id is null or old.results_posted is null) then
      insert into nfq_audit.source_alert (kind, title, now_value, issued_on, url, detail)
      values ('trial_results', left('Results posted: ' || label, 300), (st->>'nctId') || ' results', (st->>'resultsPosted')::date, url || '?tab=results',
              left(coalesce(st->>'title', '') || '. Read the results: if they change what is known about these variants, draft a change passport; otherwise close with the reason.', 2000))
      on conflict do nothing;
      if found then al := al + 1; end if;
    end if;
  end loop;
  insert into nfq_audit.source_watch_run (confirmed, alerts, errors)
  values (kept, al, coalesce(p->'errors', '[]'::jsonb) || case when baseline then '["trial register recorded (first run, no alerts)"]'::jsonb else '[]'::jsonb end);
  return jsonb_build_object('kept', kept, 'alerts', al, 'baseline', baseline);
end $$;
revoke all on function public.nfq_trial_watch_record(jsonb) from public, anon, authenticated;
grant execute on function public.nfq_trial_watch_record(jsonb) to service_role;

-- Trials that name a variant, for the genotype answer (public, like the answer itself).
create function public.nfq_trials_for(p_allele1 bigint, p_allele2 bigint) returns jsonb
language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('nctId', t.nct_id, 'title', t.title, 'status', t.status, 'phases', t.phases,
           'resultsPosted', t.results_posted, 'names', t.variant_names, 'lastUpdate', t.last_update)
           order by (t.status in ('RECRUITING','NOT_YET_RECRUITING','ENROLLING_BY_INVITATION')) desc, t.results_posted desc nulls last, t.last_update desc), '[]'::jsonb)
    from nfq_reference.clinical_trial t
   where t.variant_ids && array_remove(array[p_allele1, p_allele2], (select id from public.variants where legacy_name = 'F508del'))
$$;
revoke all on function public.nfq_trials_for(bigint, bigint) from public;
grant execute on function public.nfq_trials_for(bigint, bigint) to anon, authenticated;

-- Nightly at 07:05 UTC, after the source watch; same authorisation as the other watches.
select cron.schedule('nfq-trial-watch-nightly', '5 7 * * *',
  replace(replace(replace(replace((select command from cron.job where jobname = 'nfq-source-refresh-monthly'),
    'nfq-source-refresh''', 'nfq-source-watch'''), '''source_refresh''', '''source_watch'''), '300000', '120000'),
    '''{}''::jsonb', '''{"mode":"trials"}''::jsonb'));
do $$ begin
  if (select command from cron.job where jobname = 'nfq-trial-watch-nightly') not like '%"mode":"trials"%' then raise exception 'Trial watch schedule not written as intended'; end if;
end $$;
