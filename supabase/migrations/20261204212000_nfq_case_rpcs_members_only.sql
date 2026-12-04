-- Saved-case functions are for signed-in research members. They already returned nothing to an
-- anonymous caller (no member role), but anonymous callers should not reach them at all.
revoke execute on function public.nfq_genotype_case_save(bigint, bigint, text, text) from public, anon;
revoke execute on function public.nfq_genotype_case_list(integer) from public, anon;
revoke execute on function public.nfq_genotype_case_get(bigint) from public, anon;
revoke execute on function public.nfq_genotype_case_archive(bigint) from public, anon;
grant execute on function public.nfq_genotype_case_save(bigint, bigint, text, text) to authenticated;
grant execute on function public.nfq_genotype_case_list(integer) to authenticated;
grant execute on function public.nfq_genotype_case_get(bigint) to authenticated;
grant execute on function public.nfq_genotype_case_archive(bigint) to authenticated;
