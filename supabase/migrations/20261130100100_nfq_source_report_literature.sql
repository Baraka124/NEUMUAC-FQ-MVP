-- Literature for the divergence report: the background bot searches PubMed for each variant in
-- the actionable sections (papers naming the variant in title/abstract; errata, retractions and
-- animal-only studies excluded) and attaches the hits to the stored report.
-- Administrators can request a background run (full refresh, or report only).

alter table nfq_audit.source_reports add column if not exists literature jsonb;
alter table nfq_audit.source_reports add column if not exists literature_at timestamptz;

create or replace function public.nfq_source_report_literature_targets(p_report_id bigint)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('variantId', t.vid, 'names', public.nfq_variant_report_names(t.vid))), '[]'::jsonb)
    from (select distinct (x ->> 'variantId')::bigint vid
            from nfq_audit.source_reports r,
                 lateral jsonb_array_elements((r.content -> 'catalogue_only') || (r.content -> 'sources_disagree')
                                              || (r.content -> 'source_changes') || (r.content -> 'catalogue_missing')
                                              || (r.content -> 'official_uncertain')) x
           where r.id = p_report_id) t
$$;

create or replace function public.nfq_source_report_attach_literature(p_report_id bigint, p_literature jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
begin
  if jsonb_typeof(p_literature) <> 'object' then raise exception 'literature must be an object keyed by variant id'; end if;
  update nfq_audit.source_reports set literature = p_literature, literature_at = now() where id = p_report_id;
  return (select count(*) from jsonb_object_keys(p_literature));
end $$;

-- Read includes literature.
create or replace function public.nfq_source_report_get(p_id bigint)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare r nfq_audit.source_reports;
begin
  if auth.uid() is null or public.nfq_member_role(auth.uid()) is null then
    raise exception 'Membership required' using errcode = '42501'; end if;
  select * into r from nfq_audit.source_reports where id = p_id;
  if not found then raise exception 'Report not found' using errcode = 'P0002'; end if;
  return jsonb_build_object('id', r.id, 'generatedAt', r.generated_at, 'trigger', r.trigger, 'cftr2Release', r.cftr2_release,
    'clinvarSnapshot', r.clinvar_snapshot, 'summary', r.summary, 'sections', r.content,
    'literature', coalesce(r.literature, '{}'::jsonb), 'literatureAt', r.literature_at);
end $$;

create or replace function public.nfq_source_reports_list(p_limit int default 24)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or public.nfq_member_role(auth.uid()) is null then
    raise exception 'Membership required' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', id, 'generatedAt', generated_at, 'trigger', trigger,
           'cftr2Release', cftr2_release, 'clinvarSnapshot', clinvar_snapshot, 'summary', summary,
           'literatureAt', literature_at) order by generated_at desc)
    from (select * from nfq_audit.source_reports order by generated_at desc limit greatest(1, least(coalesce(p_limit, 24), 120))) r), '[]'::jsonb);
end $$;

-- Administrators request a background run: 'full' (refresh sources, then report) or 'report'.
create or replace function public.nfq_source_refresh_request(p_mode text default 'report')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); req bigint;
begin
  if uid is null or public.nfq_member_role(uid) <> 'administrator' then
    raise exception 'Administrator access is required' using errcode = '42501'; end if;
  if p_mode not in ('full','report') then raise exception 'Mode must be full or report' using errcode = '22023'; end if;
  if exists (select 1 from nfq_audit.source_refresh_tokens where issued_at > now() - interval '5 minutes') then
    raise exception 'A run was requested in the last five minutes' using errcode = '55P03'; end if;
  req := net.http_post(
    'https://oxlkisjwfarseyqgeyuw.supabase.co/functions/v1/nfq-source-refresh',
    body => jsonb_build_object('mode', p_mode),
    headers => jsonb_build_object(
      'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im94bGtpc2p3ZmFyc2V5cWdleXV3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzA2NjU2MzgsImV4cCI6MjA4NjI0MTYzOH0.O3RSGW2eMF_M_kywWsjXK9DM0saxvtu9aQUu8-YPkdU',
      'Content-Type', 'application/json',
      'x-nfq-refresh-token', public.nfq_refresh_token_issue('source_refresh')::text),
    timeout_milliseconds => 300000);
  return jsonb_build_object('requested', true, 'mode', p_mode, 'requestedAt', now());
end $$;

revoke execute on function public.nfq_source_report_literature_targets(bigint) from public, anon, authenticated;
revoke execute on function public.nfq_source_report_attach_literature(bigint, jsonb) from public, anon, authenticated;
revoke execute on function public.nfq_source_refresh_request(text) from public, anon;
grant execute on function public.nfq_source_report_literature_targets(bigint), public.nfq_source_report_attach_literature(bigint, jsonb),
  public.nfq_source_refresh_report() to service_role;
grant execute on function public.nfq_source_refresh_request(text) to authenticated;

-- A full refresh hands the report + literature step to a second run (function time limit).
create or replace function public.nfq_source_refresh_chain_report()
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  perform net.http_post(
    'https://oxlkisjwfarseyqgeyuw.supabase.co/functions/v1/nfq-source-refresh',
    body => jsonb_build_object('mode', 'report'),
    headers => jsonb_build_object(
      'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im94bGtpc2p3ZmFyc2V5cWdleXV3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzA2NjU2MzgsImV4cCI6MjA4NjI0MTYzOH0.O3RSGW2eMF_M_kywWsjXK9DM0saxvtu9aQUu8-YPkdU',
      'Content-Type', 'application/json',
      'x-nfq-refresh-token', public.nfq_refresh_token_issue('source_refresh')::text),
    timeout_milliseconds => 300000);
  return true;
end $$;
revoke execute on function public.nfq_source_refresh_chain_report() from public, anon, authenticated;
grant execute on function public.nfq_source_refresh_chain_report() to service_role;
