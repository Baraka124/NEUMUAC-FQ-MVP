-- CIPM is read one session per call (the edge runtime's CPU limit). The registry records each
-- session read, alert or not, so the next call reads the one after it; the reviewed session
-- (revision) only changes when a reviewer accepts an alert, and the read marker never goes back.
create or replace function public.nfq_source_watch_record(p jsonb) returns jsonb language plpgsql security definer set search_path to '' as $$
declare it jsonb; s nfq_reference.source_registry; ok int := 0; al int := 0; seen text; c jsonb := p->'cipm'; n int;
begin
  for it in select * from jsonb_array_elements(coalesce(p->'products', '[]'::jsonb)) loop
    select * into s from nfq_reference.source_registry where key = it->>'key' and watch in ('ema','fda');
    if not found or coalesce(it->>'value', '') = '' then continue; end if;
    -- EMA: the registry holds the reviewed procedure number. FDA: the first value seen is the baseline.
    seen := case when s.watch = 'ema' then s.revision else s.watch_seen->>'value' end;
    -- FDA, first sight: the label date must agree with the reviewed revision (MM/YYYY) or year.
    if seen is null and s.watch = 'fda' and (it->>'issuedOn') ~ '^\d{4}-\d{2}-\d{2}$' and (
         (s.revision ~ '^\d{2}/\d{4}$' and to_char((it->>'issuedOn')::date, 'MM/YYYY') <> s.revision)
      or (s.revision is null or s.revision !~ '^\d{2}/\d{4}$') and extract(year from (it->>'issuedOn')::date) > s.issued_year) then
      seen := coalesce(s.revision, s.issued_text);
    end if;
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
        values (s.key, 'new_session', coalesce(c->>'title', 'CIPM session ' || (c->>'session') || ' published'), n::text, c->>'session', c->>'url',
                'The agreements were read automatically and name none of the CFTR modulators.', 'logged', now(), 'No CF medicine named')
        on conflict do nothing;
        update nfq_reference.source_registry set checked_on = current_date, watch_seen = jsonb_build_object('session', (c->>'session')::int) where key = s.key;
        ok := ok + 1;
      else
        insert into nfq_audit.source_alert (source_key, kind, title, was, now_value, url, detail)
        values (s.key, case when c->'named' is null or jsonb_typeof(c->'named') <> 'array' then 'unreadable' else 'new_session' end,
                coalesce(c->>'title', 'CIPM session ' || (c->>'session') || ' published'), n::text, c->>'session', c->>'url',
                case when jsonb_typeof(c->'named') = 'array' then 'The agreements name: ' || (select string_agg(x, ', ') from jsonb_array_elements_text(c->'named') x) || '. Check the financing conditions and ages.'
                     else 'The agreements could not be read automatically. Open the document and check whether it concerns a CF medicine.' end)
        on conflict do nothing;
        if found then al := al + 1; end if;
        -- Read, though not yet reviewed: the next call reads the session after it.
        update nfq_reference.source_registry set watch_seen = jsonb_build_object('session', (c->>'session')::int) where key = s.key;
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

create or replace function public.nfq_source_alert_close(p_id bigint, p_note text, p_accept boolean default false) returns jsonb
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
      watch_seen = case when r.watch = 'cipm' then jsonb_build_object('session', greatest(a.now_value::int, coalesce((r.watch_seen->>'session')::int, 0))) else jsonb_build_object('value', a.now_value) end,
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

-- Read new sessions every 10 minutes from 06:00 to 06:50 UTC; the feeds once at 05:47 UTC, after
-- EMA's morning update. Same authorisation as the monthly source refresh: the public key and a
-- single-use token issued in the same statement.
select cron.schedule('nfq-source-watch-nightly', '47 5 * * *',
  replace(replace(replace((select command from cron.job where jobname = 'nfq-source-refresh-monthly'),
    'nfq-source-refresh''', 'nfq-source-watch'''), '''source_refresh''', '''source_watch'''), '300000', '120000'));
select cron.schedule('nfq-source-watch-cipm', '*/10 6 * * *',
  replace(replace(replace(replace((select command from cron.job where jobname = 'nfq-source-refresh-monthly'),
    'nfq-source-refresh''', 'nfq-source-watch'''), '''source_refresh''', '''source_watch'''), '300000', '120000'),
    '''{}''::jsonb', '''{"mode":"cipm"}''::jsonb'));
do $$ begin
  if (select count(*) from cron.job where jobname like 'nfq-source-watch%' and command like '%functions/v1/nfq-source-watch''%' and command like '%''source_watch''%') <> 2 then
    raise exception 'The source watch schedules were not written as intended';
  end if;
  if (select command from cron.job where jobname = 'nfq-source-watch-cipm') not like '%"mode":"cipm"%' then raise exception 'CIPM mode missing'; end if;
end $$;
