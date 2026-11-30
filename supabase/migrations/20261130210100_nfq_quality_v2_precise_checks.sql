-- Quality v2, after reading the first snapshot:
--  * Five CFTR2 frameshift protein names belong to two different cDNA changes each (for example
--    p.Gln685ThrfsX4 is both 2184insA and 2176insC). "Ambiguous" is the correct answer there, so
--    those benchmark rows now pass when the resolver reports both, including the expected one.
--  * The first consistency check counted therapy_responsive_drugs.eti = false, a field whose
--    meaning is not documented; 462 of 468 Table 6 variants carry it while the catalogue's own ETI
--    prediction says responsive. The check now compares only stated conclusions: ETI prediction
--    non-responsive or unknown, or a recommendation reading "not eligible", against Table 6.

alter table nfq_reference.resolution_benchmark add column if not exists ambiguous_ok boolean not null default false;
update nfq_reference.resolution_benchmark b set ambiguous_ok = true,
  note = b.note || ' (shared by more than one CFTR2 variant: ambiguous is correct)'
 where b.origin = 'cftr2_top100' and b.term like 'p.%' and not b.ambiguous_ok
   and (select count(distinct c.legacy_name) from nfq_reference.cftr2_variant_list c
         where c.release = (select max(snapshot_date) from nfq_reference.source_snapshots where source = 'cftr2')
           and c.protein_name = b.term) > 1;

create or replace function public.nfq_quality_benchmark() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare b record; terms text[]; res jsonb := '[]'::jsonb; i int; r jsonb; pass int := 0; total int := 0; fails jsonb := '[]'::jsonb;
        got bigint[]; ok boolean; by_origin jsonb := '{}'::jsonb;
begin
  select array_agg(term order by id) into terms from nfq_reference.resolution_benchmark;
  for i in 0..(coalesce(cardinality(terms), 0) - 1) / 100 loop
    res := res || public.nfq_variant_resolve(terms[i * 100 + 1 : i * 100 + 100]);
  end loop;
  for b in select * from nfq_reference.resolution_benchmark order by id loop
    select x into r from jsonb_array_elements(res) x where x->>'term' = left(btrim(b.term), 120) limit 1;
    if b.expect = 'match' then
      got := array(select (m->>'variantId')::bigint from jsonb_array_elements(coalesce(r->'matches', '[]')) m);
      ok := (r->>'status' = 'catalogue' and got = array[b.expected_variant_id])
         or (b.ambiguous_ok and r->>'status' = 'ambiguous' and b.expected_variant_id = any(got));
    else
      got := array(select (g->>'variantId')::bigint from jsonb_array_elements(coalesce(r->'suggestions', '[]')) g where g->>'variantId' is not null);
      ok := coalesce(r->>'status', '') <> 'catalogue' and b.expected_variant_id = any(got);
    end if;
    total := total + 1;
    by_origin := jsonb_set(by_origin, array[b.origin], jsonb_build_object(
      'total', coalesce((by_origin->b.origin->>'total')::int, 0) + 1,
      'passed', coalesce((by_origin->b.origin->>'passed')::int, 0) + case when ok then 1 else 0 end));
    if ok then pass := pass + 1;
    else fails := fails || jsonb_build_array(jsonb_build_object('term', b.term, 'expect', b.expect, 'note', b.note,
      'expected', (select legacy_name from public.variants where id = b.expected_variant_id),
      'status', r->>'status', 'got', (select string_agg(legacy_name, ', ') from public.variants where id = any(got))));
    end if;
  end loop;
  return jsonb_build_object('total', total, 'passed', pass, 'accuracy', case when total > 0 then round(100.0 * pass / total, 1) end,
    'ambiguousAccepted', (select count(*) from nfq_reference.resolution_benchmark where ambiguous_ok),
    'byOrigin', by_origin, 'failures', fails, 'computedAt', now());
end $$;

