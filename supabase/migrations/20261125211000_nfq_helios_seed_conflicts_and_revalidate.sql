-- Data step for NFQ-022/023 (run after 20261125210000_nfq_helios_findings_review_v1.sql)
-- 1) The 10 open FDA-vs-Burgel conflicts from the 25 Nov 2026 accuracy audit become HELIOS findings,
--    so source conflicts are decided in the same reviewed, audited flow as everything else.
-- 2) First revalidation: findings raised against records that today's corrections changed are superseded
--    (each one is logged in helios_audit_log with its reason).

insert into public.helios_pending_review(item_type, priority, variant_id, variant_name, bot_summary, bot_reasoning,
  bot_confidence, proposed_field, proposed_value, current_value, evidence_payload, scan_source, status, created_at, updated_at)
select 'CONTRADICTION', 'URGENT', v.id, v.legacy_name,
  format('%s: recorded ETI ''%s'' conflicts with Burgel 2025 (true Class I, predicted non-responsive)', v.legacy_name, v.eti_prediction),
  'Burgel et al. (eClinicalMedicine 2025;88:103476, Table 3) list this variant as true Class I, with no CFTR protein and an expected lack of ETI response. '
  || 'The database records it as ETI-responsive without an evidence tier or authority source, possibly following FDA in vitro or protein-production labelling. '
  || 'Approve to record non-responsive (Burgel 2025). Reject to keep the recorded value, and name the authority you relied on in the note.',
  70, 'eti_prediction', 'non_responsive', v.eti_prediction,
  jsonb_build_object('contradiction_id', c.id, 'burgel_2025', 'Table 3: true Class I',
    'recorded_class', v.cftr_class, 'recorded_eti', v.eti_prediction, 'recorded_alyftrek', v.alyftrek_prediction),
  'ACCURACY_AUDIT', 'pending', now(), now()
from public.contradictions c
join public.variants v on v.id = c.variant_id
where c.resolved = false and c.field = 'eti_prediction'
  and c.details ->> 'detected_by' = 'accuracy audit 2026-11-25'
  and not exists (select 1 from public.helios_pending_review h
                  where h.item_type = 'CONTRADICTION' and h.variant_id = v.id and h.status in ('pending','deferred'));

select public.nfq_helios_revalidate();
