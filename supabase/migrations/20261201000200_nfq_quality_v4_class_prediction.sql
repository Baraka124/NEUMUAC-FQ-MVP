-- Quality v4: the "no class" check now says the genotype answer predicts the class where it can,
-- and a new check counts CF-causing variants whose class can neither be read nor predicted.
do $$
declare d text := pg_get_functiondef('nfq_audit.quality_compute'::regproc);
begin
  d := replace(d, $q$'CF-causing in CFTR2 but no CFTR class: the EU modulator rule cannot be applied'$q$,
                  $q$'CF-causing in CFTR2 but no CFTR class recorded (the genotype answer predicts class I or not from the change where it can)'$q$);
  d := replace(d, $q$     where c2.determination = 'CF-causing' and nullif(btrim(coalesce(v.cftr_class, '')), '') is null)$q$,
                  $q$     where c2.determination = 'CF-causing' and nullif(btrim(coalesce(v.cftr_class, '')), '') is null
    union all
    select 'causing_class_unpredictable', 'CF-causing in CFTR2, no class recorded and none predictable from the change: the EU modulator rule cannot be applied', v.id, v.legacy_name
      from public.variants v join nfq_reference.cftr2_variant_list c2 on c2.legacy_name = btrim(coalesce(v.cftr2_legacy_name, v.legacy_name))
       and c2.release = (select max(snapshot_date) from nfq_reference.source_snapshots where source = 'cftr2')
     where c2.determination = 'CF-causing' and nullif(btrim(coalesce(v.cftr_class, '')), '') is null
       and nfq_reference.null_prediction(v.cdna_name, v.protein_name)->>'category' = 'undetermined')$q$);
  if position('causing_class_unpredictable' in d) = 0 then raise exception 'quality_compute patch did not apply'; end if;
  execute d;
end $$;
select nfq_audit.quality_compute();
