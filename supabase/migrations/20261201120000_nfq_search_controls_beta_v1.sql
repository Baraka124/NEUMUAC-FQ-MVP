-- Search controls for the beta (owner decisions, 1 Dec 2026)
-- 1. Searches are recorded only through nfq_log_search (the legacy page's direct inserts are closed).
-- 2. Each member has "my searches are tests" (on for administrators). Test searches are stored and
--    visible to administrators but never reach hit counters, the unresolved queue, daily totals or the atlas.
-- 3. Geography: one switch (off by default). The location of a search is the region an administrator
--    sets on the member; never GPS or IP. Anonymous searches carry no location.
-- 4. Administrators monitor, remove and mark searches; counters are recomputed from what remains.
-- 5. Members read their own variant searches (for the profile and its PDF).
-- 6. Recording a search is not an edit: variants.updated_at ignores search counters.

-- 1 ── columns, indexes, direct writes closed ───────────────────────────────────────────────
alter table public.search_logs
  add column if not exists user_id uuid,
  add column if not exists is_test boolean not null default false,
  add column if not exists region_code text;
alter table public.search_logs drop constraint if exists search_logs_region_code_check;
alter table public.search_logs add constraint search_logs_region_code_check
  check (region_code is null or region_code ~ '^(0[1-9]|1[0-9])$');
create index if not exists search_logs_user_time_idx on public.search_logs(user_id, searched_at desc) where user_id is not null;
create index if not exists search_logs_time_idx on public.search_logs(searched_at desc);
drop policy if exists anon_insert_search_logs on public.search_logs;
revoke insert, update, delete on public.search_logs from anon, authenticated;

-- 2/3 ── member flags and the geography switch ──────────────────────────────────────────────
alter table public.nfq_research_memberships
  add column if not exists searches_are_tests boolean not null default false,
  add column if not exists region_code text;
alter table public.nfq_research_memberships drop constraint if exists nfq_research_memberships_region_code_check;
alter table public.nfq_research_memberships add constraint nfq_research_memberships_region_code_check
  check (region_code is null or region_code ~ '^(0[1-9]|1[0-9])$');
update public.nfq_research_memberships set searches_are_tests = true
 where role = 'administrator' and revoked_at is null;
insert into nfq_audit.platform_settings(key, value)
values ('search_activity', jsonb_build_object('geographyEnabled', false))
on conflict (key) do nothing;

create or replace function nfq_audit.geography_enabled() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select (value->>'geographyEnabled')::boolean from nfq_audit.platform_settings where key = 'search_activity'), false)
$$;

