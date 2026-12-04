-- Source watch, first findings: an FDA label is compared with the reviewed revision the first
-- time it is seen (not taken as the baseline when its date is newer), and several new CIPM
-- sessions are reported in one alert with their range.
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
