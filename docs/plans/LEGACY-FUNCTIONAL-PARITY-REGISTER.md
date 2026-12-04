# NeumuacFQ — Legacy-to-modern functional parity register

**Owner requirement:** the Vue migration MUST preserve or explicitly retire every functional capability of the **user-designated original** `index (86).html`; a modern module existing is not evidence of parity.
**Baseline:** User original SHA-256 `5c7dce0258cf2ba4191c9eff0781ee3d02886b9e026b078e1fb51601f42fe9c5` (16 November 2026). The separately archived revision `index.1.html`, Git blob `c18221fb6baf47782318ca3685b94b088c359a66`, remains a secondary comparison. Source/function cross-references: `docs/architecture/USER-ORIGINAL-FUNCTIONAL-CROSSWALK.json` and the earlier `docs/architecture/PHASE-0A-FUNCTIONAL-DATA-INVENTORY.md` (the latter originated from the archived revision).
**Date opened:** 2026-10-14. **Re-audit 2026-11-29:** independent inventory of the original (746 functions, 93 screens/panels, 31 data sources) added NFQ-039 to NFQ-044; see the gap report artifact. The original write PIN (check_write_pin) is superseded by server roles (NFQ-036) and is not carried forward. **State:** living backlog, not proof of functionality or clinical validation.

## Status contract

- **Partial** = usable subset exists, full original workflow or acceptance parity is outstanding.
- **Staged only** = isolated contract or draft; not wired to production services.
- **In progress** = change under development, not yet passed and deployed.
- **Not migrated** = no verified functioning modern equivalent.
- **Complete** must not be used without linked PR, passed tests, production acceptance and a scientific-review gate where relevant.

## Persistent capability map

