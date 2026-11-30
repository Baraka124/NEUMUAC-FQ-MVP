-- Quality and validation: measured, kept over time, published.
--
-- 1. Resolution benchmark (frozen today): every name CFTR2 publishes for its 100 most frequent
--    variants (legacy, protein, each cDNA) must resolve to the one catalogue record CFTR2 means,
--    plus hand-checked spellings seen in real requests (delta notation, '*' and 'Ter' stops,
--    arrows, kb intronic forms) and one mixed legacy/HGVS form that must be offered as a
--    suggestion, never matched. It is a regression guard on the resolver, not an independent
--    accuracy study: the expected answers come from CFTR2's own naming.
-- 2. Nightly quality snapshot: agreement with CFTR2 and ClinVar, catalogue-only interpretations,
--    internal consistency checks against the FDA label table, evidence review, curation and
--    literature throughput, benchmark result, data versions. Snapshots are kept for trends.
-- 3. Public read of the latest snapshot and the history; the benchmark result alone is readable
--    so the post-deploy check can fail when resolution gets worse.

create table if not exists nfq_reference.resolution_benchmark(
  id int generated always as identity primary key,
  term text not null unique,
  expect text not null check (expect in ('match','suggest')),
  expected_variant_id bigint not null,
  origin text not null check (origin in ('cftr2_top100','hand_checked')),
  note text);
alter table nfq_reference.resolution_benchmark enable row level security;

with top as (
  select legacy_name, protein_name, cdna_name from nfq_reference.cftr2_variant_list
   where release = (select max(snapshot_date) from nfq_reference.source_snapshots where source = 'cftr2')
   order by alleles desc nulls last limit 100),
exp as (
  select t.*, (select min(v.id) from public.variants v where btrim(coalesce(v.cftr2_legacy_name, v.legacy_name)) = t.legacy_name
                having count(*) = 1) vid from top t),
terms as (
  select legacy_name term, vid, 'CFTR2 legacy name' note from exp
  union all select protein_name, vid, 'CFTR2 protein name for ' || legacy_name from exp where protein_name !~ '^p\.\(?\?'
  union all select btrim(c), vid, 'CFTR2 cDNA name for ' || legacy_name from exp, unnest(string_to_array(cdna_name, '|')) c)
insert into nfq_reference.resolution_benchmark(term, expect, expected_variant_id, origin, note)
select distinct on (term) term, 'match', vid, 'cftr2_top100', note from terms
 where vid is not null and term is not null and length(term) >= 3
on conflict (term) do nothing;

insert into nfq_reference.resolution_benchmark(term, expect, expected_variant_id, origin, note)
select x.term, x.expect, v.id, 'hand_checked', x.note
  from (values
    ('ΔF508','match','F508del','Greek delta notation'),('deltaF508','match','F508del','Spelled-out delta'),
    ('f508del','match','F508del','Lower case'),('Phe508del','match','F508del','Protein without p.'),
    ('c.1521_1523delCTT','match','F508del','cDNA with the removed bases spelled out'),
    ('p.Gly542Ter','match','G542X','Current HGVS stop (Ter)'),('p.Gly542*','match','G542X','HGVS stop (*)'),('G542*','match','G542X','Short form with *'),
    ('W1282*','match','W1282X','Short form with *'),('p.Trp1282Ter','match','W1282X','Current HGVS stop (Ter)'),
    ('1811+1.6kbA>G','match','1811+1634A->G','Legacy kb intronic form'),('2183AA>G','match','2183AA->G','Legacy without arrow'),
    ('621+1G>T','match','621+1G->T','Legacy without arrow'),('3849+10kbC>T','match','3849+10kbC->T','Legacy kb form without arrow'),
    ('c.1679+1.6kbA>G','suggest','1811+1634A->G','Mixed legacy position with c. prefix: offer, never match'))
    as x(term, expect, legacy, note)
  join public.variants v on v.legacy_name = x.legacy
on conflict (term) do nothing;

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
      ok := r->>'status' = 'catalogue' and got = array[b.expected_variant_id];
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
    'byOrigin', by_origin, 'failures', fails, 'computedAt', now());
end $$;
revoke execute on function public.nfq_quality_benchmark() from public;
grant execute on function public.nfq_quality_benchmark() to anon, authenticated;

create table if not exists nfq_audit.quality_snapshots(
  id bigint generated always as identity primary key,
  taken_at timestamptz not null default now(),
  metrics jsonb not null);
alter table nfq_audit.quality_snapshots enable row level security;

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
    select 'fda_listed_marked_not_responsive' k, 'On FDA Trikafta Table 6, but the catalogue says ETI is not responsive or not eligible' label, v.id, v.legacy_name
      from public.variants v join t6 on t6.variant_id = v.id
     where coalesce(v.therapy_responsive_drugs->>'eti', '') = 'false' or v.eti_recommendation ilike 'not eligible%' or v.eti_prediction = 'non_responsive'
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
revoke execute on function nfq_audit.quality_compute() from public, anon, authenticated;

create or replace function public.nfq_quality_latest() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('takenAt', q.taken_at, 'metrics', q.metrics,
    'history', (select coalesce(jsonb_agg(jsonb_build_object('takenAt', h.taken_at,
        'agree', h.metrics->'sources'->'agree', 'comparable', h.metrics->'sources'->'comparable',
        'disagree', h.metrics->'sources'->'disagree', 'catalogueOnlyCausing', h.metrics->'sources'->'catalogueOnlyCausing',
        'benchmark', h.metrics->'benchmark'->'accuracy') order by h.taken_at), '[]')
      from (select distinct on (taken_at::date) * from nfq_audit.quality_snapshots order by taken_at::date, taken_at desc) h))
  from nfq_audit.quality_snapshots q order by q.taken_at desc limit 1
$$;
revoke execute on function public.nfq_quality_latest() from public;
grant execute on function public.nfq_quality_latest() to anon, authenticated;

select cron.schedule('nfq-quality-nightly', '13 3 * * *', 'select nfq_audit.quality_compute()');
select nfq_audit.quality_compute();
