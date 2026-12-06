-- Case watch: saved cases are re-answered every night; when a medicine/jurisdiction answer changes,
-- the clinician who saved the case gets a notice with the new answer, its basis and its source.
-- Cases hold no patient data (two variant ids and an optional non-identifying code). Every run and
-- every notice is in the administrator activity record.

create table if not exists nfq_audit.case_watch_state(
  case_id bigint primary key references public.genotype_assessments(id) on delete cascade,
  cells jsonb not null,
  rule text,
  checked_at timestamptz not null default now()
);
create table if not exists nfq_audit.case_watch_run(
  id bigserial primary key,
  ran_at timestamptz not null default now(),
  reason text not null check (reason in ('nightly','request')),
  requested_by uuid,
  cases integer not null default 0,
  notices integer not null default 0,
  errors integer not null default 0
);
create table if not exists nfq_audit.case_notice(
  id bigserial primary key,
  case_id bigint not null references public.genotype_assessments(id) on delete cascade,
  clinician_id uuid not null,
  run_id bigint references nfq_audit.case_watch_run(id),
  detected_at timestamptz not null default now(),
  since text not null check (since in ('saved','last_check')),
  rule_from text,
  rule_to text,
  changes jsonb not null check (jsonb_typeof(changes)='array' and jsonb_array_length(changes)>0),
  seen_at timestamptz
);
create index if not exists case_notice_owner_idx on nfq_audit.case_notice(clinician_id, detected_at desc);
alter table nfq_audit.case_watch_state enable row level security;
alter table nfq_audit.case_watch_run enable row level security;
alter table nfq_audit.case_notice enable row level security;

-- Status per medicine and jurisdiction (EU, US and, when present, Switzerland).
create or replace function nfq_audit.answer_cells(p_answer jsonb)
returns jsonb language sql immutable set search_path to '' as $$
  select coalesce(jsonb_object_agg(r->>'id', jsonb_strip_nulls(jsonb_build_object('eu', r->'eu'->>'status', 'us', r->'us'->>'status', 'ch', r->'ch'->>'status'))), '{}'::jsonb)
    from jsonb_array_elements(coalesce(p_answer->'regimens', '[]'::jsonb)) r
$$;

