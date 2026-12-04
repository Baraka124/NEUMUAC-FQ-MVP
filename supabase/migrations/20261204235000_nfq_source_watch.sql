-- Source watch. Every night the nfq-source-watch edge function reads the official feeds: the EMA
-- medicines file (latest procedure affecting the product information), the EMA list of safety
-- letters to healthcare professionals (DHPC), openFDA labels and the Ministry's CIPM agreements.
-- public.nfq_source_watch_record() compares them with the source registry:
--  * unchanged: the source's checked date becomes today, so "checked" on each answer is real;
--  * changed: an alert is opened; the registry keeps the reviewed revision until a reviewer
--    closes the alert (and updates the rule data or records why nothing changes);
--  * new CIPM session or a DHPC for a CFTR modulator: an alert, unless the session's text was read
--    and names none of the CF medicines, in which case it is logged as checked.

alter table nfq_audit.source_refresh_tokens drop constraint source_refresh_tokens_purpose_check;
alter table nfq_audit.source_refresh_tokens add constraint source_refresh_tokens_purpose_check
  check (purpose in ('source_refresh','cftr2_sync','source_watch'));

alter table nfq_reference.source_registry
  add column watch text check (watch in ('ema','fda','cipm')),
  add column watch_id text,
  add column watch_seen jsonb;
update nfq_reference.source_registry set watch = 'ema', watch_id = initcap(substr(key, 5)) where key like 'ema\_%';
update nfq_reference.source_registry set watch = 'fda', watch_id = upper(substr(key, 5)) where key like 'fda\_%';
update nfq_reference.source_registry set watch = 'cipm', watch_id = '269' where key = 'cipm_269';

create table nfq_audit.source_alert (
  id          bigint generated always as identity primary key,
  found_at    timestamptz not null default now(),
  source_key  text references nfq_reference.source_registry(key),
  kind        text not null check (kind in ('revised','new_session','safety_letter','unreadable')),
  title       text not null check (length(title) between 5 and 300),
  was         text,
  now_value   text,
  issued_on   date,
  url         text not null check (url like 'https://%'),
  detail      text check (length(detail) <= 2000),
  status      text not null default 'open' check (status in ('open','closed','logged')),
  closed_by   uuid,
  closed_at   timestamptz,
  close_note  text check (close_note is null or length(close_note) <= 1000),
  registry_updated boolean not null default false,
  check ((status = 'open' and closed_at is null) or (status in ('closed','logged') and closed_at is not null))
);
create unique index source_alert_once on nfq_audit.source_alert (coalesce(source_key, ''), kind, coalesce(now_value, url));
alter table nfq_audit.source_alert enable row level security;
revoke all on nfq_audit.source_alert from anon, authenticated;

create table nfq_audit.source_watch_run (
  id         bigint generated always as identity primary key,
  ran_at     timestamptz not null default now(),
  confirmed  int not null,
  alerts     int not null,
  errors     jsonb not null default '[]'::jsonb
);
alter table nfq_audit.source_watch_run enable row level security;
revoke all on nfq_audit.source_watch_run from anon, authenticated;

