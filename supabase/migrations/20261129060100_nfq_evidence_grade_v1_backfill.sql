-- Applied separately from 060000 (the remote migration runner pauses on REVOKE).
revoke execute on function public.nfq_evidence_record_pubtypes(bigint, text[]) from public, anon;
-- Backfill derived grade columns only; no reference content changes.
update public.evidence_links set title = title where evidence_grade is null;
