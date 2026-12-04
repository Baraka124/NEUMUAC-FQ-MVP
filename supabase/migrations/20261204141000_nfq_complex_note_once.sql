-- The complex-allele note belongs to the genotype, not to every cell: the page and the PDF show it
-- once (alleles[].complex and phaseNote). Each cell keeps only its own label flag.
do $$
declare src text;
begin
  src := pg_get_functiondef('public.nfq_genotype_answer(bigint,bigint)'::regprocedure);
  src := replace(src, '''flag'', nullif(concat_ws('' '', eu_flag, complex_note), '''')', '''flag'', eu_flag');
  src := replace(src, '''flag'', nullif(concat_ws('' '', k_eu_flag, complex_note), '''')', '''flag'', k_eu_flag');
  src := replace(src, '''flag'', complex_note', '''flag'', null::text');
  if position('complex_note)' in src) > 0 or position('''flag'', complex_note' in src) > 0 then raise exception 'complex note patch did not apply'; end if;
  execute src;
end $$;
