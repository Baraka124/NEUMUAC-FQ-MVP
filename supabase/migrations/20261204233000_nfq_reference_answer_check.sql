-- Before-and-after check. A fixed reference set of genotypes keeps its accepted answer (EU and
-- US status per medicine). Every night, and on request, the platform recomputes the set and
-- records each genotype whose answer changed. A run with changes drafts a change passport; when a
-- reviewer decides that passport, the new answers become the reference. So no change to the
-- answer, from a rule release or a catalogue edit, goes unnoticed or unreviewed.
--
-- Reference set: every catalogue variant with F508del (the F508del-based indications), with
-- G542X (a class I partner: the EU exclusion of two class I alleles) and on both alleles
-- (homozygous rules), plus every genotype of a saved case or an MDT validation case.

create table nfq_audit.reference_genotype (
  id         bigint generated always as identity primary key,
  allele1_id bigint not null references public.variants(id) on delete cascade,
  allele2_id bigint not null references public.variants(id) on delete cascade,
  partner    text not null check (partner in ('F508del','G542X','homozygous','case')),
  unique (allele1_id, allele2_id)
);
create table nfq_audit.reference_answer (
  genotype_id bigint primary key references nfq_audit.reference_genotype(id) on delete cascade,
  answer      jsonb not null,
  rules       jsonb not null,
  accepted_at timestamptz not null default now()
);
create table nfq_audit.reference_run (
  id          bigint generated always as identity primary key,
  started_at  timestamptz not null default now(),
  finished_at timestamptz,
  reason      text not null check (reason in ('nightly','request','baseline')),
  requested_by uuid,
  rules       jsonb not null,
  next_from   bigint not null default 0,
  total       int not null default 0,
  checked     int not null default 0,
  added       int not null default 0,
  changed     int not null default 0,
  passport_id bigint references nfq_audit.change_passport(id)
);
create unique index reference_run_one_open on nfq_audit.reference_run ((true)) where finished_at is null;
create table nfq_audit.reference_change (
  run_id      bigint not null references nfq_audit.reference_run(id),
  genotype_id bigint not null references nfq_audit.reference_genotype(id) on delete cascade,
  before      jsonb not null,
  after       jsonb not null,
  primary key (run_id, genotype_id)
);
alter table nfq_audit.reference_genotype enable row level security;
alter table nfq_audit.reference_answer enable row level security;
alter table nfq_audit.reference_run enable row level security;
alter table nfq_audit.reference_change enable row level security;
revoke all on nfq_audit.reference_genotype, nfq_audit.reference_answer, nfq_audit.reference_run, nfq_audit.reference_change from anon, authenticated;

alter table nfq_audit.change_passport add column reference_run_id bigint references nfq_audit.reference_run(id);

-- The compact answer kept per genotype: {"eti":["eligible","eligible"], ...} (EU, US).
create function nfq_audit.reference_compact(a bigint, b bigint) returns jsonb language sql stable set search_path to '' as $$
  select coalesce(jsonb_object_agg(r->>'id', jsonb_build_array(r->'eu'->>'status', r->'us'->>'status')), '{}'::jsonb)
    from jsonb_array_elements(public.nfq_genotype_answer(a, b)->'regimens') r
$$;

create function nfq_audit.reference_set_refresh() returns int language plpgsql set search_path to '' as $$
declare f bigint := (select id from public.variants where legacy_name = 'F508del');
        g bigint := (select id from public.variants where legacy_name = 'G542X'); n int;
begin
  if f is null or g is null then raise exception 'F508del and G542X must be in the catalogue'; end if;
  insert into nfq_audit.reference_genotype (allele1_id, allele2_id, partner)
  select least(v.id, f), greatest(v.id, f), 'F508del' from public.variants v union all
  select least(v.id, g), greatest(v.id, g), 'G542X' from public.variants v where v.id <> f union all
  select v.id, v.id, 'homozygous' from public.variants v where v.id not in (f, g) union all
  select distinct least(a.allele1_id, a.allele2_id), greatest(a.allele1_id, a.allele2_id), 'case'
    from public.genotype_assessments a where a.allele1_id is not null and a.allele2_id is not null union all
  select distinct least(c.allele1, c.allele2), greatest(c.allele1, c.allele2), 'case'
    from nfq_audit.validation_cases c where c.allele1 is not null and c.allele2 is not null
  on conflict (allele1_id, allele2_id) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

