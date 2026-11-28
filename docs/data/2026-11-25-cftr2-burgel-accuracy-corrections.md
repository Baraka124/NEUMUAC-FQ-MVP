# CFTR2 / Burgel 2025 accuracy corrections — 25 November 2026

Database: Supabase project "Cystic Fibrosis" (`oxlkisjwfarseyqgeyuw`), `public.variants`.
References: CFTR2 variant list 30 January 2026; Burgel PR et al., eClinicalMedicine 2025;88:103476 (Tables 3–4).

## What changed in the database
- 2,234 → 2,172 variants: 56 duplicate/import-artifact rows merged into their real variant (old name kept in `alt_names`; 177 referencing rows moved), 7 two-variant genotypes and 2 test rows archived, 3 missing CFTR2 variants added (711+5G->A, 3600+5G->A, E831X;R851X).
- `final_determination` restored to CFTR2 for 74 rows (therapy wording removed); new check constraint `chk_final_determination_cftr2` allows only the four CFTR2 values.
- 268 `cdna_name` and 292 `protein_name` values replaced with CFTR2 HGVS (235 were legacy numbering written as `c.`); 45 non-CFTR2 rows with the same error cleared (need a source).
- New columns `cftr2_legacy_name`, `cftr2_release` (2,092 linked).
- Class I / ETI aligned with Burgel 2025 (source recorded in `eti_authority_source`); 10 true-Class-I variants recorded as ETI-responsive left unchanged and opened as HIGH contradictions for review.
- Reference table `nfq_reference.burgel_2025_class_i`; full audit trail in schema `nfq_audit` (`variants_before_20261125`, `variant_corrections_20261125`, `variants_removed_20261125`, `references_moved_20261125`).

## What changed in this repo
- `cftr-public-snapshot.json` regenerated (2,172 records); checksum of `id|legacy|protein|cdna|alt_names` equals the live table (`f30447ed496828e4d883ff1832dc2445`).
- `cftr-evidence-snapshot.json`: 6 links re-pointed from merged row 2623 (`00delA`) to 619 (`300delA`); checksum matches live `evidence_links`.
- `SNAPSHOT_EXPECTED_COUNT` 2234 → 2172 and snapshot dates → 2026-11-25.