| ID | Area | Original capability / destination | Status | Anchor or source | Acceptance criterion |
|---|---|---|---|---|---|
| NFQ-001 | Application & identity | Application boot and staff sign-in | Partial | Original AUTH and session handling; Vue sign-in | Session recovery, expired JWT, public anonymous path and logout independently verified |
| NFQ-002 | Application & identity | Institutional masthead and user context | Partial | Legacy masthead, curator/clinical/jurisdiction modes | Preserve context, responsive navigation and role-specific views |
| NFQ-003 | Variant search | Variant list, paging and class filter | Partial | Legacy variant worklist; Vue live reads | Sort, class, data status, treatment references and paging reconcile with database |
| NFQ-004 | Variant search | Nomenclature, HGVS and alias resolution | Partial | searchVariants, normalization, 52-case differential suite | Scientifically reviewed aliases, accurate ordering and negative controls |
| NFQ-005 | Variant search | Compound, positional and fuzzy search | Partial | Phase 3J comma/semicolon OR discovery; positional and fuzzy unresolved | Independent differential and ambiguity tests across real nonidentifying variants |
| NFQ-006 | Variant search | Search-miss feedback and queue | In progress | search_miss_queue, search logging | Bounded miss logging, privacy gates, triage and deduplicated queue. 2026-11-29: nfq_log_search applied (anonymous-safe: query, matched id, random visit id only; queries without a digit refused; 200/h per visit; relies on existing search_logs triggers for hit counts and the miss queue); variant search logs exact hits and settled zero-result searches (2.5 s) only, unfiltered. Verified in a rolled-back test. Open data-protection item: 172 legacy rows hold IP addresses and 1,000 hold coordinates, awaiting owner decision |
| NFQ-007 | Variant detail | Scientific variant dossier | Partial | Legacy detail; Vue field projection | Provenance, class, status, external authorities and completeness visible |
| NFQ-008 | Variant detail | Nomenclature correction and history | Not migrated | Legacy editing and corrections | Approval, immutable before/after and rollback permission tests |
| NFQ-009 | Scientific evidence | Reference list and provenance | Partial | evidence_links; Vue live source register | Full evidence types, provenance and source-link reliability verified |
| NFQ-010 | Scientific evidence | Evidence scoring and confidence explanation | In progress | scoreEvidenceQuality / explanation | Versioned independent scientific rubric; no misleading probabilities. 2026-11-29: rubric evidence-design-v1 in the database (public.nfq_evidence_classify, trigger trg_evidence_grade; columns study_design/evidence_grade/grade_basis). Grade = GRADE starting level of the study design; impact factor and stored quality_score no longer grade (the original's qs>=9 rule rendered all 154 references HIGH because stored scores are 30-95). Unknown design is 'ungraded', not 'very low'. Members record NCBI publication types (nfq_evidence_record_pubtypes, audit in nfq_audit.evidence_pubtype_records). TS port parity: 182 SQL-computed vectors (tools/validation/evidence-grade). Current split: 16 moderate, 24 low, 23 not-a-study, 91 ungraded. Outstanding: record NCBI types for the 91 ungraded (31 distinct PMIDs + placeholders), certainty-of-evidence downgrading |
| NFQ-011 | Scientific evidence | ClinVar live federation and conflict display | Partial | Phase 3K recorded ID links; Phase 3L on-demand official ESummary, no automated conflict reconciliation | Authority, refresh date, outage and conflicts verified 2026-11-29: full ClinVar CFTR set (6,600 records) cached in-database (nfq_reference.clinvar_records) via E-utilities; 1,498 catalogue variants matched to NM_000492.4 (1,474 by cDNA, 24 by protein for repeat-notation deletions; ambiguous and complex-allele records excluded); clinvar_id/significance/stars filled with provenance. CFTR2 vs ClinVar concordance view: 800 agree, 0 disagree, 33 ClinVar-uncertain and 62 ClinVar-conflicting for curator review. CFTR2 re-verification awaits acceptance of the CFTR2 site usage agreement 2026-11-29: CFTR2 usage agreement accepted on owner's instruction; official list CFTR2_30January2026.xlsx (2,092 variants, 122,935 patients) fetched by edge function nfq-cftr2-sync into nfq_reference.cftr2_variant_list. All 2,092 catalogue determinations match the official list exactly; 80 catalogue variants are not in CFTR2 (added 10-13 Feb 2026, no recorded source; 73 marked CF-causing, 67 with no ClinVar support) - flagged in nfq_reference.cftr2_catalogue_check and labelled 'Not in CFTR2' in the dossier, no determination changed |
| NFQ-012 | Scientific evidence | CFTR2 curated authority and reference context | Not migrated | Legacy CFTR2/proxy integration | Licensing/provenance and authoritative variant linking approved |
| NFQ-013 | Scientific evidence | Additional external scientific sources | Not migrated | NCBI, gnomAD, LOVD, trials and DOI links | Bounded connectors, rate-limits, source versions and safe fallbacks |
| NFQ-014 | Classification | CFTR functional-class rules and subtype | Partial | variants class fields, cftr_class_rules | Versioned class interpretation and negative controls validated |
| NFQ-015 | Classification | Modulator evidence ETI / Alyftrek | Partial | PRs #222–#225: five-regimen registry, ETI/Alyftrek source projections and variant UI | Source/response completeness, clinician acceptance and review submissions remain outstanding |
| NFQ-016 | Classification | Clinician versus curator scientific projections | Not migrated | Legacy clinical/curation modes | Field-level authorization and view parity assessed |
| NFQ-017 | Classification | Scientific nomenclature decision governance | Staged only | ADR-0003, differential exception register | Independent review approvals and versioned release gates |
| NFQ-018 | Curation | Contributor draft and evidence submission | Not migrated | Legacy edit/save; proposal records | Verified authorship, drafts, conflict-safe write and audit |
| NFQ-019 | Curation | Validation actions and reviewer attestations | Not migrated | Legacy validation_history | Server authorization, attributable review and rejection path |
| NFQ-020 | Curation | Inter-rater contradictions and conflict handling | Partial | Legacy checkInterRaterConflict / contradictions | Concurrent disagreement, resolution and audit replay tested |
| NFQ-021 | Curation | Variant chronology and immutable audit history | Partial | Legacy showAuditTrail | Readable history, provenance and tamper-resistant server log |
| NFQ-022 | Helios | Helios review inbox and claim/release | Partial | Legacy openHelios, helios_claim/release | Atomic ownership, lease/timeout and concurrency gates. 2026-11-25: nfq_helios_queue/claim/release/revalidate + HeliosFindings.vue built; live after migration 20261128221744 and VITE_NFQ_HELIOS_FINDINGS_ENABLED=true |
| NFQ-023 | Helios | Helios approval/reject and trace | Partial | Legacy approve and audit flows | Human decision, conflict resolution and transactional audit tests. 2026-11-25: nfq_helios_decide (source/tier gate, optimistic version, audit, calibration) + HeliosHistory.vue built; same activation |
| NFQ-024 | Genotype | Two-variant exploratory comparison | Partial | Legacy compound genotype; Vue pair workspace | Nomenclature/evidence comparison, saved stable URL and coverage |
| NFQ-025 | Genotype | Allelic phase and genotype interpretation | In progress | Legacy computeCompoundGenotype | Intended use approval, uncertainty and data source verification. 2026-11-29: public.nfq_genotype_interpret (rule version original-ef2d371) applied; verified identical to the original computeCompoundHetVerdict on all 2,172×2,172 variant pairs (tools/validation/genotype-verdict, md5 0d2840833d955689a4a3669c303066fe); GenotypeInterpretation panel on /genotype. 2026-12-04: superseded and retired (approved by B). The original rules follow the FDA label and disagreed with the EU answer for about 400 genotypes with a class I partner. The Genotype page, saved cases and the MDT report now show one answer: public.nfq_genotype_answer (genotype-answer-v4), frozen with each saved case; nfq_genotype_interpret no longer answers; rule versions are recorded in nfq_audit.rule_release. Outstanding: clinician acceptance |
| NFQ-026 | Genotype | Jurisdiction-aware drug reference context | Partial | PRs #226–#227: bounded five-regimen rule comparison and four legacy EU reference rows | Verify current regulator rules, safety sources, Orkambi gap and live production access |
| NFQ-027 | Intelligence | Source-link coverage and gaps | Partial | Vue live coverage; legacy dashboard | Coverage reconciles, classification/data completeness and action priority |
| NFQ-028 | Intelligence | Search trends and analytics reconciliation | Not migrated | trending_variants_weekly, search_history_log | Privacy-safe trends, denominator and reconciliation tests |
| NFQ-029 | Intelligence | Curation priority and triage queue | In progress | curation_priority_queue, research_gaps | Explainable priorities; separate missing data from scientific certainty. 2026-11-29: nfq_curation_worklist (members) and nfq_search_miss_decide (reviewers: mapped/dismissed with note, attributed) applied; Curation worklist panel in Helios queue lists open missed searches and most-searched unclassified variants with documentation gap score |
| NFQ-030 | Intelligence | Institutional and geographical analytics | Not migrated | institutions, geo_search_enriched | Consent minimization, institutional privacy and metric provenance |
| NFQ-031 | Reporting | Individual variant research brief | In progress | Legacy exportClinicalReport; current phase 2M-R | Deterministic current live nomenclature, dossier and cited sources |
| NFQ-032 | Reporting | Scientific research dossier and printable/PDF report | Partial | Legacy generateElitePDF | Reproducible reference metadata and approved report template. 2026-11-29: genotype MDT report printable to PDF with reporter identity, purpose and source list; single-variant dossier PDF still to do |
| NFQ-033 | Reporting | Research/ethics and IRB package export | Not migrated | Legacy export IRB | Authorized redacted, versioned and traceable package |
| NFQ-034 | Operations | Import/batch updates and schema validation | Not migrated | Legacy validation / batch import | Dry run, diff preview, independent approval and rollback |
| NFQ-035 | Operations | Offline queue and retry/replay | Not migrated | Legacy dbWrite and replay cache | Idempotent retries and no cached clinical identifiers |
| NFQ-036 | Operations | Researcher role provisioning and authorization | Staged only | 2026 role membership migration PR #40 | Production RLS, verified users and denied self-elevation tests |
| NFQ-037 | Operations | Background sync, watchers and alerts | Not migrated | scan-miss-queue and watch notifications | Server jobs, observability, opt-in notices and rate controls |
| NFQ-038 | Quality | Responsive UI, accessibility and collapsible lists | Partial | Modern Vue shell, PR #43 | Mobile/tablet/desktop, keyboard, reduced motion and no hidden controls |
| NFQ-039 | Application & identity | Spanish/English interface with stored language choice | Partial | Original toggleLanguage, _applyI18n, es dictionary (localStorage neumuacfq_lang); Vue is English only | Spanish default, English switch, choice persisted; navigation, dossier, genotype and report fully translated and reviewed by a Spanish-speaking clinician. 2026-11-29: dependency-free i18n layer (src/i18n), dictionaries enforced key- and placeholder-identical by test; stored choice, else browser language (es-* → Spanish); header and phone-menu switch; app shell, Genotype, interpretation, saved cases and MDT report translated; e2e language.spec. Remaining: variants, dossier, evidence, Helios, coverage, reports, governance, geography, sign-in |
| NFQ-040 | Genotype | Saved genotype cases and MDT report | In progress | Original pgpSaveCase, pgpLoadCase, generateMDTReport, genotype_assessments (0 rows, 2026-11-29) | Case saved with author and case code, no patient identifiers; MDT report reproduces the verdict and its sources; print/PDF verified. 2026-11-29: nfq_genotype_case_save/list/get/archive applied (members only; old open read rule closed; case codes restricted to 1-24 [A-Za-z0-9_-], refusals tested); saved-cases panel on /genotype; MDT report at /genotype/report prints to A4 PDF in either theme with reporter, role and the original six purposes. Verified label text only: original class-level ranges (unsourced) and Alyftrek dosing note (contradicted EU SmPC Table 1) not carried over. Outstanding: clinician acceptance |
| NFQ-041 | Curation | Variant notes and annotations | Not migrated | Original saveVariantNote, showAnnotationModal, variant_notes (0 rows) | Authenticated, attributable notes with visibility rules and audit; anonymous users cannot write |
| NFQ-042 | Classification | Alyftrek sweat-chloride response estimate by evidence tier | Not migrated | Original getSwClPrediction / renderSwClPrediction (SWCL_PREDICTIONS) | Decision required: restore only with cited source and scientific sign-off, or record explicit retirement |
| NFQ-043 | Variant detail | CFTR class lifecycle diagram and ETI evidence timeline | Not migrated | Original renderCFTRClassDiagram, renderETITimeline | Diagram marks the defect stage for each class; timeline built only from recorded evidence_links with study type and year |
| NFQ-044 | Helios | Helios scanner, monitor targets, health check and scheduled scans | In progress | Original heliosScanInternal/External, heliosScheduledScan, heliosPubMedSearch, heliosScanAlyftrekOpportunities, helios_monitor_targets (0 rows) | Server-side scans produce findings into the existing review queue; rate-limited external calls; no automatic data changes. 2026-11-29: verifier stage built — in-database NCBI fetch (pg_net: one esummary + one efetch per batch), cache nfq_reference.pubmed_records, per-reference verification_status (variant named in PubMed title/abstract or not), mandatory reviewer gate review_status (pending/accepted/rejected, audit nfq_audit.evidence_reviews) for every reference including bot-added ones; Helios Evidence review queue. Run on all 154 bot-era references: 55/55 PMIDs exist; variant named in 35 rows (11 variants), not named in 90, partial complex allele 5, non-PubMed 24. Outstanding: scheduled scanner for new studies |

## Non-negotiable migration practice

1. Every feature-development PR must cite one or more **NFQ-IDs**, update its status honestly, and preserve any dependent legacy capabilities. UI shells, staged SQL, and read-only browsing are never marked complete merely because they exist.
2. Every migrated scientific behavior requires matching old-system cases, a review of known discrepancies, live-data verification when possible, and visible source/version/uncertainty treatment.
3. Every authenticated write path requires server authorization, role attribution, conflict handling and an audit trail. Do not silently enable production write access.
4. Public pages must work without sign-in; the archived legacy entry remains a functional reference pending accepted replacement.
5. For long lists, use accessible progressive disclosure (explicit expand/collapse), sane paging and responsive containment, not nested hidden menus or unbounded card walls.
6. The CI parity safeguard enforces stable IDs and statuses so capabilities cannot disappear silently. A status change is evidence of progress only when its acceptance criterion passes.

## Next implementation sequence

- **2M-R:** deterministic real-data research brief export **NFQ-031** and continuity gate; no patient identifiers or clinical recommendations.
- **2M-S:** live read-only quality metadata and historical validation/conflict summaries implemented as partial **NFQ-009, NFQ-010, NFQ-020, NFQ-021**; independent scoring and immutable audit verification remain outstanding.
- **2M-T:** source-supported nomenclature/structured search parity **NFQ-004, NFQ-005**, resolving outstanding differential exceptions with review.
- **2M-U:** approved contributor submission and validation workflow **NFQ-018..023, NFQ-036** (requires deployed server-side authorization).
- **3L:** ClinVar ESummary on-demand retrieval with recorded-ID and CFTR gene verification, explicit external provenance, no classification reconciliation or local writes; browser CORS/live acceptance still required.
- **Later:** Helios, CFTR2/other external federation, condition-specific ClinVar reconciliation, genotype interpretation, batch import, offline replay, trend analytics, ethics reporting, and background monitors remain explicit open requirements. None are dropped.

## Working rules

Treat original references as historical source evidence, not proof a remote endpoint is currently functional. Record test reports and actual live state per feature; do not confuse database-recorded labels with independently adjudicated clinical facts.

## Phase 3M-A — exact notation identity guard

NFQ-004 remains **Partial**. Exact automatic dossier opening and search-result explanation now preserve the molecular namespace prefixes `p.` and `c.` rather than treating them as equivalent to each other or to a bare alias. This is an engineering safety correction, not HGVS validation or source-backed synonym equivalence. No production data, database permissions or legacy search engine changed. Scientific notation characterization, transcript version review and negative controls remain required before broader normalization or fuzzy lookup can be enabled.

## Phase 3M-B — scientific input boundary

NFQ-004 and NFQ-005 remain **Partial**. User-facing live discovery now rejects unsafe allele/phase and predicted or uncertain HGVS syntax with contextual guidance before querying Supabase, while retaining supported comma/semicolon OR worklists and literal transcript-version-qualified searches. This is deliberately **not** an HGVS parser, a conversion or a clinical equivalence decision. No synthetic production data, database write or authorization change. Scientific-review and real endpoint acceptance are outstanding.

## Phase 3N — source-attributed research comparison

NFQ-007, NFQ-009 and NFQ-011 remain **Partial**. A local recorded determination, local source summary and complete successfully fetched local reference metadata can be viewed side by side with an explicitly requested ClinVar ESummary. The source-level comparison never assesses clinical disagreement, concordance, strength of evidence or treatment eligibility. If ClinVar retrieval or local reference loading fails, no comparison is rendered. External live API/browser verification and scientific review remain required. No SQL, record mutations, synthetic research records or legacy index changes.

## Phase 4F-10A — pair-selection continuity and reference states

NFQ-024 remains **Partial**, NFQ-009 remains **Partial**, and NFQ-038 remains **Partial**. The two-record comparison preserves independent route selections, supports stable and shareable a/b record identifiers, and distinguishes references loading, no recorded links, unavailable service, and failed retrieval. Scientific limitations are available via accessible contextual help, while same-record comparison retains its visible homozygosity warning. No patient data, allelic-phase inference, scientific scoring, database changes or live-clinical validation are introduced. Production real-record and concurrent-request acceptance remain outstanding.

## Phase 4F-10B — read-only scientific brief export

NFQ-031 stays **In progress** and NFQ-032 stays **Not migrated**: the existing copy-to-clipboard plain-text brief remains available, and a reproducible, portable Markdown download now includes the selected recorded variant identity, scientific metadata, exact source record identifiers and available reference citation details. Both operations require successful complete reads of the selected variant, scientific fields and bounded reference list, with strict variant-ID parity. A failed or incomplete read produces no file. Export is not a PDF, clinical report, evidence-quality determination, patient-level record or validated clinical document. Browser downloads and production public-source acceptance remain to be verified.

## Phase 4F-10C — recorded-field provenance and dossier identity

NFQ-009, NFQ-010, NFQ-020 and NFQ-021 remain **Partial**. The scientific detail read now checks that a single correctly identified record was returned before displaying classifications or source fields. An absent record is distinguished from a still-loading profile; conflicting or malformed responses fail closed. Available and missing recorded metadata are inventoried without an evidence-quality score. The dossier retains its ClinVar-on-request, source links, validation/conflict details and research export, while placing contextual limitations behind accessible information disclosures. These safeguards do **not** independently validate classification, prove source completeness, establish immutable audit integrity or change production data.

## Phase 4F-10D — live record identity guard and migration guidance

NFQ-003, NFQ-004 and NFQ-007 remain **Partial**. Live variant list/detail decoding now rejects missing, noncanonical, unsafe, fractional and nonpositive record IDs before displaying scientific identity; the variant scientific dossier already performs its own strict ID/uniqueness check. Deterministic unit tests cover malformed and valid IDs and a failing malformed list response. The stale Phase 1A README was corrected to describe the current deployed Vue root and frozen legacy reference. No UI redesign, synthetic scientific data, database schema, permissions or write paths were introduced. Differential comparison against the archived legacy search, full live-record acceptance and broader functional parity remain outstanding. Passing isolated CI must not be reported as those acceptance gates.

## Phase 4F-10E — linked evidence identity consistency

NFQ-009 and NFQ-007 remain **Partial**. The public evidence decoder now rejects malformed/nonpositive evidence record IDs and malformed, noncanonical or unsafe linked variant IDs before surfacing trusted URLs or associated citations. Variant-scoped reads require a positive canonical decimal variant identifier, matching the dossier identity boundary; malformed selections cause no network request. Regression tests cover malformed evidence records, invalid selected IDs and valid scoped references. This phase does not evaluate actual evidence quality, scientific claims, external-source coverage, RLS, database contents or complete live scientific acceptance. No new data, backend permissions, writes or UI redesign.

## Phase 4F-10F — source-link authority consistency

NFQ-009 and NFQ-013 remain **Partial / Not migrated**, respectively. The existing evidence-link allowlist now rejects custom network ports, matching the already established external-reference classification boundary. Unit cases cover valid standard HTTPS DOI links, nonstandard ports, misleading subdomains, userinfo and plaintext URLs. This is link-origin input validation only, not verification of a publication's contents, DOI resolution, scientific authority, licensing or completeness of external federation. No UI, database, patient data, permission or write changes. Browser/live evidence access and full legacy parity are separate acceptance gates.

## Phase 4F-10G — CFTR2 recorded-link hostname parity

NFQ-009 stays **Partial** and NFQ-012 stays **Not migrated**. The recorded evidence-link decoder now accepts both `cftr2.org` and `www.cftr2.org` with standard HTTPS, consistent with the pre-existing CFTR2 reference classifier. This restores visibility for legitimately stored links using the `www` host, while rejecting lookalike hosts and custom ports. Unit cases cover both allowed origins and denied lookalikes. A recorded link does not confirm CFTR2 page content, external scientific identity, licence, currency or a functional federation. No URL synthesis, user-interface redesign, database changes or clinical inference. Production-record and browser acceptance still outstanding.

## Phase 4F-10H — evidence collection integrity

NFQ-009 stays **Partial** and NFQ-038 stays **Partial**. The public evidence read now rejects duplicate source-record identifiers in a returned collection and rejects an overlarge paginated response instead of silently slicing malformed results. The existing 30-item page plus one sentinel, 200-record full-view cap and valid pagination behavior remain unchanged. Focused tests verify duplicate rejection for both register and variant views, overflow refusal and proper has-more behavior. This does not prove source freshness, scientific reliability, completeness across unknown server omissions, or live production acceptance. No UI, clinical interpretation, writes, schema or permissions changed.

## Phase 4F-10I — evidence retrieval state consistency

NFQ-009 and NFQ-038 remain **Partial**. A successful HTTP response that contains malformed/unreadable JSON now fails as a schema mismatch rather than passing through an unspecified parse exception; a genuinely empty JSON array remains a successful empty collection. Reads aborted after the HTTP response are not misrepresented as successful empty evidence. Unit tests distinguish malformed, truly empty and cancelled reads. No backend schema, data, clinical assessment, authentication, production write or visual design changes. Live deployed acceptance and full legacy evidence parity remain outstanding.

## Phase 4F-10J — paginated variant-scoped evidence browsing

NFQ-009 and NFQ-038 remain **Partial**. The public Evidence workspace now uses bounded 30+1 pagination for a selected variant, allowing researchers to browse more than 200 recorded references without an erroneous whole-view failure. Each scoped page checks linked variant identity, duplicate reference IDs and response bounds. The existing `forVariant` complete-read contract and 201 sentinel **remain unchanged** for research exports and other workflows that must not silently omit references. Browser and deployed real-data acceptance remain outstanding, including navigation and empty/error states. No database, authorization, scientific classification or UI design-system change.

## Phase 4F-10K — live scoped-evidence navigation acceptance coverage

NFQ-009 and NFQ-038 remain **Partial**. The optional, explicitly opted-in deployed public read-only acceptance suite now checks that variant-scoped Evidence has a usable first-page state and preserved return-to-dossier navigation. When the actual selected record has a next page, the test advances and returns, checking truthful page navigation without manufacturing reference rows. When no next page exists, it does not assert one. This is added test coverage, **not** a claim that the deployed live workflow has been successfully executed or scientifically validated. No frontend research behavior, clinical rules, production data, backend access or UI design changed.

## Phase 4F-11C — matched-identifier explanations

NFQ-004–006 remain **Partial / pending** according to their existing register statuses. The existing explicit comma/semicolon OR search now explains **which entered identifier** matched each displayed variant result, using only the row's actual recorded name, protein, cDNA, or alias. This is presentation of a current returned record, not a claim that every query term has been exhaustively assessed across the catalog. Search is still server paginated; do not infer global misses, genotype, cis/trans phase, or scientific equivalence. No changes to database reads, automatic exact selection, production records, patient data or visual composition. Original whitespace compound parsing and per-term complete hit/miss evaluation remain separately scoped for scientific and real-data acceptance.

## Phase 4F-11D — opt-in real-record search acceptance

NFQ-003–006 remain at their previous partial/pending statuses. The opt-in deployed read-only Playwright suite now checks the existing comma-separated multi-term query `1001+11C/T, R117H`: visible results must provide field-specific recorded match reasons, keep their identifiers literal, and avoid horizontal overflow at configured mobile/desktop viewports. The test makes **no claim about absent terms** because results are paginated and no whole-catalog completeness search is performed. Original eponymic and positional normalization, space-delimited compound inference, and ambiguity explanations are still pending. This commit adds acceptance coverage only; no service behavior, user interface, database permission, synthetic production data or scientific conclusions change. A successful routine CI run does not substitute for an explicitly opted-in deployment test.

## Phase 4F-11E — legacy positional and informal discovery leads

NFQ-003–006 remain incomplete where already marked Partial / Not migrated. The frozen original `normaliseQueryWithSteps` near L13200 contains positional and informal shortcuts. A small curated subset is now visible as **historical, unverified search leads** (e.g. position `508` → `F508del`) rather than automatic normalization, guaranteed synonymy or dossier selection. Hints are purely local display, and do not rewrite search input, alter backend queries, make clinical assertions, or create record identity. An exact recorded match still requires the database's existing verification path. The historical mappings require scientific/curator review before stronger semantic integration. No patient data, production writes, permissions or layout redesign.

## Phase 4F-11F — provenance classification for future curated synonyms

NFQ-003–006 remain incomplete. A pure read-only domain function differentiates exact recorded names/aliases, multiple records sharing a textual alias, and unverified historical search hints. Candidate IDs are explicitly limited to supplied visible-page records. No curator has verified a historical alias, and this is **not** a synonym database, authority mapping, full-catalog completeness check, or auto-selection mechanism. Independent source records, review evidence, curator decisions, access-control rules and audit history are required before any mapping is promoted. No production search/UI changes or database writes. This branch builds on 11E and should only be merged after that dependency.

## Phase 4F-11G — source-attributed synonym review contract

NFQ-003–006 remain incomplete. A pure domain contract models proposed, under-review, approved and rejected alias relations with canonical recorded ID, source URI/label, submitter and reviewer decision provenance. Approval status requires reviewer attribution, timestamp and rationale. This is a **schema-level readiness step only**: no persistence, authorization/RLS, scientific source verification, user-facing curation, automatic alias promotion or clinical equivalence has been implemented. These require owner-reviewed database design, immutable audit, concurrency checks and expert review before production write paths.

## Phase 4F-11H — review decisions and audit sequencing (design only)

NFQ-003–006 and curation functions remain incomplete. A pure deterministic model now checks proposal-to-review-to-decision transitions, requires distinct submitter and final reviewer, requires an attributed dated rationale, and checks the continuity of an in-memory audit event sequence. It provides **no authenticated server enforcement, durable append-only event storage, permission matrix, RLS policy, clinical alias equivalence, automatic alias promotion or production write UI**. Treat this as engineering contract/test scaffolding; the next phase requires owner-reviewed Supabase schema and access-governance decisions. Do not represent these client-side rules as security controls.

## Phase 4F-12H — archived capability recovery review

NFQ-010, 018–023, 028–029, 031–038 are **not declared complete**. The source-traced inventory in `docs/architecture/PHASE-4F-12H-LEGACY-CAPABILITY-RECOVERY.md` reveals that the original Helios includes claim/release, discussion polling, feedback calibration, deferred/superseded triage, contradiction/drift scans, monitor targets, alerting, scan history, validation queues, audit exports and governed decision variants beyond the modern Vue shell and read contracts. It additionally catalogs distinctive functional-class diagrams, timelines, QR, bookmarks, batch lookup, nomenclature audit, gap/reach analysis, command centre, disputes and clinical/ethics exports. They remain explicit recovery or reviewed-retirement decisions. No clinical validation, server access, migration or live parity is implied.

## Phase 4F-12R — browser-local saved research worklists

**NFQ-007 and NFQ-038 remain Partial; V04 remains partially recovered, not complete.** The legacy saved-variant capability (original functions `getBookmarks`, `toggleBookmark`, `openBookmarkPanel`, `exportBookmarkedVariants`) is now represented by an in-Variants local worklist of canonical source IDs, with reopen/removal and CSV export of IDs/routes. Historical browser bookmarks are not automatically imported; scientific metadata is never stored or exported as a potentially stale dossier. Production real-record acceptance, cross-device behavior and full original rich-CSV parity remain outstanding. See `docs/plans/PHASE-4F-12R-SAVED-VARIANTS.md`. No server/database/geographic-activity changes.

## Phase 4F-12S — portable variant identity references

**NFQ-007 and NFQ-038 remain Partial; V02 and V04 remain Partial.** The modern Variants worklist now exports canonical absolute record URLs alongside safe numeric identifiers, and an opened, fully retrieved source record offers Copy link. It strips the browsing/search context and performs no geographic activity recording. This restores a portion of the original QR/share and bookmark portability functionality but **does not generate QR codes** or reproduce the original richer scientific CSV. Production share/clipboard acceptance and long-term link accuracy remain to be verified. See `docs/plans/PHASE-4F-12S-PORTABLE-VARIANT-REFERENCES.md`.

## Phases 4F-12W–12X — two-record research workflow continuity

**NFQ-024 remains Partial, NFQ-031 In progress, NFQ-032 Not migrated.** Phase 12W offers a privacy-minimal share link for two successfully retrieved recorded variants; Phase 12X provides an optional deterministic Markdown download once both variants **and both bounded, complete reference collections** are successfully loaded. The exported fields are research identifiers, recorded nomenclature, recorded link metadata and reference URLs only, not patient genotypes, clinical recommendations, evidence-quality scoring, interpretation of allelic phase, or a PDF clinical report. Database access/permissions and Geographic Atlas recording remain unchanged. Browser/live-record scientific acceptance and full legacy parity are outstanding. See `docs/plans/PHASE-4F-12W-PORTABLE-COMPARISON.md` and `docs/plans/PHASE-4F-12X-TWO-RECORD-EXPORT.md`.

## Phase 4F-12Y — source-name documentation follow-up

**NFQ-027 remains Partial and NFQ-029 remains Not migrated.** A new Research coverage filter isolates variants with one or more recorded references whose `source` metadata is missing, using a complete retrieved catalog and verifying that grouped source counts reconcile to linked references. It is **not** an expert priority queue, an assertion of missing published research or an evidence-quality assessment. No demographic/geographic activity is recorded, no scientific label changed, and the database is untouched. See `docs/plans/PHASE-4F-12Y-UNNAMED-SOURCE-WORKLIST.md`. Real source-curation acceptance remains outstanding.

## Phase 4F-12Z — filtered documentation CSV

**NFQ-027 remains Partial and NFQ-029 remains Not migrated.** The Research coverage workspace can now export a bounded CSV of *all currently filtered* recorded variants from a completely retrieved accessible catalog, including counts of recorded reference links and those with no recorded source name. Its purpose is documentation follow-up, not scientific quality, clinical priority, patient research or a whole-literature inventory. It performs no additional queries or writes. Formula-safe CSV escaping and source/count-integrity validation are tested; real-record download acceptance remains outstanding. See `docs/plans/PHASE-4F-12Z-DOCUMENTATION-EXPORT.md`.

## Phases 4F-13A–13B — recorded research history chronology

**NFQ-021 remains Partial; authorized curation/audit remains unimplemented.** The existing, redacted validation and conflict metadata can now be presented as a newest-first recorded timeline: validation, detection and recorded resolution moments are distinct, and undated records are visibly separated. Ill-formed dates, mismatched IDs, duplicate events and impossible detection/resolution ordering fail closed. This is *not* independent audit integrity, scientific validation, a clinical decision or reviewer attribution. Public table access governance and real-record chronology acceptance remain outstanding. See `docs/plans/PHASE-4F-13A-RECORDED-CHRONOLOGY-CONTRACT.md` and `docs/plans/PHASE-4F-13B-VARIANT-REVIEW-TIMELINE.md`.

## Phases 14H11–14H18 — five-modulator restoration and acceptance boundaries

**NFQ-014/015/024/026/038 remain Partial.** The original five-modulator identities, ETI/Alyftrek variant responses, Class I exceptional subtypes, reference register, exact research pair-rule comparisons and accessible navigation have modern implementations. PRs #222–#229 carry source implementations, regression tests and documentation.

**NFQ-025 remains Not migrated:** comparing two recorded variants does not establish patient genotype phase, clinical interpretation, treatment eligibility, or personalized dosing. The original's intended-use/authority decisions cannot be declared accepted by a pair-rule match.

**NFQ-018/019/022/023 remain Not migrated/Staged:** downloading a review brief and opening references is not scientific validation submission, Helios authorization or signed approval.

**NFQ-015 cannot be marked Complete** while record-level scientific citation provenance, independent review, real production/browser acceptance, and legacy parity across all original therapy functions remain incomplete. Historical EU rule rows are not current SmPC/regulator evidence. The original contains Orkambi genotype logic without a matching drug-jurisdiction row.

**NFQ-038 cannot be marked Complete** until desktop/mobile visual acceptance at fq.neumact.org, real-data error/retry/reveal workflows, and clinician sign-off have been demonstrated.

## Phase 14H151 — numeric batch identity and bounded result disclosure

**NFQ-003 and NFQ-004 remain Partial; NFQ-038 remains Partial.** Following
14H149, the batch-identifier parser now accepts canonical one-digit positive
record IDs such as `1` (which the existing GET-only source already supports),
without treating zero, leading-zero or overlong numeric text as a verified
record identity. Multiple lookup outcomes are progressively disclosed in
12-result increments, without a nested batch scrollbar; all successfully
resolved rows remain available in the export. This improves original batch
lookup parity and 320px+ usability, but **does not** confer clinical validation,
comprehensive nomenclature/alias equivalence, scientific truth of recorded
fields, live-source acceptance, authenticated write permission or complete
legacy parity. See
`apps/clinical-web/docs/14H151-batch-identity-result-continuity.md`.
No patient data, scientific logic, original frozen HTML, Supabase privileges,
backend, other systems or production records change.

## Phase 14H152 — saved-worklist current recorded-metadata export

**NFQ-007 and NFQ-038 remain Partial; V04 remains Partial.** Following
4F-12R/12S saved-ID portability, an optional, explicit GET-only action now
re-reads up to 40 saved variant identities from the current authorized catalog
and generates a local CSV of **recorded** names, protein/cDNA notation,
class/subtype, separate ETI/Alyftrek fields, validation-entry counts, direct
record references and export time. Any stale, unavailable, malformed or
mismatched source blocks the *entire* current-record CSV. The simpler portable
links export remains available independently, even without catalog access.
This restores part of the archived richer bookmarks export without persisting
stale scientific facts or claiming validation, source completeness, clinical
response, research audit, production acceptance, or full migration parity.
See `apps/clinical-web/docs/14H152-current-saved-research-export.md`.
No role/permission, backend, Supabase, scientific classification, historical
original, neumDESK, clinical patient data, or production release change.

## Phase 14H153 — original premium blue control coherence

**NFQ-002/003/004/015/038 remain Partial; NFQ-030 remains Not migrated.**
The screenshot-driven 14H153 visual and interaction pass restores the original
navy/slate/electric blue and restrained cyan hierarchy documented in
`apps/clinical-web/src/original-signature.css`, not a flat blue wash or
accidental green text in navigation/Geography. Search uses one actual focus
shell; five-therapy source controls and ETI/Alyftrek response chips regain
balanced compact hierarchy; existing recorded outcomes and genotype rules are
untouched. Five research filter fields retain their live source semantics in
an accessible guided horizontal panel. Geography's map, region picker and
collapsible alphabetical index now share one selected region; coverage is a
different setting, never an implied search-activity data source. Workspace
launcher search, option text and controls are legible across Daylight/Midnight.
Screenshots and contracts: `apps/clinical-web/docs/14H153-original-blue-premium-control-parity.md`.
**No clinical/real-source visual acceptance is claimed solely from CI**;
independent browser inspection and clinician sign-off remain outstanding.
No role/permission, scientific logic, patient data, database, backend,
`index.1.html` or neumDESK change.

## Phase 14H154 — geographic atlas removes redundant index

**NFQ-030 remains Not migrated.** The previous Region index (19 separate buttons,
expanded below the map) was removed as redundant with the same 19 boundaries
on the keyboard-accessible map and native alphabetical region picker. Both
remaining controls update one `selected` state and the original detail panel,
including clear/reset and Spain/International scope behavior. Region data,
research disclaimers, individual-location privacy boundaries, Daylight/Midnight
visual styling and the archived original are unchanged. The index is
**absent**, not merely collapsed, and must not be reintroduced as a third
parallel navigation method. See
`apps/clinical-web/docs/14H154-geography-remove-region-index.md`.
No aggregate regional activity data is fabricated or claimed. Production
acceptance requires verifying the independently hosted public domain.

## Phase 14H155 — in-map discovery and keyboard region navigation

**NFQ-030 remains Not migrated.** After removing the redundant alphabetical
Region index in 14H154, the existing map's context line temporarily shows
the real administrative name of a hovered/focused boundary, without new cards,
height jumps, metadata or inferred research data. Roving `tabindex` provides
one map entry; arrow keys, Home/End, Enter/Space and Escape support navigation,
selection and clearing. The original alphabetical picker continues to share
the same `selected` region state, and the existing detailed administrative
scope/privacy caveats remain. The preview is not a scientific activity metric,
patient locator, clinical provenance or assertion of international data.
See `apps/clinical-web/docs/14H155-map-discovery-keyboard.md`.
UI tests do not establish live production acceptance. No backend, Supabase,
scientific therapy logic, clinician role, patient data or frozen legacy change.

## Phase 14H156 — supported Spain atlas only

**NFQ-030 remains Not migrated.** The International Scope selector exposed no
published data, map coverage, verified research workflow or analytics.
The option and its empty globe placeholder have been **removed from the UI
and its component state**. Geography now exposes only the actual Spain
administrative-boundary atlas with 19 boundaries, existing accessible map
and alphabetical native picker, focused arrow-key navigation, selected-region
details, and explicit caveats against inferring geographic searches, patient
locations or institutional attribution. Nothing is staged or fabricated.
The old source-function parity deficit is unchanged. See
`apps/clinical-web/docs/14H156-supported-spain-atlas-only.md`.
No scientific prediction, backend, authorization, Supabase, original archived
HTML, neumDESK or production clinical data change.

## Phase 14H157 — contextual variant geography shortcut

**NFQ-030 remains Not migrated; NFQ-038 remains Partial.** Verified variant
dossiers now offer a small globe control opening source-identity-specific
geographic context without leaving the dossier. Because the public atlas has
only Spain administrative boundaries and no independently verified variant-
linked geographic dataset, the popover explicitly reports unavailable data,
not a distribution, frequency, patient location or clinical outcome. Its
optional atlas shortcut forwards only a canonical recorded ID via the hash
router; no source write, implied patient aggregate or role change is made.
See `apps/clinical-web/docs/14H157-variant-geography-shortcut.md`.
Phase 14H158 handles linked-context presentation in the atlas.

## Phase 14H158 — compact atlas with verified variant context

**NFQ-030 remains Not migrated; NFQ-038 remains Partial.** An optional
canonical `variant` ID from the 14H157 dossier globe is displayed as
source-identity context in a compact Geography heading. A record name appears
only after a fresh, identity-matching authorized read; if unavailable,
`Variant #ID` is used without inferring any clinical, regional, patient,
search, geographic frequency or affiliation data. The note explicitly states
that no variant-specific geographic data are published, and offers a return
link to the precise dossier. Default atlas visits remain neutral. The
Geography-only top margins and map-heading controls are compacted so the
actual Spain boundary map appears earlier, without changing any of the 19
regions, the keyboard navigation or the existing administrative privacy
explanations. See `apps/clinical-web/docs/14H158-atlas-header-context.md`.
No new scientific dataset, therapy response computation, database write,
authorization or frozen original change. CI is not live-domain acceptance.

## Phase 14H159 — original source provenance and dual-reference guard

The user's 16 November 2026 upload `index (86).html` is explicitly the
**user-designated original source reference** (40,175 lines, SHA-256
`5c7dce0258cf2ba4191c9eff0781ee3d02886b9e026b078e1fb51601f42fe9c5`).
It differs from this repository's archived `index.1.html` (40,934 lines,
Git blob `c18221fb6baf47782318ca3685b94b088c359a66`).
Source/dossier parity must now be assessed against the user-designated upload,
with the archived snapshot retained as a distinct additional revision.
Neither HTML file is the current Vue application, and neither is a clinically
validated replacement. **All NFQ statuses remain unchanged** at this source-
provenance checkpoint. In particular, the uploaded original has variant-aware
geographic search, gnomAD population frequency, geographical atlas and
Helios-demand routines that exceed the current Vue boundary-only atlas;
these require separate actual-data and privacy acceptance rather than
speculative re-enablement. See
`docs/architecture/USER-ORIGINAL-SOURCE-PROVENANCE-2026-11-16.md`.