create function nfq_audit.reference_run_start(p_reason text, p_by uuid default null) returns bigint language plpgsql set search_path to '' as $$
declare id bigint;
begin
  if exists (select 1 from nfq_audit.reference_run where finished_at is null) then
    return (select r.id from nfq_audit.reference_run r where r.finished_at is null);
  end if;
  perform nfq_audit.reference_set_refresh();
  insert into nfq_audit.reference_run (reason, requested_by, rules, total)
  values (p_reason, p_by, public.nfq_data_versions()->'rules', (select count(*) from nfq_audit.reference_genotype))
  returning reference_run.id into id;
  return id;
end $$;

-- Words of the genotype answer page, for the drafted passport.
create function nfq_audit.reference_word(s text) returns text language sql immutable set search_path to '' as $$
  select case s when 'eligible' then 'Within the label' when 'not_eligible' then 'Outside the label'
                when 'undetermined' then 'Cannot be decided' when 'check' then 'Check the label' else coalesce(s, 'not given') end
$$;

-- A finished run with changes: draft one change passport describing them, unless a drafted
-- passport from an earlier run is still waiting for review.
create function nfq_audit.reference_draft_passport(p_run bigint) returns bigint language plpgsql set search_path to '' as $$
declare r nfq_audit.reference_run; prev jsonb; pid bigint; impact jsonb; concerns jsonb; keys text[]; before_t text; after_t text;
begin
  select * into r from nfq_audit.reference_run where id = p_run;
  if r.changed = 0 then return null; end if;
  if exists (select 1 from nfq_audit.change_passport where status = 'draft' and reference_run_id is not null) then return null; end if;
  select a.rules into prev from nfq_audit.reference_answer a order by a.accepted_at desc limit 1;

  with d as (
    select c.genotype_id, k.key as regimen, role.i, role.name, c.before->k.key->>role.i as b, c.after->k.key->>role.i as a
      from nfq_audit.reference_change c
      cross join lateral jsonb_object_keys(c.before || c.after) k(key)
      cross join (values (0,'eu'),(1,'us')) role(i, name)
     where c.run_id = p_run),
  x as (select regimen, name, b, a, count(*) n from d where b is distinct from a group by 1,2,3,4),
  y as (select regimen, name,
          string_agg(nfq_audit.reference_word(b) || ' (' || n || ')', ' · ' order by n desc) filter (where true) as before,
          string_agg(nfq_audit.reference_word(a) || ' (' || n || ')', ' · ' order by n desc) as after
          from x group by 1, 2)
  select jsonb_agg(jsonb_build_object('regimenId', regimen, 'role', name, 'before', left(before, 300), 'after', left(after, 300)) order by regimen, name)
           || coalesce(jsonb_agg(jsonb_build_object('regimenId', regimen, 'role', 'sns', 'before', 'Follows the EU answer', 'after', 'Follows the EU answer: check the SNS financing for the new answer'))
                filter (where name = 'eu'), '[]'::jsonb),
         array_agg(distinct s.key) filter (where s.key is not null)
    into impact, keys
    from y left join nfq_reference.source_registry s on s.regimen_id = y.regimen and s.role = y.name;
  if impact is null or jsonb_array_length(impact) = 0 then return null; end if;
  if jsonb_array_length(impact) > 30 then impact := (select jsonb_agg(e) from (select e from jsonb_array_elements(impact) e limit 30) q); end if;

  select jsonb_agg(jsonb_build_object('label', label, 'variants', left(names, 2000)))
    into concerns
    from (select case g.partner when 'F508del' then 'With F508del' when 'G542X' then 'With G542X (class I)'
                   when 'homozygous' then 'On both alleles' else 'Genotypes of saved or MDT cases' end || ' (' || count(*) || ')' as label,
                 string_agg(case when g.partner = 'case' then v1.legacy_name || ' / ' || v2.legacy_name when v1.legacy_name = g.partner then v2.legacy_name else v1.legacy_name end, ', '
                   order by case when v1.legacy_name = g.partner then v2.legacy_name else v1.legacy_name end) as names
            from nfq_audit.reference_change c join nfq_audit.reference_genotype g on g.id = c.genotype_id
            join public.variants v1 on v1.id = g.allele1_id join public.variants v2 on v2.id = g.allele2_id
           where c.run_id = p_run group by g.partner order by g.partner) q;

  select string_agg(REGIMEN || ' · ' || upper(e->>'role') || ': ' || (e->>'before'), '; '), string_agg(REGIMEN || ' · ' || upper(e->>'role') || ': ' || (e->>'after'), '; ')
    into before_t, after_t
    from (select e, case e->>'regimenId' when 'eti' then 'ETI' when 'alyftrek' then 'Alyftrek' when 'ivacaftor' then 'Ivacaftor'
                 when 'tezacaftor_ivacaftor' then 'Tez/iva' when 'lumacaftor_ivacaftor' then 'Lum/iva' else e->>'regimenId' end as REGIMEN
            from jsonb_array_elements(impact) e where e->>'role' <> 'sns') q;

  insert into nfq_audit.change_passport (effective_on, significance, headline, summary, before_text, after_text, concerns, impact,
    action_text, source_keys, rule_from, rule_to, reference_run_id)
  values (r.started_at::date, 'answer',
    left(r.changed || ' reference genotype' || case when r.changed = 1 then ' has' else 's have' end || ' a different answer since the last accepted check', 200),
    left('The before-and-after check of ' || to_char(r.started_at at time zone 'Europe/Madrid', 'DD Mon YYYY HH24:MI') || ' recomputed '
      || r.checked || ' reference genotypes (every catalogue variant with F508del, with G542X as a class I partner and on both alleles, and the genotypes of saved and MDT cases) and found '
      || r.changed || ' with a different EU or US answer. Rules in force: ' || coalesce((select string_agg(value, ', ') from jsonb_each_text(r.rules)), '—') || '.', 2000),
    left('Accepted answers: ' || coalesce(before_t, '—') || '.', 2000),
    left('Answers now: ' || coalesce(after_t, '—') || '.', 2000),
    concerns, impact,
    'Check that each change is intended by comparing it with the rule or catalogue change of the same day in the corrective-action log. Approve to share it with clinicians, or dismiss it with the reason. Deciding this passport accepts these answers as the new reference.',
    coalesce(keys, array['ema_kaftrio']), prev->>'genotypeAnswer', r.rules->>'genotypeAnswer', p_run)
  returning id into pid;
  update nfq_audit.reference_run set passport_id = pid where id = p_run;
  return pid;
