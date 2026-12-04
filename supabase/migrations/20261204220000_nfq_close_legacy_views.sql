-- Legacy views and search function from before the rebuild. Nothing in the app uses them (no
-- request in the API logs for 24 h; no reference in the repository), and they expose the legacy
-- free-text ETI recommendation, which contradicts the FDA label for 251 variants (for example
-- "Not applicable - variant not CF-causing" for variants listed as ETI-responsive in Table 6).
-- The genotype answer never reads that field. Closed to the API; not dropped.
revoke select on public.clinician_view, public.clinical_variants, public.class_i_variants_report from anon, authenticated;
revoke execute on function public.search_variant_by_name from public, anon, authenticated;