-- Called by the edge function (service role) with what the feeds say today:
-- {"products":[{"key":"ema_kaftrio","value":"VR/0000333715","issuedOn":"2026-03-18","url":"https://..."}],
--  "cipm":{"session":270,"url":"https://...","named":["Kaftrio"]|null},
--  "letters":[{"title":"...","url":"https://...","issuedOn":"2026-11-02","substances":"ivacaftor"}],
--  "errors":["..."]}
create function public.nfq_source_watch_record(p jsonb) returns jsonb language plpgsql security definer set search_path to '' as $$
declare it jsonb; s nfq_reference.source_registry; ok int := 0; al int := 0; seen text; c jsonb := p->'cipm'; n int;
begin
  for it in select * from jsonb_array_elements(coalesce(p->'products', '[]'::jsonb)) loop
    select * into s from nfq_reference.source_registry where key = it->>'key' and watch in ('ema','fda');
    if not found or coalesce(it->>'value', '') = '' then continue; end if;
    -- EMA: the registry holds the reviewed procedure number. FDA: the first value seen is the baseline.
    seen := case when s.watch = 'ema' then s.revision else s.watch_seen->>'value' end;
    if seen is null then
      update nfq_reference.source_registry set watch_seen = it, checked_on = current_date where key = s.key; ok := ok + 1;
    elsif seen = it->>'value' then
      update nfq_reference.source_registry set watch_seen = it, checked_on = current_date where key = s.key; ok := ok + 1;
    else
      insert into nfq_audit.source_alert (source_key, kind, title, was, now_value, issued_on, url, detail)
      values (s.key, 'revised', s.title || ' has a new revision', seen, it->>'value', nullif(it->>'issuedOn', '')::date,
              coalesce(nullif(it->>'url', ''), s.url),
              case when s.watch = 'ema' then 'EMA lists a new procedure affecting the product information. Read sections 4.1, 4.2, 4.4 and 5.1 and compare them with the rule data before closing.'
                   else 'The FDA label has a new effective date. Read the indication and the responsive-variant tables before closing.' end)
      on conflict do nothing;
      if found then al := al + 1; end if;
    end if;
  end loop;

  if c is not null and (c->>'session') ~ '^\d+$' then
    select * into s from nfq_reference.source_registry where watch = 'cipm';
    n := coalesce((s.watch_seen->>'session')::int, s.watch_id::int);
    if (c->>'session')::int <= n then
      update nfq_reference.source_registry set checked_on = current_date where key = s.key; ok := ok + 1;
    else
      if jsonb_typeof(c->'named') = 'array' and jsonb_array_length(c->'named') = 0 then
        insert into nfq_audit.source_alert (source_key, kind, title, was, now_value, url, detail, status, closed_at, close_note)
        values (s.key, 'new_session', 'CIPM session ' || (c->>'session') || ' published', n::text, c->>'session', c->>'url',
                'The agreements were read automatically and name none of the CFTR modulators.', 'logged', now(), 'No CF medicine named')
        on conflict do nothing;
        update nfq_reference.source_registry set checked_on = current_date, watch_seen = jsonb_build_object('session', (c->>'session')::int) where key = s.key;
        ok := ok + 1;
      else
        insert into nfq_audit.source_alert (source_key, kind, title, was, now_value, url, detail)
        values (s.key, case when c->'named' is null or jsonb_typeof(c->'named') <> 'array' then 'unreadable' else 'new_session' end,
                'CIPM session ' || (c->>'session') || ' published', n::text, c->>'session', c->>'url',
                case when jsonb_typeof(c->'named') = 'array' then 'The agreements name: ' || (select string_agg(x, ', ') from jsonb_array_elements_text(c->'named') x) || '. Check the financing conditions and ages.'
                     else 'The agreements could not be read automatically. Open the document and check whether it concerns a CF medicine.' end)
        on conflict do nothing;
        if found then al := al + 1; end if;
      end if;
    end if;
  end if;

  for it in select * from jsonb_array_elements(coalesce(p->'letters', '[]'::jsonb)) loop
    if coalesce(it->>'url', '') !~ '^https://' then continue; end if;
    insert into nfq_audit.source_alert (kind, title, issued_on, url, detail)
    values ('safety_letter', left('DHPC: ' || coalesce(it->>'title', 'safety letter'), 300), nullif(it->>'issuedOn', '')::date, it->>'url',
            left('EMA safety letter to healthcare professionals concerning ' || coalesce(it->>'substances', 'a CFTR modulator') || '. Check it against the before-starting checks and dosing.', 2000))
    on conflict do nothing;
    if found then al := al + 1; end if;
  end loop;

  insert into nfq_audit.source_watch_run (confirmed, alerts, errors) values (ok, al, coalesce(p->'errors', '[]'::jsonb));
  return jsonb_build_object('confirmed', ok, 'alerts', al);
end $$;
revoke all on function public.nfq_source_watch_record(jsonb) from public, anon, authenticated;
grant execute on function public.nfq_source_watch_record(jsonb) to service_role;