end $$;

-- One step of the open run: up to p_limit genotypes. New genotypes join the reference as they
-- are; a different answer is recorded as a change. Called every minute by pg_cron.
create function nfq_audit.reference_run_step(p_limit int default 600) returns jsonb language plpgsql set search_path to '' as $$
declare r nfq_audit.reference_run; g record; now_a jsonb; was jsonb; last_id bigint; n int := 0; n_add int := 0; chg int := 0;
begin
  if not pg_try_advisory_xact_lock(hashtext('nfq_reference_run_step')) then return jsonb_build_object('busy', true); end if;
  select * into r from nfq_audit.reference_run where finished_at is null for update;
  if not found then return jsonb_build_object('idle', true); end if;
  for g in select id, allele1_id, allele2_id from nfq_audit.reference_genotype where id > r.next_from order by id limit p_limit loop
    now_a := nfq_audit.reference_compact(g.allele1_id, g.allele2_id);
    select answer into was from nfq_audit.reference_answer where genotype_id = g.id;
    if was is null then
      insert into nfq_audit.reference_answer (genotype_id, answer, rules) values (g.id, now_a, r.rules); n_add := n_add + 1;
    elsif was is distinct from now_a then
      insert into nfq_audit.reference_change (run_id, genotype_id, before, after) values (r.id, g.id, was, now_a); chg := chg + 1;
    end if;
    n := n + 1; last_id := g.id;
  end loop;
  if n = 0 then
    update nfq_audit.reference_run set finished_at = now() where id = r.id;
    perform nfq_audit.reference_draft_passport(r.id);
    return jsonb_build_object('run', r.id, 'finished', true);
  end if;
  update nfq_audit.reference_run set next_from = last_id, checked = checked + n, added = added + n_add, changed = changed + chg where id = r.id;
  return jsonb_build_object('run', r.id, 'checked', n, 'added', n_add, 'changed', chg);
