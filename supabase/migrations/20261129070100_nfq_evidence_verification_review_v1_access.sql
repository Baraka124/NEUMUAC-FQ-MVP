-- Verifier internals are run by the service/scheduler only; review RPCs check roles themselves.
revoke execute on function public.nfq_evidence_verify_row(bigint) from public, anon, authenticated;
revoke execute on function public.nfq_evidence_verify_request(int) from public, anon, authenticated;
revoke execute on function public.nfq_evidence_verify_collect() from public, anon, authenticated;
revoke execute on function public.nfq_evidence_review_decide(bigint, text, text) from public, anon;
revoke execute on function public.nfq_evidence_review_worklist(int) from public, anon;
-- Backfill resolved PMIDs (derived column only).
update public.evidence_links set url = url where resolved_pmid is null;
