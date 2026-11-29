-- Verify catalogue determinations against the official CFTR2 list (release 2026-01-30).
-- Result on 2026-11-29: all 2,092 CFTR2 variants present with identical determinations;
-- 80 catalogue variants are not in CFTR2 (added 10-13 Feb 2026, no recorded source),
-- 73 of them carry "CF-causing". No determination is changed here: provenance is
-- recorded so the UI labels CFTR2 only where CFTR2 is the source, and curators get a list.

-- CFTR2's file carries a trailing non-breaking space on one legacy name.
update nfq_reference.cftr2_variant_list
   set legacy_name = btrim(legacy_name, E'  \t')
 where legacy_name <> btrim(legacy_name, E'  \t');

create or replace view nfq_reference.cftr2_catalogue_check as
select v.id variant_id, v.legacy_name, v.final_determination catalogue_determination,
       c.determination cftr2_determination, c.release cftr2_release, c.alleles cftr2_alleles,
       v.clinvar_significance, v.clinvar_stars,
       case when c.legacy_name is null then 'not_in_cftr2'
            when c.determination = v.final_determination then 'matches_official'
            else 'differs_from_official' end as status
  from public.variants v
  left join nfq_reference.cftr2_variant_list c
    on c.release = (select max(release) from nfq_reference.cftr2_variant_list)
   and c.legacy_name = btrim(coalesce(v.cftr2_legacy_name, v.legacy_name), E'  \t');

update public.variants v
   set field_provenance = coalesce(v.field_provenance, '{}'::jsonb) || jsonb_build_object('cftr2', jsonb_build_object(
         'status', k.status, 'release', k.cftr2_release, 'official_determination', k.cftr2_determination,
         'source', 'CFTR2 variant list ' || coalesce(k.cftr2_release::text, '(not listed)'), 'verified_at', now()))
  from nfq_reference.cftr2_catalogue_check k
 where k.variant_id = v.id;
