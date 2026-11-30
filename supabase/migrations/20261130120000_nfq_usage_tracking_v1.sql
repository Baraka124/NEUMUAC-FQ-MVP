-- Usage tracking v1: first-party, in this database only, OFF by default.
-- While disabled nothing is written: nfq_usage_record() returns without inserting,
-- and the app's tracker stays inert after one config check. Only an administrator
-- can switch it on (audited), and only administrators can read the results.

create table if not exists nfq_audit.platform_settings(
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
create table if not exists nfq_audit.platform_setting_events(
  id bigint generated always as identity primary key,
  key text not null,
  old_value jsonb,
  new_value jsonb not null,
  changed_at timestamptz not null default now(),
  changed_by uuid not null,
  note text
);
insert into nfq_audit.platform_settings(key,value)
values('usage_tracking','{"enabled":false,"retentionDays":395}'::jsonb)
on conflict (key) do nothing;

-- Event names are a closed list: adding one is a deliberate migration.
create table if not exists nfq_audit.usage_events(
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  user_id uuid,
  role text,
  session_key uuid not null,
  event text not null check (event in (
    'session_start','sign_in','page_view','variant_open','search','search_no_result',
    'verify_open','export_preview','export_pdf','export_data','report_open','report_pdf',
    'batch_run','genotype_compare','review_decision','access_request','error_shown')),
  route text check (route is null or (length(route)<=80 and route ~ '^/[A-Za-z0-9/_:-]*$')),
  variant_id bigint,
  props jsonb not null default '{}'::jsonb check (pg_column_size(props)<=1024)
);
create index if not exists usage_events_at_idx on nfq_audit.usage_events(at);
create index if not exists usage_events_event_at_idx on nfq_audit.usage_events(event,at);
create index if not exists usage_events_session_idx on nfq_audit.usage_events(session_key,at);

create table if not exists nfq_audit.usage_daily(
  day date not null,
  event text not null,
  role text not null,           -- 'anonymous' when signed out
  events int not null,
  users int not null,
  sessions int not null,
  primary key(day,event,role)
);

alter table nfq_audit.platform_settings enable row level security;
alter table nfq_audit.platform_setting_events enable row level security;
alter table nfq_audit.usage_events enable row level security;
alter table nfq_audit.usage_daily enable row level security;

create or replace function public.nfq_is_admin() returns boolean
language sql stable security definer set search_path='' as $$
  select auth.uid() is not null and public.nfq_member_role(auth.uid())='administrator'
$$;

-- Public: is tracking on? (The app does nothing more when it is off.)
create or replace function public.nfq_usage_config() returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object('enabled',coalesce((value->>'enabled')::boolean,false))
  from nfq_audit.platform_settings where key='usage_tracking'
$$;

-- Batched recording. user_id and role come from the session, never from the client.
create or replace function public.nfq_usage_record(p_session uuid,p_events jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  v_on boolean;v_uid uuid:=auth.uid();v_role text;v_recent int;v_n int:=0;e jsonb;
begin
  select coalesce((value->>'enabled')::boolean,false) into v_on from nfq_audit.platform_settings where key='usage_tracking';
  if not coalesce(v_on,false) then return jsonb_build_object('enabled',false,'accepted',0); end if;
  if p_session is null or jsonb_typeof(p_events)<>'array' or jsonb_array_length(p_events)>50 then
    raise exception 'Invalid usage batch' using errcode='22023'; end if;
  -- Per-session ceiling: 600 events per hour.
  select count(*) into v_recent from nfq_audit.usage_events where session_key=p_session and at>now()-interval '1 hour';
  if v_recent>=600 then return jsonb_build_object('enabled',true,'accepted',0,'throttled',true); end if;
  if v_uid is not null then v_role:=coalesce(public.nfq_member_role(v_uid),'member'); end if;
  for e in select * from jsonb_array_elements(p_events) loop
    begin
      insert into nfq_audit.usage_events(user_id,role,session_key,event,route,variant_id,props)
      values(v_uid,v_role,p_session,e->>'event',nullif(e->>'route',''),
        case when (e->>'variantId') ~ '^[1-9][0-9]{0,17}$' then (e->>'variantId')::bigint end,
        case when jsonb_typeof(e->'props')='object' then e->'props' else '{}'::jsonb end);
      v_n:=v_n+1;
    exception when check_violation or invalid_text_representation then null; -- drop malformed events
    end;
  end loop;
  return jsonb_build_object('enabled',true,'accepted',v_n);
end $$;

-- Administrator switch (audited). Turning it off stops recording at once;
-- collected data stays until retention removes it.
create or replace function public.nfq_usage_set(p_enabled boolean,p_retention_days int default null,p_note text default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v_old jsonb;v_new jsonb;
begin
  if not public.nfq_is_admin() then raise exception 'Administrator required' using errcode='42501'; end if;
  if p_retention_days is not null and (p_retention_days<30 or p_retention_days>800) then
    raise exception 'Retention must be 30-800 days' using errcode='22023'; end if;
  select value into v_old from nfq_audit.platform_settings where key='usage_tracking' for update;
  v_new:=v_old||jsonb_build_object('enabled',p_enabled,'retentionDays',coalesce(p_retention_days,(v_old->>'retentionDays')::int,395))
        ||case when p_enabled and not coalesce((v_old->>'enabled')::boolean,false)
               then jsonb_build_object('activatedAt',now(),'activatedBy',auth.uid()) else '{}'::jsonb end;
  update nfq_audit.platform_settings set value=v_new,updated_at=now(),updated_by=auth.uid() where key='usage_tracking';
  insert into nfq_audit.platform_setting_events(key,old_value,new_value,changed_by,note)
  values('usage_tracking',v_old,v_new,auth.uid(),left(p_note,300));
  return v_new;
end $$;

create or replace function public.nfq_usage_settings() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if not public.nfq_is_admin() then raise exception 'Administrator required' using errcode='42501'; end if;
  return (select s.value||jsonb_build_object('updatedAt',s.updated_at,
    'events',(select count(*) from nfq_audit.usage_events),
    'firstEvent',(select min(at) from nfq_audit.usage_events),
    'history',coalesce((select jsonb_agg(jsonb_build_object('at',changed_at,'enabled',new_value->'enabled','by',changed_by) order by changed_at desc)
       from (select * from nfq_audit.platform_setting_events where key='usage_tracking' order by changed_at desc limit 10) h),'[]'::jsonb))
   from nfq_audit.platform_settings s where s.key='usage_tracking');
end $$;


revoke all on function public.nfq_usage_record(uuid,jsonb),public.nfq_usage_config(),public.nfq_usage_set(boolean,int,text),
  public.nfq_usage_settings(),public.nfq_is_admin() from public;
grant execute on function public.nfq_usage_config() to anon,authenticated;
grant execute on function public.nfq_usage_record(uuid,jsonb) to anon,authenticated;
grant execute on function public.nfq_usage_set(boolean,int,text),public.nfq_usage_settings(),public.nfq_is_admin() to authenticated;
