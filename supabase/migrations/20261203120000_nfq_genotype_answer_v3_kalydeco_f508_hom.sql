-- FDA Kalydeco Table 3 (rev. 03/2026) does not list F508del (checked 2026-12-03), so an
-- F508del homozygous genotype is outside the US monotherapy label rather than "check".
do $$
declare src text;
begin
  src := pg_get_functiondef('public.nfq_genotype_answer(bigint,bigint)'::regprocedure);
  src := replace(src, $o$  else k_us := 'check'; k_us_basis := 'Label Table 3 lists further ivacaftor-responsive mutations that this platform does not hold: check the label.'; end if;$o$,
    $n$  elsif f508n = 2 then k_us := 'not_eligible'; k_us_basis := 'Both alleles are F508del, which is not listed in label Table 3 (revision 03/2026).';
  else k_us := 'check'; k_us_basis := 'Label Table 3 lists further ivacaftor-responsive mutations that this platform does not hold: check the label.'; end if;$n$);
  if position('which is not listed in label Table 3' in src) = 0 then raise exception 'patch did not apply'; end if;
  execute src;
end $$;