-- recording ──────────────────────────────────────────────────────────────────────────────────
create or replace function public.nfq_log_search(p_query text, p_matched_variant_id bigint default null,
  p_matched_field text default null, p_session text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare q text := regexp_replace(btrim(coalesce(p_query,'')),'\s+',' ','g'); mid bigint; uid uuid; tst boolean; reg text;
begin
  if length(q) < 2 or length(q) > 80 or q !~ '[0-9]' or q ~ '[@<{}\\]' then return; end if;
  if p_session is null or p_session !~ '^[A-Za-z0-9-]{8,64}$' then return; end if;
  if (select count(*) from public.search_logs where session_id = p_session and searched_at > now() - interval '1 hour') >= 200 then return; end if;
  if p_matched_variant_id is not null then select id into mid from public.variants where id = p_matched_variant_id; end if;
  if auth.uid() is not null and coalesce(auth.jwt()->>'is_anonymous','false') <> 'true' then
    uid := auth.uid();
    select m.searches_are_tests, m.region_code into tst, reg
      from public.nfq_research_memberships m where m.user_id = uid and m.revoked_at is null;
  end if;
  tst := coalesce(tst, false);
  if tst or not nfq_audit.geography_enabled() then reg := null; end if;
  insert into public.search_logs(query, is_hit, matched_field, matched_variant_id, session_id, searched_at, user_id, is_test, region_code)
  values (q, mid is not null,
          case when mid is not null and p_matched_field in ('legacy_name','protein_name','cdna_name','alt_names') then p_matched_field end,
          mid, p_session, now(), uid, tst, reg);
end $$;
revoke all on function public.nfq_log_search(text,bigint,text,text) from public;
grant execute on function public.nfq_log_search(text,bigint,text,text) to anon, authenticated;

-- side effects skip tests ───────────────────────────────────────────────────────────────────
create or replace function public.fn_on_search_log_insert() returns trigger
language plpgsql set search_path to 'public' as $$
begin
  if NEW.is_test then return NEW; end if;
  if NEW.is_hit = true and NEW.matched_variant_id is not null then
    update public.variants
       set search_hit_count = coalesce(search_hit_count, 0) + 1,
           last_searched_at = NEW.searched_at
     where id = NEW.matched_variant_id;
  end if;
  return NEW;
end $$;

create or replace function public.fn_on_search_miss() returns trigger
language plpgsql set search_path to 'public' as $$
begin
  if NEW.is_test then return NEW; end if;
  if NEW.is_hit = false then
    insert into public.search_miss_queue(query, miss_count, unique_sessions, first_seen_at, last_seen_at, top_hospital)
    values (NEW.query, 1, 1, NEW.searched_at, NEW.searched_at, null)
    on conflict (query) do update set
      miss_count = search_miss_queue.miss_count + 1,
      unique_sessions = (select count(distinct l.session_id) from public.search_logs l
                          where l.query = NEW.query and not l.is_hit and not l.is_test),
      last_seen_at = NEW.searched_at;
  end if;
  return NEW;
end $$;

create or replace function public.fn_maybe_save_platform_snapshot() returns trigger
language plpgsql set search_path to 'public' as $$
declare today date := current_date;
begin
  if NEW.is_test then return NEW; end if;
  insert into public.platform_snapshots(snapshot_date, total_variants, complete_variants, validated_count, total_searches)
  select today, count(*),
         count(*) filter (where cftr_class is not null and eti_prediction is not null and final_determination is not null),
         count(*) filter (where validation_count >= 1),
         (select count(*) from public.search_logs where searched_at::date = today and not is_test)
    from public.variants
  on conflict (snapshot_date) do update
    set total_searches = platform_snapshots.total_searches + 1,
        total_variants = excluded.total_variants;
  return NEW;
exception when others then
  return NEW; -- never block the search insert
end $$;

-- 6 ── searching is not editing ─────────────────────────────────────────────────────────────
create or replace function public.nfq_variants_touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (to_jsonb(NEW) - array['search_hit_count','last_searched_at','clinical_relevance_score','updated_at'])
     is not distinct from
     (to_jsonb(OLD) - array['search_hit_count','last_searched_at','clinical_relevance_score','updated_at']) then
    NEW.updated_at := OLD.updated_at;
  else
    NEW.updated_at := now();
  end if;
  return NEW;
end $$;
drop trigger if exists update_variants_updated_at on public.variants;
create trigger update_variants_updated_at before update on public.variants
  for each row execute function public.nfq_variants_touch_updated_at();

-- recount after administrator changes ───────────────────────────────────────────────────────
create or replace function nfq_audit.search_recount(p_variant_ids bigint[], p_queries text[])
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.variants v
     set search_hit_count = coalesce(s.n, 0), last_searched_at = s.last
    from (select x.id, (select count(*) from public.search_logs l where l.matched_variant_id = x.id and l.is_hit and not l.is_test) n,
                 (select max(l.searched_at) from public.search_logs l where l.matched_variant_id = x.id and l.is_hit and not l.is_test) last
            from unnest(coalesce(p_variant_ids, '{}')) as x(id)) s
   where v.id = s.id;
  update public.search_miss_queue mq
     set miss_count = s.n, unique_sessions = s.sessions, first_seen_at = s.first, last_seen_at = s.last
    from (select l.query, count(*) n, count(distinct l.session_id) sessions, min(l.searched_at) first, max(l.searched_at) last
            from public.search_logs l where l.query = any(coalesce(p_queries,'{}')) and not l.is_hit and not l.is_test group by l.query) s
   where mq.query = s.query;
  -- Pending queue entries with no remaining real searches go away; reviewed ones keep their decision.
  delete from public.search_miss_queue mq
   where mq.query = any(coalesce(p_queries,'{}')) and mq.status = 'pending'
     and not exists (select 1 from public.search_logs l where l.query = mq.query and not l.is_hit and not l.is_test);
  update public.platform_snapshots ps
     set total_searches = (select count(*) from public.search_logs l where l.searched_at::date = ps.snapshot_date and not l.is_test)
   where ps.snapshot_date >= (select coalesce(min(searched_at)::date, current_date) from public.search_logs) - 400;
end $$;
revoke all on function nfq_audit.search_recount(bigint[], text[]) from public, anon, authenticated;

-- 4 ── administrator controls ───────────────────────────────────────────────────────────────
create or replace function nfq_audit.require_admin() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.nfq_is_admin() then raise exception 'Administrator access is required' using errcode = '42501'; end if;
end $$;

create or replace function public.nfq_search_activity_settings() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform nfq_audit.require_admin();
  return jsonb_build_object('geographyEnabled', nfq_audit.geography_enabled(),
    'members', coalesce((select jsonb_agg(jsonb_build_object('userId', m.user_id, 'role', m.role,
        'name', coalesce(p.display_name, 'Member'), 'searchesAreTests', m.searches_are_tests, 'regionCode', m.region_code)
        order by m.role, p.display_name)
      from public.nfq_research_memberships m left join public.nfq_professional_profiles p on p.user_id = m.user_id
     where m.revoked_at is null), '[]'::jsonb));
end $$;

create or replace function public.nfq_search_activity_set_geography(p_enabled boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform nfq_audit.require_admin();
  insert into nfq_audit.platform_settings(key, value, updated_at, updated_by)
  values ('search_activity', jsonb_build_object('geographyEnabled', coalesce(p_enabled,false)), now(), auth.uid())
  on conflict (key) do update set value = excluded.value, updated_at = now(), updated_by = auth.uid();
  return jsonb_build_object('geographyEnabled', coalesce(p_enabled,false));
end $$;

create or replace function public.nfq_search_member_set(p_user uuid, p_searches_are_tests boolean, p_region_code text)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform nfq_audit.require_admin();
  if p_region_code is not null and p_region_code !~ '^(0[1-9]|1[0-9])$' then raise exception 'Invalid region' using errcode = '22023'; end if;
  update public.nfq_research_memberships
     set searches_are_tests = coalesce(p_searches_are_tests, searches_are_tests), region_code = p_region_code
   where user_id = p_user and revoked_at is null;
  if not found then raise exception 'Member not found' using errcode = 'P0002'; end if;
  return jsonb_build_object('userId', p_user, 'searchesAreTests', p_searches_are_tests, 'regionCode', p_region_code);
end $$;

create or replace function public.nfq_search_monitor(p_filter text default 'all', p_limit int default 100, p_offset int default 0)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare lim int := least(greatest(coalesce(p_limit,100),1),200); off int := greatest(coalesce(p_offset,0),0);
begin
  perform nfq_audit.require_admin();
  if p_filter not in ('all','tests','real','members','public','misses') then raise exception 'Invalid filter' using errcode = '22023'; end if;
  return (
    with f as (
      select l.* from public.search_logs l
       where case p_filter when 'tests' then l.is_test when 'real' then not l.is_test
                           when 'members' then l.user_id is not null when 'public' then l.user_id is null
                           when 'misses' then not l.is_hit else true end)
    select jsonb_build_object(
      'total', (select count(*) from f),
      'counts', jsonb_build_object('all', (select count(*) from public.search_logs),
                                   'tests', (select count(*) from public.search_logs where is_test),
                                   'sessions', (select count(distinct session_id) from public.search_logs)),
      'items', coalesce((select jsonb_agg(jsonb_build_object(
          'id', x.id, 'query', x.query, 'isHit', x.is_hit, 'variantId', x.matched_variant_id,
          'variantName', coalesce(v.legacy_name, v.protein_name, v.cdna_name),
          'searchedAt', x.searched_at, 'session', left(x.session_id, 8), 'sessionId', x.session_id,
          'member', case when x.user_id is null then null else coalesce(p.display_name, 'Member') end,
          'isTest', x.is_test, 'regionCode', x.region_code) order by x.searched_at desc, x.id desc)
        from (select * from f order by searched_at desc, id desc limit lim offset off) x
        left join public.variants v on v.id = x.matched_variant_id
        left join public.nfq_professional_profiles p on p.user_id = x.user_id), '[]'::jsonb)));
end $$;

create or replace function public.nfq_search_remove(p_ids bigint[] default null, p_session text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare vids bigint[]; qs text[]; n int;
begin
  perform nfq_audit.require_admin();
  if p_ids is null and p_session is null then raise exception 'Nothing selected' using errcode = '22023'; end if;
  select array_agg(distinct matched_variant_id) filter (where matched_variant_id is not null),
         array_agg(distinct query) filter (where not is_hit)
    into vids, qs
    from public.search_logs where id = any(coalesce(p_ids,'{}')) or session_id = p_session;
  delete from public.search_logs where id = any(coalesce(p_ids,'{}')) or session_id = p_session;
  get diagnostics n = row_count;
  perform nfq_audit.search_recount(vids, qs);
  return jsonb_build_object('removed', n);
end $$;

create or replace function public.nfq_search_mark_test(p_ids bigint[], p_is_test boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare vids bigint[]; qs text[]; n int;
begin
  perform nfq_audit.require_admin();
  select array_agg(distinct matched_variant_id) filter (where matched_variant_id is not null),
         array_agg(distinct query) filter (where not is_hit)
    into vids, qs from public.search_logs where id = any(coalesce(p_ids,'{}'));
  update public.search_logs set is_test = coalesce(p_is_test, true),
         region_code = case when coalesce(p_is_test, true) then null else region_code end
   where id = any(coalesce(p_ids,'{}'));
  get diagnostics n = row_count;
  -- A search marked as real again that had never reached the queue is counted from now on.
  if not coalesce(p_is_test, true) then
    insert into public.search_miss_queue(query, miss_count, unique_sessions, first_seen_at, last_seen_at)
    select l.query, 0, 0, min(l.searched_at), max(l.searched_at) from public.search_logs l
     where l.id = any(coalesce(p_ids,'{}')) and not l.is_hit group by l.query
    on conflict (query) do nothing;
  end if;
  perform nfq_audit.search_recount(vids, qs);
  return jsonb_build_object('updated', n);
end $$;

-- 5 ── a member's own variant searches ──────────────────────────────────────────────────────
create or replace function public.nfq_my_searches(p_limit int default 500)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or coalesce(auth.jwt()->>'is_anonymous','false') = 'true' then
    raise exception 'Sign in required' using errcode = '42501';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'query', x.query, 'searchedAt', x.searched_at,
      'sessionId', x.session_id, 'variantId', x.matched_variant_id,
      'variantName', coalesce(v.legacy_name, v.protein_name, v.cdna_name),
      'proteinName', v.protein_name, 'cdnaName', v.cdna_name, 'cftrClass', v.cftr_class) order by x.searched_at desc)
    from (select * from public.search_logs l where l.user_id = auth.uid() and l.is_hit and l.matched_variant_id is not null
           order by l.searched_at desc limit least(greatest(coalesce(p_limit,500),1),1000)) x
    join public.variants v on v.id = x.matched_variant_id), '[]'::jsonb);