create or replace function nfq_audit.quality_compute() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare st jsonb; cons jsonb; ev jsonb; cur jsonb; drafts jsonb; lit jsonb; bench jsonb; m jsonb;
begin
  with s as (select v.id, v.legacy_name, public.nfq_variant_sources(v.id) x from public.variants v)
  select jsonb_build_object(
    'variants', count(*),
    'byStatus', (select jsonb_object_agg(k, n) from (select x->>'status' k, count(*) n from s group by 1) t),
    'comparable', count(*) filter (where x->>'status' in ('all_agree','sources_disagree')),
    'agree', count(*) filter (where x->>'status' = 'all_agree'),
    'disagree', count(*) filter (where x->>'status' = 'sources_disagree'),
    'catalogueOnlyCausing', count(*) filter (where x->>'status' = 'catalogue_only' and x->'catalogue'->>'tone' = 'causing'),
    'inCftr2', count(*) filter (where (x->'cftr2'->>'listed')::boolean),
    'inClinvar', count(*) filter (where (x->'clinvar'->>'listed')::boolean))
  into st from s;

  with t6 as (select distinct i.variant_id from nfq_reference.fda_trikafta_table6 t
               join nfq_reference.variant_name_index i on i.key = nfq_reference.name_key(t.name) where i.variant_id is not null),
  c as (
    select 'fda_listed_not_eligible' k, 'On FDA Trikafta Table 6, but the catalogue predicts non-response or says "not eligible"' label, v.id, v.legacy_name
      from public.variants v join t6 on t6.variant_id = v.id
     where v.eti_prediction = 'non_responsive' or v.eti_recommendation ilike 'not eligible%'
    union all
    select 'fda_listed_prediction_unknown', 'On FDA Trikafta Table 6, but the catalogue ETI prediction is unknown', v.id, v.legacy_name
      from public.variants v join t6 on t6.variant_id = v.id where coalesce(v.eti_prediction, 'unknown') = 'unknown'
    union all
    select 'fda_tier_not_on_label', 'Catalogue cites FDA approval for ETI, but the variant is not on Table 6 (and not F508del)', v.id, v.legacy_name
      from public.variants v where v.eti_evidence_tier = 'fda_approved' and v.id not in (select variant_id from t6)
       and upper(btrim(coalesce(v.legacy_name, ''))) <> 'F508DEL'
    union all
    select 'causing_without_class', 'CF-causing in CFTR2 but no CFTR class: the EU modulator rule cannot be applied', v.id, v.legacy_name
      from public.variants v join nfq_reference.cftr2_variant_list c2 on c2.legacy_name = btrim(coalesce(v.cftr2_legacy_name, v.legacy_name))
       and c2.release = (select max(snapshot_date) from nfq_reference.source_snapshots where source = 'cftr2')
     where c2.determination = 'CF-causing' and nullif(btrim(coalesce(v.cftr_class, '')), '') is null)
  select coalesce(jsonb_agg(jsonb_build_object('check', k, 'label', label, 'count', n, 'examples', ex) order by k), '[]')
    into cons from (select k, label, count(*) n, to_jsonb((array_agg(jsonb_build_object('id', id, 'name', legacy_name) order by legacy_name))[1:10]) ex
                      from c group by k, label) g;

  select jsonb_build_object('total', count(*),
    'byReview', (select jsonb_object_agg(review_status, n) from (select review_status, count(*) n from public.evidence_links group by 1) a),
    'byVerification', (select jsonb_object_agg(verification_status, n) from (select verification_status, count(*) n from public.evidence_links group by 1) b),
    'byGrade', (select jsonb_object_agg(coalesce(evidence_grade, 'none'), n) from (select evidence_grade, count(*) n from public.evidence_links group by 1) c))
    into ev from public.evidence_links;

  select jsonb_build_object('total', count(*),
    'byStatus', coalesce((select jsonb_object_agg(status, n) from (select status, count(*) n from public.nfq_variant_curation_proposals group by 1) a), '{}'),
    'medianHoursToDecision', percentile_cont(0.5) within group (order by extract(epoch from reviewed_at - submitted_at) / 3600) filter (where reviewed_at is not null))
    into cur from public.nfq_variant_curation_proposals;
  select coalesce(jsonb_object_agg(status, n), '{}') into drafts from (select status, count(*) n from nfq_audit.curation_drafts group by 1) d;
  select coalesce(jsonb_object_agg(status, n), '{}') into lit from (select status, count(*) n from nfq_audit.literature_hits group by 1) l;
  bench := public.nfq_quality_benchmark();

  m := jsonb_build_object('sources', st, 'consistency', cons, 'evidence', ev, 'curation', cur, 'drafts', drafts, 'literature', lit,
         'benchmark', bench, 'dataVersions', public.nfq_data_versions());
  insert into nfq_audit.quality_snapshots(metrics) values (m);
  return m;
end $$;

select nfq_audit.quality_compute();
