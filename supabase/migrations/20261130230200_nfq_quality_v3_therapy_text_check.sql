-- Quality v3: also flag Table 6 variants whose ETI recommendation says "not CF-causing" while
-- CFTR2 does not (251 at introduction; bot drafts exist for each).
do $$
declare d text := pg_get_functiondef('nfq_audit.quality_compute'::regproc);
begin
  d := replace(d, $q$    union all
    select 'fda_tier_not_on_label'$q$, $q$    union all
    select 'fda_listed_called_not_causing', 'On FDA Trikafta Table 6, but the ETI recommendation says "not CF-causing" while CFTR2 does not', v.id, v.legacy_name
      from public.variants v join t6 on t6.variant_id = v.id
      left join nfq_reference.cftr2_variant_list c2 on c2.legacy_name = btrim(coalesce(v.cftr2_legacy_name, v.legacy_name))
       and c2.release = (select max(snapshot_date) from nfq_reference.source_snapshots where source = 'cftr2')
     where v.eti_recommendation = 'Not applicable - variant not CF-causing' and coalesce(c2.determination, '') <> 'Non CF-causing'
    union all
    select 'fda_tier_not_on_label'$q$);
  if position('fda_listed_called_not_causing' in d) = 0 then raise exception 'quality_compute patch did not apply'; end if;
  execute d;
end $$;
select nfq_audit.quality_compute();
