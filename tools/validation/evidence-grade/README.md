# Evidence grade parity (NFQ-010, rubric evidence-design-v1)

`vectors.json` holds 182 inputs (28 edge cases plus every `evidence_links` row as of
2026-11-29) with the classification computed by `public.nfq_evidence_classify` in the
database. `src/domain/evidenceGrade.test.ts` asserts the TypeScript port reproduces
every vector exactly. Regenerate the vectors whenever the SQL rubric changes and bump
`rule_version`.

The grade is the starting level of the study design (GRADE): it does not appraise risk
of bias, imprecision, indirectness or conclusions, and journal impact does not affect it.
