-- c.120del23 (catalogue id 2830): the legacy name counts from the first base of the CFTR mRNA
-- (GenBank M28668), where the ATG start codon is nucleotides 133-135. The deletion removes
-- nucleotides 120-142, including the start codon (Ramalho et al. 2009, PMC2793277).
-- Legacy 133 = c.1, so 120 → c.-13 and 142 → c.10: HGVS c.-13_10del. The protein consequence is
-- loss of the start codon (shorter isoforms from internal methionines): p.Met1?.
-- The catalogue had read the legacy name as HGVS (c.120_142del23) and carried an unrelated
-- protein name (p.Phe580del), which also made a search for "F580del" land on this record.
-- Class VI is kept: it matches the literature.
update public.variants
   set cdna_name = 'c.-13_10del', protein_name = 'p.Met1?'
 where id = 2830 and legacy_name = 'c.120del23' and protein_name = 'p.Phe580del';

refresh materialized view nfq_reference.variant_name_index;

update public.helios_pending_review
   set status = 'approved', reviewed_by = 'Official-source verification', reviewed_at = now(),
       reviewer_note = 'Corrected to c.-13_10del / p.Met1? from Ramalho et al. 2009 (PMC2793277): legacy nucleotides 120-142, start codon at 133-135.'
 where id = 671 and variant_id = 2830 and status = 'pending';
