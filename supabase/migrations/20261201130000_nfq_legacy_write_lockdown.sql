-- Legacy write lockdown (owner: "writing or modification from a different or older page should not be possible").
-- Table privileges for anon/authenticated were already revoked, so these policies had no effect; they are
-- removed so the security picture matches reality. Legacy write functions from the pre-rebuild page are closed
-- to anon/authenticated (none are used by the current app; cron and triggers run as the owner).
drop policy if exists anon_insert_api_usage on public.api_usage_logs;
drop policy if exists anon_insert_audit_log on public.audit_log;
drop policy if exists anon_insert_archive on public.cftr_variants_archive;
drop policy if exists anon_insert_contradictions on public.contradictions;
drop policy if exists anon_update_contradictions on public.contradictions;
drop policy if exists anon_insert_evidence_links on public.evidence_links;
drop policy if exists allow_insert_evd on public.external_variant_data;
drop policy if exists allow_update_evd on public.external_variant_data;
drop policy if exists anon_insert_helios_audit on public.helios_audit_log;
drop policy if exists anon_insert_bot_runs on public.helios_bot_runs;
drop policy if exists anon_update_bot_runs on public.helios_bot_runs;
drop policy if exists anon_all_helios_feedback on public.helios_feedback;
drop policy if exists anon_insert_helios_pending on public.helios_pending_review;
drop policy if exists anon_update_helios_pending on public.helios_pending_review;
drop policy if exists anon_insert_institutions on public.institutions;
drop policy if exists anon_update_institutions on public.institutions;
drop policy if exists anon_all_platform_snapshots on public.platform_snapshots;
drop policy if exists allow_insert_rf on public.reach_forecasts;
drop policy if exists anon_insert_research_gaps on public.research_gaps;
drop policy if exists anon_upsert_research_gaps on public.research_gaps;
drop policy if exists anon_insert_miss_queue on public.search_miss_queue;
drop policy if exists anon_insert_validation_history on public.validation_history;
drop policy if exists anon_all_variant_notes on public.variant_notes;
drop policy if exists variants_update on public.variants;
drop policy if exists variants_write on public.variants;

do $$
declare f text;
begin
  foreach f in array array['auto_create_matches','calculate_match_score','fn_maybe_save_platform_snapshot','fn_on_search_log_insert',
    'fn_on_search_miss','fn_refresh_platform_snapshot','fn_update_relevance_score','increment_institution_usage','resolve_contradiction',
    'resolve_institution','update_validator_role','update_variant_from_evidence','update_variant_validation_stats'] loop
    execute (select string_agg(format('revoke all on function %s from public, anon, authenticated', p.oid::regprocedure), '; ')
               from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = f);
  end loop;
  -- Member-only functions: signed-in members keep access, signed-out visitors lose it.
  foreach f in array array['nfq_genotype_case_save','nfq_genotype_case_archive'] loop
    execute (select string_agg(format('revoke all on function %s from public, anon; grant execute on function %s to authenticated', p.oid::regprocedure, p.oid::regprocedure), '; ')
               from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = f);
  end loop;
end $$;