end $$;

-- atlas: switch, region from the member, tests excluded, same privacy thresholds ─────────────
create or replace function public.nfq_geographic_research_activity(p_variant_id bigint default null)
returns table(region_code text, search_events bigint, distinct_sessions bigint, first_observed_at timestamptz, last_observed_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or auth.jwt()->>'role' is distinct from 'authenticated'
     or coalesce(auth.jwt()->>'is_anonymous','false') = 'true' then
    raise exception 'Verified research membership required' using errcode = '42501';
  end if;
  if not exists (select 1 from public.nfq_research_memberships m where m.user_id = auth.uid() and m.revoked_at is null
                  and m.role in ('administrator','reviewer','contributor')) then
    raise exception 'Verified research membership required' using errcode = '42501';
  end if;
  if p_variant_id is not null and p_variant_id < 1 then raise exception 'Invalid variant identifier' using errcode = '22023'; end if;
  if not nfq_audit.geography_enabled() then return; end if;
  return query
  select l.region_code, count(*)::bigint, count(distinct nullif(btrim(l.session_id),''))::bigint, min(l.searched_at), max(l.searched_at)
    from public.search_logs l
   where l.region_code is not null and not l.is_test and l.is_hit and l.matched_variant_id is not null
     and (p_variant_id is null or l.matched_variant_id = p_variant_id)
   group by l.region_code
  having count(*) >= 20 and count(distinct nullif(btrim(l.session_id),'')) >= 10
   order by count(*) desc, l.region_code
   limit 19;
end $$;

-- grants ────────────────────────────────────────────────────────────────────────────────────
revoke all on function public.nfq_search_activity_settings() from public, anon;
revoke all on function public.nfq_search_activity_set_geography(boolean) from public, anon;
revoke all on function public.nfq_search_member_set(uuid, boolean, text) from public, anon;
revoke all on function public.nfq_search_monitor(text, int, int) from public, anon;
revoke all on function public.nfq_search_remove(bigint[], text) from public, anon;
revoke all on function public.nfq_search_mark_test(bigint[], boolean) from public, anon;
revoke all on function public.nfq_my_searches(int) from public, anon;
grant execute on function public.nfq_search_activity_settings() to authenticated;
grant execute on function public.nfq_search_activity_set_geography(boolean) to authenticated;
grant execute on function public.nfq_search_member_set(uuid, boolean, text) to authenticated;
grant execute on function public.nfq_search_monitor(text, int, int) to authenticated;
grant execute on function public.nfq_search_remove(bigint[], text) to authenticated;
grant execute on function public.nfq_search_mark_test(bigint[], boolean) to authenticated;
grant execute on function public.nfq_my_searches(int) to authenticated;
revoke all on function nfq_audit.geography_enabled() from public, anon, authenticated;
revoke all on function nfq_audit.require_admin() from public, anon, authenticated;