end $$;

-- Deciding a drafted passport accepts the run's answers as the new reference.
create function nfq_audit.reference_accept_on_decision() returns trigger language plpgsql set search_path to '' as $$
begin
  if new.reference_run_id is not null and old.status = 'draft' and new.status <> 'draft' then
    update nfq_audit.reference_answer a set answer = c.after, rules = r.rules, accepted_at = now()
      from nfq_audit.reference_change c join nfq_audit.reference_run r on r.id = c.run_id
     where c.run_id = new.reference_run_id and a.genotype_id = c.genotype_id;
    -- Later runs found the same changes against the old reference; they are now accepted too.
    update nfq_audit.reference_answer a set answer = c.after, rules = r.rules, accepted_at = now()
      from nfq_audit.reference_change c join nfq_audit.reference_run r on r.id = c.run_id
     where c.run_id > new.reference_run_id and r.finished_at is not null and a.genotype_id = c.genotype_id and a.answer = c.before
       and not exists (select 1 from nfq_audit.reference_change c2 where c2.genotype_id = c.genotype_id and c2.run_id > c.run_id);
  end if;
  return null;
end $$;
create trigger change_passport_accept_reference after update on nfq_audit.change_passport
  for each row execute function nfq_audit.reference_accept_on_decision();

-- For the What's changed page: the last runs, and a run on request (administrators).
create function public.nfq_reference_check() returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare role text := public.nfq_member_role(auth.uid());
begin
  if auth.uid() is null or role is null or role not in ('reviewer','administrator') then
    raise exception 'The before-and-after check is for reviewers and administrators' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'genotypes', (select count(*) from nfq_audit.reference_genotype),
    'runs', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'startedAt', started_at, 'finishedAt', finished_at, 'reason', reason,
               'total', total, 'checked', checked, 'added', added, 'changed', changed, 'passportId', passport_id,
               'rule', rules->>'genotypeAnswer') order by id desc)
             from (select * from nfq_audit.reference_run order by id desc limit 10) q), '[]'::jsonb));
end $$;
revoke all on function public.nfq_reference_check() from public, anon;
grant execute on function public.nfq_reference_check() to authenticated;

create function public.nfq_reference_check_request() returns jsonb language plpgsql security definer set search_path to '' as $$
declare role text := public.nfq_member_role(auth.uid()); id bigint;
begin
  if auth.uid() is null or role is distinct from 'administrator' then
    raise exception 'Only an administrator can start the check' using errcode = '42501';
  end if;
  id := nfq_audit.reference_run_start('request', auth.uid());
  return jsonb_build_object('run', id);
end $$;
revoke all on function public.nfq_reference_check_request() from public, anon;
grant execute on function public.nfq_reference_check_request() to authenticated;

-- The first run records the reference as it stands (rules genotype-answer-v5, null-prediction-v3).
select nfq_audit.reference_run_start('baseline');

select cron.schedule('nfq-reference-check-nightly', '23 2 * * *', $$select nfq_audit.reference_run_start('nightly')$$);
select cron.schedule('nfq-reference-check-step', '* * * * *', $$select nfq_audit.reference_run_step(600)$$);
