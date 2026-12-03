-- HELIOS automation: every open finding is checked against the official sources ahead of time,
-- so reviewers see "Supported / Contradicted / Sources disagree / Not decided" in the queue before
-- opening anything. Nothing is decided automatically: the verdict is advice; a person still decides.

-- 1. The verification rules move into nfq_audit (no auth inside) so a nightly job can run them.
do $$
declare src text;
begin
  src := pg_get_functiondef('public.nfq_helios_verify(bigint)'::regprocedure);
  src := replace(src, 'FUNCTION public.nfq_helios_verify(p_item_id bigint)', 'FUNCTION nfq_audit.helios_verify_core(p_item_id bigint)');
  src := replace(src, '  if actor is null or public.nfq_member_role(actor) is null then
    raise exception ''FQ research membership required'' using errcode = ''42501''; end if;
', '');
  if position('nfq_audit.helios_verify_core' in src) = 0 or position('membership required' in src) > 0 then
    raise exception 'core extraction did not apply'; end if;
  execute src;
end $$;
revoke all on function nfq_audit.helios_verify_core(bigint) from public, anon, authenticated;

create or replace function public.nfq_helios_verify(p_item_id bigint) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
begin
  if (select auth.uid()) is null or public.nfq_member_role((select auth.uid())) is null then
    raise exception 'FQ research membership required' using errcode = '42501'; end if;
  return nfq_audit.helios_verify_core(p_item_id);
end $$;
revoke all on function public.nfq_helios_verify(bigint) from public, anon;
grant execute on function public.nfq_helios_verify(bigint) to authenticated;

-- 2. Stored verdicts for open findings.
create table if not exists nfq_audit.helios_verification(
  item_id bigint primary key references public.helios_pending_review(id) on delete cascade,
  verdict text not null check (verdict in ('supported','contradicted','conflict','undecided')),
  reason text not null,
  checks jsonb not null,
  computed_at timestamptz not null default now());
alter table nfq_audit.helios_verification enable row level security;
revoke all on nfq_audit.helios_verification from public, anon, authenticated;

create or replace function nfq_audit.helios_precheck() returns integer
language plpgsql security definer set search_path to '' as $$
declare r record; v jsonb; n int := 0;
begin
  delete from nfq_audit.helios_verification hv
   using public.helios_pending_review h where h.id = hv.item_id and h.status not in ('pending','deferred');
  for r in select id from public.helios_pending_review where status in ('pending','deferred') loop
    v := nfq_audit.helios_verify_core(r.id);
    insert into nfq_audit.helios_verification(item_id, verdict, reason, checks, computed_at)
    values (r.id, v->>'verdict', v->>'reason', coalesce(v->'checks', '[]'::jsonb), now())
    on conflict (item_id) do update set verdict = excluded.verdict, reason = excluded.reason, checks = excluded.checks, computed_at = excluded.computed_at;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function nfq_audit.helios_precheck() from public, anon, authenticated;

-- 3. Members read the verdicts for the findings on their screen, plus the totals per verdict.
create or replace function public.nfq_helios_verdicts(p_ids bigint[]) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
begin
  if (select auth.uid()) is null or public.nfq_member_role((select auth.uid())) is null then
    raise exception 'FQ research membership required' using errcode = '42501'; end if;
  if p_ids is null or cardinality(p_ids) > 50 then raise exception 'Up to 50 findings' using errcode = '22023'; end if;
  return jsonb_build_object(
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', item_id, 'verdict', verdict, 'reason', reason, 'computedAt', computed_at))
                        from nfq_audit.helios_verification where item_id = any(p_ids)), '[]'::jsonb),
    'totals', coalesce((select jsonb_object_agg(verdict, n) from (select verdict, count(*) n from nfq_audit.helios_verification group by 1) t), '{}'::jsonb));
end $$;
revoke all on function public.nfq_helios_verdicts(bigint[]) from public, anon;
grant execute on function public.nfq_helios_verdicts(bigint[]) to authenticated;

-- 4. Run now and every night (after the quality job), so new reference data reaches the queue.
select nfq_audit.helios_precheck();
select cron.schedule('nfq-helios-precheck-nightly', '31 3 * * *', 'select nfq_audit.helios_precheck()');