-- For the What's changed page.
create function public.nfq_source_alerts() returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare role text := public.nfq_member_role(auth.uid());
begin
  if auth.uid() is null or role is null or role not in ('reviewer','administrator') then
    raise exception 'Source alerts are for reviewers and administrators' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'open', (select count(*) from nfq_audit.source_alert where status = 'open'),
    'lastRun', (select jsonb_build_object('ranAt', ran_at, 'confirmed', confirmed, 'alerts', alerts, 'errors', errors) from nfq_audit.source_watch_run order by id desc limit 1),
    'alerts', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'foundAt', a.found_at, 'sourceKey', a.source_key, 'sourceTitle', s.title,
        'kind', a.kind, 'title', a.title, 'was', a.was, 'now', a.now_value, 'issuedOn', a.issued_on, 'url', a.url, 'detail', a.detail,
        'status', a.status, 'closedAt', a.closed_at, 'closeNote', a.close_note, 'registryUpdated', a.registry_updated,
        'closedBy', case when a.closed_by is null then null else public.nfq_member_display(a.closed_by) end)
      order by (a.status = 'open') desc, a.found_at desc)
      from (select * from nfq_audit.source_alert order by found_at desc limit 50) a left join nfq_reference.source_registry s on s.key = a.source_key), '[]'::jsonb));
end $$;
revoke all on function public.nfq_source_alerts() from public, anon;
grant execute on function public.nfq_source_alerts() to authenticated;

-- Closing an alert records what the reviewer found. With p_accept, the registry takes the new
-- revision and its date, so the answers show it; do this only once the rule data matches it.
create function public.nfq_source_alert_close(p_id bigint, p_note text, p_accept boolean default false) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare role text := public.nfq_member_role(auth.uid()); a nfq_audit.source_alert; note text := nullif(btrim(coalesce(p_note, '')), '');
        months text[] := array['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
begin
  if auth.uid() is null or role is null or role not in ('reviewer','administrator') then
    raise exception 'Source alerts are closed by reviewers and administrators' using errcode = '42501';
  end if;
  if note is null then raise exception 'Say what the new text changes, or why it changes nothing' using errcode = '22023'; end if;
  if length(note) > 1000 then raise exception 'The note is too long' using errcode = '22023'; end if;
  select * into a from nfq_audit.source_alert where id = p_id for update;
  if not found then raise exception 'No such alert' using errcode = 'P0002'; end if;
  if a.status <> 'open' then raise exception 'This alert is already closed' using errcode = '55000'; end if;
  if p_accept and (a.kind not in ('revised','new_session') or a.source_key is null) then
    raise exception 'Only a revision or a new session updates the source registry' using errcode = '22023';
  end if;
  update nfq_audit.source_alert set status = 'closed', closed_by = auth.uid(), closed_at = now(), close_note = note, registry_updated = coalesce(p_accept, false) where id = p_id;
  if p_accept then
    update nfq_reference.source_registry r set
      revision = case when r.watch = 'cipm' then 'Session ' || a.now_value else a.now_value end,
      watch_id = case when r.watch = 'cipm' then a.now_value else r.watch_id end,
      watch_seen = case when r.watch = 'cipm' then jsonb_build_object('session', a.now_value::int) else jsonb_build_object('value', a.now_value) end,
      url = case when r.watch = 'cipm' then a.url else r.url end,
      issued_on = coalesce(a.issued_on, r.issued_on),
      issued_year = coalesce(extract(year from a.issued_on)::int, r.issued_year),
      issued_text = case when a.issued_on is null then r.issued_text
                         when r.watch = 'cipm' then 'agreed ' || extract(day from a.issued_on) || ' ' || months[extract(month from a.issued_on)::int] || ' ' || extract(year from a.issued_on)
                         else 'revised ' || extract(day from a.issued_on) || ' ' || months[extract(month from a.issued_on)::int] || ' ' || extract(year from a.issued_on) end,
      checked_on = current_date
    where r.key = a.source_key;
  end if;
  return jsonb_build_object('id', p_id, 'status', 'closed', 'registryUpdated', coalesce(p_accept, false));
end $$;
revoke all on function public.nfq_source_alert_close(bigint, text, boolean) from public, anon;
grant execute on function public.nfq_source_alert_close(bigint, text, boolean) to authenticated;
