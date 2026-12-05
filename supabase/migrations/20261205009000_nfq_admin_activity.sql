-- Nothing happens without the administrator knowing: one administrator-only view of every document
-- the platform issued and of everything the system did by itself or that changed what it answers.
--  * documents: every issued document (MDT reports, change passports, ...) with its verification code.
--  * events: database changes applied (migrations), rule releases and retirements, corrective
--    actions, change passports drafted and decided, reference checks, nightly source checks and the
--    alerts they opened or that were closed, literature checks, Helios runs, platform setting and
--    role changes. Read only.

create or replace function public.nfq_admin_activity(p_days integer default 90)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare since timestamptz := now() - make_interval(days => greatest(1, least(coalesce(p_days, 90), 730)));
begin
  if auth.uid() is null or public.nfq_member_role(auth.uid()) is distinct from 'administrator' then
    raise exception 'The activity record is for administrators' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'since', since,
    'documents', coalesce((select jsonb_agg(jsonb_build_object('code', d.code, 'kind', d.kind, 'title', d.title, 'issuedAt', d.issued_at,
        'issuedBy', case when d.issued_by is null then null else public.nfq_member_display(d.issued_by) end) order by d.issued_at desc)
      from nfq_audit.issued_documents d), '[]'::jsonb),
    'events', coalesce((select jsonb_agg(e order by (e->>'at') desc) from (
      select jsonb_build_object('at', to_timestamp(m.version, 'YYYYMMDDHH24MISS') at time zone 'UTC', 'kind', 'database', 'title', 'Database change applied: ' || coalesce(m.name, m.version),
             'detail', null, 'by', null) e
        from supabase_migrations.schema_migrations m where m.version ~ '^\d{14}$' and to_timestamp(m.version, 'YYYYMMDDHH24MISS') at time zone 'UTC' >= since
      union all
      select jsonb_build_object('at', r.released_at, 'kind', 'rule', 'title', 'Rule released: ' || r.rule_id, 'detail', r.summary, 'by', null)
        from nfq_audit.rule_release r where r.released_at >= since
      union all
      select jsonb_build_object('at', r.retired_at, 'kind', 'rule', 'title', 'Rule retired: ' || r.rule_id, 'detail', null, 'by', null)
        from nfq_audit.rule_release r where r.retired_at >= since
      union all
      select jsonb_build_object('at', coalesce(c.closed_at, c.found_on::timestamptz), 'kind', 'correction', 'title', 'Correction: ' || c.title, 'detail', c.action, 'by', null)
        from nfq_audit.corrective_action c where coalesce(c.closed_at, c.found_on::timestamptz) >= since
      union all
      select jsonb_build_object('at', p.created_at, 'kind', 'passport', 'title', 'Change passport ' || p.id || ' drafted', 'detail', p.headline, 'by', null)
        from nfq_audit.change_passport p where p.created_at >= since
      union all
      select jsonb_build_object('at', p.decided_at, 'kind', 'passport', 'title', 'Change passport ' || p.id || ' ' || p.status, 'detail', coalesce(p.decision_note, p.headline),
             'by', public.nfq_member_display(p.decided_by))
        from nfq_audit.change_passport p where p.decided_at >= since
      union all
      select jsonb_build_object('at', coalesce(r.finished_at, r.started_at), 'kind', 'reference',
             'title', 'Reference check ' || r.id || case when r.finished_at is null then ' running' else ' finished' end || ' (' || r.reason || ')',
             'detail', r.checked || ' of ' || r.total || ' genotypes checked; ' || r.changed || ' answers differ from the last accepted check', 'by', null)
        from nfq_audit.reference_run r where r.started_at >= since
      union all
      select jsonb_build_object('at', w.ran_at, 'kind', 'source', 'title', 'Source check: ' || w.confirmed || ' confirmed, ' || w.alerts || ' alerts',
             'detail', case when jsonb_array_length(coalesce(w.errors, '[]'::jsonb)) > 0 then 'Errors: ' || (w.errors)::text end, 'by', null)
        from nfq_audit.source_watch_run w where w.ran_at >= since
      union all
      select jsonb_build_object('at', a.found_at, 'kind', 'alert', 'title', 'Alert opened: ' || a.title, 'detail', a.detail, 'by', null)
        from nfq_audit.source_alert a where a.found_at >= since
      union all
      select jsonb_build_object('at', a.closed_at, 'kind', 'alert', 'title', 'Alert ' || a.status || ': ' || a.title, 'detail', a.close_note,
             'by', case when a.closed_by is null then null else public.nfq_member_display(a.closed_by) end)
        from nfq_audit.source_alert a where a.closed_at >= since
      union all
      select jsonb_build_object('at', coalesce(l.finished_at, l.started_at), 'kind', 'literature', 'title', 'Literature check: ' || l.status,
             'detail', coalesce(l.papers_found, 0) || ' papers found, ' || coalesce(l.hits, 0) || ' relevant, ' || coalesce(l.drafts, 0) || ' drafts' || coalesce('; ' || l.error, ''), 'by', null)
        from nfq_audit.literature_watch_runs l where l.started_at >= since
      union all
      select jsonb_build_object('at', coalesce(h.completed_at, h.started_at), 'kind', 'helios', 'title', 'Helios ' || coalesce(h.run_type, 'run') || ': ' || coalesce(h.status, ''),
             'detail', coalesce(h.variants_scanned, 0) || ' variants scanned, ' || coalesce(h.findings_created, 0) || ' findings' || coalesce('; ' || h.error_detail, ''), 'by', h.triggered_by)
        from public.helios_bot_runs h where h.started_at >= since
      union all
      select jsonb_build_object('at', s.changed_at, 'kind', 'setting', 'title', 'Setting changed: ' || s.key, 'detail', s.note,
             'by', case when s.changed_by is null then null else public.nfq_member_display(s.changed_by) end)
        from nfq_audit.platform_setting_events s where s.changed_at >= since
      union all
      select jsonb_build_object('at', m.recorded_at, 'kind', 'access', 'title', 'Role ' || m.action || ': ' || coalesce(m.previous_role, '—') || ' → ' || coalesce(m.new_role, '—'),
             'detail', case when m.target_id is null then null else public.nfq_member_display(m.target_id) end,
             'by', case when m.actor_id is null then null else public.nfq_member_display(m.actor_id) end)
        from public.nfq_membership_audit m where m.recorded_at >= since
    ) q(e) where e->>'at' is not null), '[]'::jsonb));
end $$;
revoke all on function public.nfq_admin_activity(integer) from public, anon;
grant execute on function public.nfq_admin_activity(integer) to authenticated;