## Phase 14H160 — evidence-safe gnomAD reference foundation

The uploaded original (lines 8188–8459) includes public gnomAD queries,
a per-population frequency display and browser-side `population_frequency`
updates. The original also mixes ancestry groups with geographic narrative,
which is **not** an accepted geographic research data source.

**NFQ-013 remains Not migrated.** A tested **pure-domain and opt-in read-only
adapter** now validates exact GRCh38 chr7 genomic allele identifiers, uses
parameterized official gnomAD v4 GraphQL query syntax, rejects inconsistent
variant IDs/assembly/counts/AF and separates exomes from genomes, with
explicit missing/error states. It is **not yet mounted into the Vue dossier**
because the verified clinical catalog does not expose an independently
approved variant-to-genomic-coordinate mapping. No geospatial or patient
inference, automatic ACMG BA1/PM2 classification, background fetch,
Supabase PATCH, application permissions, archived original or production
record is changed.

Mapping of original line anchors to NFQ domains is in
`docs/architecture/USER-ORIGINAL-FUNCTIONAL-CROSSWALK.json` and
`docs/architecture/14H160-GNOMAD-REFERENCE-RECOVERY.md`.
NFQ-030 remains Not migrated; the current Spain administrative atlas
must not be labeled variant-prevalence or hospital-search analytics.
