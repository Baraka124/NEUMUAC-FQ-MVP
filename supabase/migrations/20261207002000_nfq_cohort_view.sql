-- Clinic view: a unit's list of genotype pairs (no identifiers), answered with the current rules for
-- each medicine in the EU, the US and Switzerland. Names are resolved with the same search as the rest
-- of the platform. Nothing about the list is stored; each completed analysis is logged (who, how many
-- rows) in the administrator activity record.
-- Answers are cached per pair and current rule; a cached answer is used only if it is newer than the
-- last reference check, the last rule release and the last database change, so a list can never show
-- an answer older than today's rules and data. Each call works for a bounded time and reports what is
-- still pending; the page calls again until the list is complete.

create table if not exists nfq_audit.answer_cache(
  lo bigint not null,
  hi bigint not null,
  rule text not null,
  cells jsonb not null,
  computed_at timestamptz not null default now(),
  primary key (lo, hi, rule)
);
alter table nfq_audit.answer_cache enable row level security;

create table if not exists nfq_audit.cohort_run(
  id bigserial primary key,
  ran_at timestamptz not null default now(),
  requested_by uuid not null,
  rows_total integer not null,
  rows_answered integer not null,
  rows_unresolved integer not null
);
alter table nfq_audit.cohort_run enable row level security;

create or replace function public.nfq_cohort_answer(p_rows jsonb, p_budget_ms integer default 5000)
returns jsonb language plpgsql volatile security definer set search_path to '' as $$
declare
  t0 timestamptz := clock_timestamp();
  budget interval := make_interval(secs => greatest(500, least(coalesce(p_budget_ms, 5000), 7000)) / 1000.0);
  v_rule text; fresh timestamptz; names text[]; res jsonb := '{}'::jsonb; chunk text[]; i int; r jsonb; e jsonb;
  out jsonb := '[]'::jsonb; v_row jsonb; ta text; tb text; ra jsonb; rb jsonb; ia bigint; ib bigint; v_lo bigint; v_hi bigint;
  v_cells jsonb; pending int := 0; answered int := 0; unresolved int := 0; ref text; k int := 0;
begin
  if auth.uid() is null or public.nfq_member_role(auth.uid()) is null then
    raise exception 'A research account is required' using errcode = '42501';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 or jsonb_array_length(p_rows) > 500 then
    raise exception 'Send between 1 and 500 pairs' using errcode = '22023';
  end if;
  select r2.rule_id into v_rule from nfq_audit.rule_release r2 where r2.family = 'genotypeAnswer' and r2.retired_at is null order by r2.released_at desc limit 1;
  select greatest(
      coalesce((select max(started_at) from nfq_audit.reference_run where finished_at is not null), '-infinity'),
      coalesce((select max(released_at) from nfq_audit.rule_release), '-infinity'),
      coalesce((select max(to_timestamp(version || '+00', 'YYYYMMDDHH24MISSTZH')) from supabase_migrations.schema_migrations where version ~ '^\d{14}$'), '-infinity'))
    into fresh;

  -- Resolve every distinct name once (the resolver takes 100 terms per call).
  select array_agg(distinct left(btrim(x), 120)) into names
    from jsonb_array_elements(p_rows) q(v), lateral (values (q.v->>'a'), (q.v->>'b')) n(x)
   where nullif(btrim(x), '') is not null;
  i := 1;
  while names is not null and i <= array_length(names, 1) loop
    chunk := names[i:i+99];
    for e in select * from jsonb_array_elements(public.nfq_variant_resolve(chunk)) loop
      res := res || jsonb_build_object(e->>'term', jsonb_build_object('status', e->>'status',
        'id', case when e->>'status' = 'catalogue' and jsonb_array_length(e->'matches') = 1 then e->'matches'->0->'variantId' end,
        'name', case when e->>'status' = 'catalogue' and jsonb_array_length(e->'matches') = 1 then e->'matches'->0->>'legacyName' end,
        'reading', case when e->>'status' = 'catalogue' and jsonb_array_length(e->'matches') = 1 then e->'matches'->0->>'reading' end));
    end loop;
    i := i + 100;
  end loop;

  for v_row in select * from jsonb_array_elements(p_rows) loop
    k := k + 1;
    ta := left(btrim(coalesce(v_row->>'a', '')), 120); tb := left(btrim(coalesce(v_row->>'b', '')), 120);
    ref := case when (v_row->>'ref') ~ '^[A-Za-z0-9_-]{1,24}$' then v_row->>'ref' end;
    ra := coalesce(res->ta, jsonb_build_object('status', 'not_found')); rb := coalesce(res->tb, jsonb_build_object('status', 'not_found'));
    ia := (ra->>'id')::bigint; ib := (rb->>'id')::bigint; v_cells := null;
    if ia is null or ib is null then
      unresolved := unresolved + 1;
    else
      v_lo := least(ia, ib); v_hi := greatest(ia, ib);
      select c.cells into v_cells from nfq_audit.answer_cache c where c.lo = v_lo and c.hi = v_hi and c.rule = v_rule and c.computed_at >= fresh;
      if v_cells is null and clock_timestamp() - t0 < budget then
        v_cells := nfq_audit.reference_compact(v_lo, v_hi);
        insert into nfq_audit.answer_cache(lo, hi, rule, cells, computed_at) values (v_lo, v_hi, v_rule, v_cells, now())
          on conflict (lo, hi, rule) do update set cells = excluded.cells, computed_at = excluded.computed_at;
      end if;
      if v_cells is null then pending := pending + 1; else answered := answered + 1; end if;
    end if;
    out := out || jsonb_build_array(jsonb_build_object('row', k, 'ref', ref,
      'a', jsonb_build_object('term', ta) || ra, 'b', jsonb_build_object('term', tb) || rb, 'cells', v_cells));
  end loop;

  if pending = 0 then
    insert into nfq_audit.cohort_run(requested_by, rows_total, rows_answered, rows_unresolved)
    values (auth.uid(), jsonb_array_length(p_rows), answered, unresolved);
  end if;
  return jsonb_build_object('rule', v_rule, 'rows', out, 'pending', pending, 'answered', answered, 'unresolved', unresolved, 'done', pending = 0);
end $$;
revoke all on function public.nfq_cohort_answer(jsonb, integer) from public, anon;
grant execute on function public.nfq_cohort_answer(jsonb, integer) to authenticated;

-- Administrator activity: each completed clinic analysis (counts only, never the list).
do $patch$
declare d text := pg_get_functiondef('public.nfq_admin_activity(integer)'::regprocedure); n text;
begin
  if d like '%cohort_run%' then return; end if;
  n := replace(d, '    ) q(e) where e->>''at'' is not null)', '      union all
      select jsonb_build_object(''at'', cr.ran_at, ''kind'', ''cohort'', ''title'', ''Clinic view: '' || cr.rows_total || '' pairs analysed'',
             ''detail'', cr.rows_answered || '' answered, '' || cr.rows_unresolved || '' with a name not found or ambiguous'',
             ''by'', public.nfq_member_display(cr.requested_by))
        from nfq_audit.cohort_run cr where cr.ran_at >= since
    ) q(e) where e->>''at'' is not null)');
  if n = d then raise exception 'nfq_admin_activity patch did not apply'; end if;
  execute n;
end $patch$;
