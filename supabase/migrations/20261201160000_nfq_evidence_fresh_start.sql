-- Fresh start for literature evidence, decided by B (product owner) on 2026-12-01.
-- All 136 paper links were added by bots (HelixBot, CurationBot; 3 with no author),
-- none reviewed and none referenced by reviews, claims, triage, proposals or audit
-- records. The 82 literature-watch suggestions are removed too. The monthly watch
-- stays on: from now on a paper becomes a link only when a person accepts it.
-- The watch run log is kept so papers already read are not read again.
delete from nfq_audit.literature_hits;
delete from public.evidence_links;
