-- NFQ-040 part 2: cases are reached only through the nfq_genotype_case_* functions.
-- The old read rule let every signed-in user read every case; it now matches nothing,
-- and direct inserts are refused. Nothing is dropped.
alter policy auth_read_assessments on public.genotype_assessments using (false);
alter policy auth_insert_assessments on public.genotype_assessments with check (false);
