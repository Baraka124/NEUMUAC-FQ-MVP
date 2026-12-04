-- What the source watch reads: each watched source with its feed identifier (service role only).
create function public.nfq_source_watch_list() returns jsonb language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('key', key, 'watch', watch, 'watchId', watch_id, 'url', url,
           'session', (watch_seen->>'session')::int) order by key), '[]'::jsonb)
    from nfq_reference.source_registry where watch is not null
$$;
revoke all on function public.nfq_source_watch_list() from public, anon, authenticated;
grant execute on function public.nfq_source_watch_list() to service_role;
