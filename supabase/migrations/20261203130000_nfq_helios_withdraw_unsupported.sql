-- Helios: withdraw 18 legacy bot suggestions (April-May 2026 HelixBot runs) that official
-- sources do not support. Approved by B (product owner) on 2026-12-03. The catalogue is not
-- changed; each finding keeps its history and gets the source that contradicts it.
-- Sources checked 2026-12-03: Burgel PR et al. eClinicalMedicine 2025;88:103476 Tables 3-4
-- (held as nfq_reference.burgel_2025_class_i); FDA Trikafta PI Table 6 rev. 03/2026 (held as
-- nfq_reference.fda_trikafta_table6, and re-read from the label for the four names below);
-- CFTR2 30 Jan 2026.
with w(id, reason) as (values
  (116, 'Burgel 2025 Table 4 lists 2622+2T>C as an exceptional class I variant with no ETI data; "unknown" is the supported value.'),
  (190, 'Burgel 2025 Table 4 lists 3600+2T>C as an exceptional class I variant with no ETI data; "unknown" is the supported value.'),
  (249, 'Burgel 2025 Table 4 lists 4375_4376insCTGT as an exceptional class I variant with no ETI data; "unknown" is the supported value.'),
  (255, 'Burgel 2025 Table 4 lists 4482del as an exceptional class I variant with no ETI data; "unknown" is the supported value.'),
  (281, 'Burgel 2025 Table 4 lists 622+1G>T as an exceptional class I variant with no ETI data; "unknown" is the supported value.'),
  (343, 'Burgel 2025 Table 4 lists c.3368-2dup as an exceptional class I variant with no ETI data; "unknown" is the supported value.'),
  (56,  '1716+18672A->G is a deep intronic variant, not a canonical class I change, and is not in Burgel 2025; CFTR2 gives no interpretation. No official source supports "non responsive".'),
  (828, 'N1303K is listed in FDA Trikafta Table 6 (in vitro data, rev. 03/2026). The claim that the FDA confirms it non-responsive is false.'),
  (869, '1898+3A->G is not listed in FDA Trikafta Table 6 (rev. 03/2026). The claim that it is FDA-approved for Trikafta is false.'),
  (870, '3120+1G->A is not listed in FDA Trikafta Table 6 (rev. 03/2026) and is a true class I variant in Burgel 2025 Table 3. The claim that it is FDA-approved for Trikafta is false.'),
  (871, '711+3A->G is not listed in FDA Trikafta Table 6 (rev. 03/2026); it is named in the Kalydeco/Symkevi texts, not Trikafta. The claim that it is FDA-approved for Trikafta is false.'),
  (839, '125G/C is "Non CF-causing" in CFTR2 (30 Jan 2026); a modulator response does not apply to a variant that does not cause CF.'),
  (840, '1716G/A is "Non CF-causing" in CFTR2 (30 Jan 2026); a modulator response does not apply to a variant that does not cause CF.'),
  (846, 'G576A is "Non CF-causing" in CFTR2 (30 Jan 2026); a modulator response does not apply to a variant that does not cause CF.'),
  (847, 'G576A;R668C is "Non CF-causing" in CFTR2 (30 Jan 2026); a modulator response does not apply to a variant that does not cause CF.'),
  (855, 'M470V is "Non CF-causing" in CFTR2 (30 Jan 2026); a modulator response does not apply to a variant that does not cause CF.'),
  (865, 'T854T is "Non CF-causing" in CFTR2 (30 Jan 2026); a modulator response does not apply to a variant that does not cause CF.'),
  (866, 'V470M is "Non CF-causing" in CFTR2 (30 Jan 2026); a modulator response does not apply to a variant that does not cause CF.'))
update public.helios_pending_review h
   set status = 'superseded', reviewed_at = now(), reviewed_by = 'Official-source verification',
       reviewer_note = 'Withdrawn: ' || w.reason, updated_at = now()
  from w where h.id = w.id and h.status = 'pending';