-- Cells whose status changed. A jurisdiction that was not in the earlier answer is not a change.
create or replace function nfq_audit.cells_diff(p_from jsonb, p_to jsonb, p_answer jsonb)
returns jsonb language sql stable set search_path to '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('regimen', g.key, 'role', c.key, 'from', c.value #>> '{}', 'to', p_to->g.key->>c.key,
           'product', r->c.key->>'product', 'basis', r->c.key->>'basis', 'source', r->c.key->>'source') order by g.key, c.key), '[]'::jsonb)
    from jsonb_each(p_from) g
    cross join lateral jsonb_each(g.value) c
    left join lateral (select x from jsonb_array_elements(coalesce(p_answer->'regimens','[]'::jsonb)) x where x->>'id' = g.key limit 1) rr(r) on true
   where p_to ? g.key and (p_to->g.key) ? c.key and (p_to->g.key->>c.key) is distinct from (c.value #>> '{}')
$$;

create or replace function nfq_audit.case_watch_run(p_reason text default 'nightly', p_by uuid default null)
returns jsonb language plpgsql volatile security definer set search_path to '' as $$
declare run_id bigint; r record; cur jsonb; cc jsonb; prev jsonb; prev_rule text; since text; d jsonb; st record; n_cases int:=0; n_notices int:=0; n_err int:=0;
begin
  insert into nfq_audit.case_watch_run(reason, requested_by) values (p_reason, p_by) returning id into run_id;
  for r in select g.id, g.clinician_id, g.allele1_id, g.allele2_id, g.answer, g.rule_version
             from public.genotype_assessments g
            where g.archived_at is null and g.allele1_id is not null and g.allele2_id is not null
  loop
    begin
      n_cases := n_cases + 1;
      cur := public.nfq_genotype_answer(r.allele1_id, r.allele2_id);
      cc := nfq_audit.answer_cells(cur);
      select * into st from nfq_audit.case_watch_state where case_id = r.id;
      if st.case_id is not null then prev := st.cells; prev_rule := st.rule; since := 'last_check';
      elsif r.answer is not null then prev := nfq_audit.answer_cells(r.answer); prev_rule := coalesce(r.answer->>'rule', r.rule_version); since := 'saved';
      else prev := cc; prev_rule := cur->>'rule'; since := 'saved';
      end if;
      d := nfq_audit.cells_diff(prev, cc, cur);
      if jsonb_array_length(d) > 0 then
        insert into nfq_audit.case_notice(case_id, clinician_id, run_id, since, rule_from, rule_to, changes)
        values (r.id, r.clinician_id, run_id, since, prev_rule, cur->>'rule', d);
        n_notices := n_notices + 1;
      end if;
      insert into nfq_audit.case_watch_state(case_id, cells, rule, checked_at) values (r.id, cc, cur->>'rule', now())
        on conflict (case_id) do update set cells = excluded.cells, rule = excluded.rule, checked_at = excluded.checked_at;
    exception when others then n_err := n_err + 1;
    end;
  end loop;
  update nfq_audit.case_watch_run set cases = n_cases, notices = n_notices, errors = n_err where id = run_id;
  return jsonb_build_object('run', run_id, 'cases', n_cases, 'notices', n_notices, 'errors', n_err);
end $$;
revoke all on function nfq_audit.case_watch_run(text, uuid), nfq_audit.answer_cells(jsonb), nfq_audit.cells_diff(jsonb, jsonb, jsonb) from public, anon, authenticated;

-- Members: their own notices.
create or replace function public.nfq_case_notices(p_include_seen boolean default false, p_limit integer default 50)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
begin
  if auth.uid() is null or public.nfq_member_role(auth.uid()) is null then
    raise exception 'A research account is required' using errcode = '42501';
  end if;
  return coalesce((select jsonb_agg(x order by (x->>'detectedAt') desc) from (
    select jsonb_build_object('id', n.id, 'caseId', n.case_id, 'caseCode', g.case_code, 'alleles', jsonb_build_array(g.allele1_legacy, g.allele2_legacy),
             'detectedAt', n.detected_at, 'since', n.since, 'ruleFrom', n.rule_from, 'ruleTo', n.rule_to, 'changes', n.changes, 'seen', n.seen_at is not null) x
      from nfq_audit.case_notice n join public.genotype_assessments g on g.id = n.case_id
     where n.clinician_id = auth.uid() and g.archived_at is null and (p_include_seen or n.seen_at is null)
     order by n.detected_at desc limit greatest(1, least(coalesce(p_limit, 50), 200))) q), '[]'::jsonb);
end $$;

create or replace function public.nfq_case_notice_seen(p_ids bigint[])
returns integer language plpgsql volatile security definer set search_path to '' as $$
declare n int;
begin
  if auth.uid() is null or public.nfq_member_role(auth.uid()) is null then
    raise exception 'A research account is required' using errcode = '42501';
  end if;
  update nfq_audit.case_notice set seen_at = now() where id = any(coalesce(p_ids, '{}')) and clinician_id = auth.uid() and seen_at is null;
  get diagnostics n = row_count;
  return n;
end $$;

-- Administrators: run it now (for instance right after a rule release).
create or replace function public.nfq_case_watch_now()
returns jsonb language plpgsql volatile security definer set search_path to '' as $$
begin
  if auth.uid() is null or public.nfq_member_role(auth.uid()) is distinct from 'administrator' then
    raise exception 'Case watch can be run by administrators' using errcode = '42501';
  end if;
  return nfq_audit.case_watch_run('request', auth.uid());
end $$;

revoke all on function public.nfq_case_notices(boolean, integer), public.nfq_case_notice_seen(bigint[]), public.nfq_case_watch_now() from public, anon;
grant execute on function public.nfq_case_notices(boolean, integer), public.nfq_case_notice_seen(bigint[]), public.nfq_case_watch_now() to authenticated;

-- Nightly, after the reference check (02:23), quality (03:13) and Helios (03:31).
select cron.schedule('nfq-case-watch-nightly', '37 3 * * *', $$select nfq_audit.case_watch_run('nightly')$$);

-- Administrator activity: runs and every notice, with its owner.
do $patch$
declare d text := pg_get_functiondef('public.nfq_admin_activity(integer)'::regprocedure); n text;
begin
  if d like '%case_watch_run%' then return; end if;
  n := replace(d, '    ) q(e) where e->>''at'' is not null)', '      union all
      select jsonb_build_object(''at'', w.ran_at, ''kind'', ''case'', ''title'', ''Case watch ('' || w.reason || ''): '' || w.cases || '' saved cases checked, '' || w.notices || '' notices'',
             ''detail'', case when w.errors > 0 then w.errors || '' cases could not be checked'' end,
             ''by'', case when w.requested_by is null then null else public.nfq_member_display(w.requested_by) end)
        from nfq_audit.case_watch_run w where w.ran_at >= since
      union all
      select jsonb_build_object(''at'', cn.detected_at, ''kind'', ''case'',
             ''title'', ''Case notice: '' || coalesce(g.case_code, ''case '' || g.id) || '' ('' || g.allele1_legacy || '' / '' || g.allele2_legacy || '') for '' || public.nfq_member_display(cn.clinician_id),
             ''detail'', (select string_agg((c->>''regimen'') || '' '' || upper(c->>''role'') || '': '' || (c->>''from'') || '' → '' || (c->>''to''), ''; '') from jsonb_array_elements(cn.changes) c),
             ''by'', null)
        from nfq_audit.case_notice cn join public.genotype_assessments g on g.id = cn.case_id where cn.detected_at >= since
    ) q(e) where e->>''at'' is not null)');
  if n = d then raise exception 'nfq_admin_activity patch did not apply'; end if;
  execute n;
end $patch$;
