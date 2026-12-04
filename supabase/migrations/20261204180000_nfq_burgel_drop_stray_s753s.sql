-- Approved by B (2026-12-04): the standalone "S753S" row was a parse artefact of
-- the complex allele 2380_2387del;S753S (Burgel 2025, Table 3), which now has its own row.
do $$
declare n int;
begin
  delete from nfq_reference.burgel_2025_class_i where name = 'S753S' and variant_id = 2667;
  get diagnostics n = row_count;
  if n > 1 then raise exception 'expected at most 1 stray S753S row, deleted %', n; end if;
end $$;
