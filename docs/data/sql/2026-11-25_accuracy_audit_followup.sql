-- NOT a migration: run once by the project owner in the Supabase SQL editor on 2026-11-25; not in supabase_migrations history. Kept for the record.
-- Applied to project oxlkisjwfarseyqgeyuw on 2026-11-25 (accuracy audit vs CFTR2 30-Jan-2026 and Burgel 2025). Recorded here so the repo reflects the live schema.
-- Follow-up to NeumuacFQ_corrections_20261125.sql — run once in the SQL editor (Cystic Fibrosis project)
begin;
-- 1) last spaced artifact name
insert into nfq_audit.variant_corrections_20261125(variant_id, action, field, old_value, new_value, reason, source)
select id, 'updated', 'legacy_name', legacy_name, '1001+1G->C', 'Removed PDF spacing artifact from name', 'CFTR2 30 Jan 2026'
from public.variants where legacy_name = '1001+1G > C';
update public.variants set legacy_name = '1001+1G->C' where legacy_name = '1001+1G > C';

-- 2) non-CFTR2 variants whose cdna_name is the legacy number written as HGVS (wrong position)
insert into nfq_audit.variant_corrections_20261125(variant_id, action, field, old_value, new_value, reason, source)
select id, 'updated', 'cdna_name', cdna_name, null,
       'Cleared: legacy numbering written as HGVS (c. position wrong by ~132 nt); no CFTR2 HGVS available — needs source', 'Audit 2026-11-25'
from public.variants
where cftr2_legacy_name is null and cdna_name ~ '^c\.\d' and legacy_name ~ '^\d'
  and substring(cdna_name from 'c\.(\d+)') = substring(legacy_name from '^(\d+)');
update public.variants set cdna_name = null
where cftr2_legacy_name is null and cdna_name ~ '^c\.\d' and legacy_name ~ '^\d'
  and substring(cdna_name from 'c\.(\d+)') = substring(legacy_name from '^(\d+)');
commit;
