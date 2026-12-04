# Genotype verdict equivalence (NFQ-025)

> **Retired 4 Dec 2026.** The original rules (`original-ef2d371`) no longer answer. The Genotype page, saved cases and the MDT report use `public.nfq_genotype_answer` (EU authorisation + FDA label). This folder is kept as the record of the equivalence proof.

Proves `public.nfq_genotype_verdict` / `nfq_genotype_interpret` (rule version `original-ef2d371`) gives the same answer as the original `computeCompoundHetVerdict` + `MODULATOR_MAP` (Big-B-LAB/NeumuacFQ `index.html`, ef2d371) for every pair of the 2,172 variants (29 Nov 2026).

Files `verdict.js`, `modmap.js`, `eti_authority.js`, `iva.js` are extracted verbatim from the original.

1. **Name rules** — `node pred.cjs near.json`: the 76 variants whose names contain any label-list name, `F508` or `1521`, with the server's computed `onLabel/iva/f508/f508raw` bits. Result: 76 checked, 0 mismatches.
2. **Pair logic** — the verdict depends only on per-allele features; the live data has 68 distinct feature vectors. `node harness.cjs reps.json` runs the original on all 68×68 = 4,624 representative pairs and prints an md5 over a fixed per-pair code. The SQL in the PR description computes the same code server-side.

Result: both sides `0d2840833d955689a4a3669c303066fe` over 4,624 pairs → identical on all 2,172×2,172 pairs.

Re-run after any change to variant class, ETI/Alyftrek fields, the label lists or the function.

## Re-run after the FDA Table 6 ETI verification (29 Nov 2026, later)

Data changed (464 ETI updates, 7 class corrections), giving 74 distinct feature vectors.
`reps-20261129b.json` (array form) → 74×74 = 5,476 pairs; server and original JavaScript both
`85b952fb010f9469ad26947d292db919`. Name-rule predicates unchanged (names were not edited).
