-- What a corrective action touched, recorded before it closed. An action that names variants counts
-- the saved cases, validation cases and issued documents involving those variants; an action on a
-- whole rule (no variants named) counts those recorded under the superseded rule. (The first version
-- also counted documents stamped with the superseded predictor although they named none of the variants.)
create or replace function nfq_audit.corrective_action_affected(p_id bigint)
returns jsonb language sql stable security definer set search_path to '' as $$
  with ca as (select * from nfq_audit.corrective_action where id = p_id),
  names as (select v.legacy_name from public.variants v, ca where v.id = any(ca.variant_ids))
  select jsonb_build_object(
    'savedCases', (select count(*) from public.genotype_assessments g, ca
       where g.assessed_at < coalesce(ca.closed_at, now())
         and (g.allele1_id = any(ca.variant_ids) or g.allele2_id = any(ca.variant_ids)
              or (cardinality(ca.variant_ids) = 0 and g.rule_version = ca.superseded_rule))),
    'validationCases', (select count(*) from nfq_audit.validation_cases c, ca
       where c.entered_at < coalesce(ca.closed_at, now())
         and (c.allele1 = any(ca.variant_ids) or c.allele2 = any(ca.variant_ids)
              or (cardinality(ca.variant_ids) = 0 and c.rule = ca.superseded_rule))),
    'issuedDocuments', (select count(*) from nfq_audit.issued_documents d, ca
       where d.issued_at < coalesce(ca.closed_at, now())
         and (exists (select 1 from names n where position(n.legacy_name in d.content::text) > 0)
              or (cardinality(ca.variant_ids) = 0 and ca.superseded_rule in (d.data_versions->'rules'->>'genotypeAnswer',
                    d.data_versions->'rules'->>'nullPrediction', d.data_versions->'rules'->>'evidenceGrade')))))
$$;
