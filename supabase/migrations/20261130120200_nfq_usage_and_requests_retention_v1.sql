-- Retention, applied separately: nightly usage roll-up plus removal of raw events past the
-- configured retention, and removal of declined/withdrawn access requests after 180 days.

-- Nightly: roll up yesterday (idempotent) and delete raw events past retention.
create or replace function nfq_audit.usage_nightly() returns void
language plpgsql security definer set search_path='' as $$
declare v_days int;
begin
  insert into nfq_audit.usage_daily(day,event,role,events,users,sessions)
  select (at at time zone 'Europe/Madrid')::date,event,coalesce(role,'anonymous'),count(*),count(distinct user_id),count(distinct session_key)
  from nfq_audit.usage_events
  where at>=now()-interval '3 days'
  group by 1,2,3
  on conflict (day,event,role) do update set events=excluded.events,users=excluded.users,sessions=excluded.sessions;
  select coalesce((value->>'retentionDays')::int,395) into v_days from nfq_audit.platform_settings where key='usage_tracking';
  delete from nfq_audit.usage_events where at<now()-make_interval(days=>v_days);
end $$;

-- Personal data minimisation: declined/withdrawn requests are removed after 180 days.
create or replace function nfq_audit.access_requests_purge() returns void
language sql security definer set search_path='' as $$
  delete from nfq_audit.access_requests where status in ('declined','withdrawn') and decided_at<now()-interval '180 days';
$$;

revoke all on function nfq_audit.usage_nightly(),nfq_audit.access_requests_purge() from public;

select cron.schedule('nfq-usage-nightly','41 2 * * *','select nfq_audit.usage_nightly()')
where not exists (select 1 from cron.job where jobname='nfq-usage-nightly');
select cron.schedule('nfq-access-requests-purge','53 2 * * 0','select nfq_audit.access_requests_purge()')
where not exists (select 1 from cron.job where jobname='nfq-access-requests-purge');
