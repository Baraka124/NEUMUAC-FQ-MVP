-- Sidebar status line: what the platform checked, read from the records it already keeps.
-- Also closes out superseded rules in the register so "current rule" has one answer per family.

-- genotype-answer-v1..v4 and null-prediction-v2 were replaced but never marked retired.
-- Retire each at the release time of the next rule in its family (history kept; nothing deleted).
update nfq_audit.rule_release r
   set retired_at=(select min(n.released_at) from nfq_audit.rule_release n where n.family=r.family and n.released_at>r.released_at)
 where r.retired_at is null
   and exists (select 1 from nfq_audit.rule_release n where n.family=r.family and n.released_at>r.released_at);

create or replace function public.nfq_platform_status()
returns jsonb language sql stable security definer set search_path to '' as $$
  select jsonb_build_object(
    'sourcesCheckedAt',(select max(w.ran_at) from nfq_audit.source_watch_run w where coalesce(jsonb_array_length(w.errors),0)=0),
    'jurisdictions',(select coalesce(jsonb_agg(j order by o),'[]'::jsonb) from (
        select distinct upper(s.role) j, array_position(array['eu','us','ch'],s.role) o
        from nfq_reference.source_registry s where s.role in ('eu','us','ch')) x),
    'rule',(select r.rule_id from nfq_audit.rule_release r where r.family='genotypeAnswer' and r.retired_at is null order by r.released_at desc limit 1),
    'recheck',(select jsonb_build_object('finishedAt',rr.finished_at,'checked',rr.checked,'total',rr.total,'rule',rr.rules->>'genotypeAnswer')
        from nfq_audit.reference_run rr where rr.finished_at is not null order by rr.finished_at desc limit 1)
  )
$$;
comment on function public.nfq_platform_status() is
  'Public, read-only: last clean source check, jurisdictions with regulatory sources, current genotype rule, last full re-check. No personal data.';
revoke all on function public.nfq_platform_status() from public;
grant execute on function public.nfq_platform_status() to anon, authenticated;
