-- One genotype answer everywhere (approved by B, 4 Dec 2026).
--
-- 1. Rule release register: every rule version with the moment it went live (the database
--    migration time, UTC). nfq_data_versions reads the rules in force at any moment from it,
--    instead of a hard-coded text that still said genotype-answer-v2 after v3 and v4 went live
--    (no issued document was affected: both were issued before v3).
-- 2. Saved cases freeze the genotype answer (EU authorisation + FDA label, rule v4 and later)
--    at the moment of saving. The answer cannot be changed afterwards. Opening a case also
--    returns the answer under today's rules and says whether it differs.
-- 3. The original rule set (original-ef2d371, FDA-label oriented) is retired: it no longer
--    answers, and cases saved under it keep their stored verdict, labelled with its rule.

create table nfq_audit.rule_release (
  rule_id     text primary key,
  family      text not null check (family in ('genotypeAnswer','nullPrediction','evidenceGrade','genotypeInterpretation')),
  released_at timestamptz not null,
  retired_at  timestamptz,
  summary     text not null,
  migration   text not null,
  unique (family, released_at)
);
alter table nfq_audit.rule_release enable row level security;
revoke all on nfq_audit.rule_release from anon, authenticated;

insert into nfq_audit.rule_release (rule_id, family, released_at, summary, migration) values
 ('original-ef2d371', 'genotypeInterpretation', '2026-11-29 01:04:40+00',
  'The original NeumuacFQ rules, rebuilt on the server for saved cases and the MDT report. Follows the FDA label.',
  '20261129020000_nfq_genotype_interpretation_v1'),
 ('evidence-design-v1', 'evidenceGrade', '2026-11-29 14:24:29+00',
  'Evidence grade from the study design (GRADE starting level), not from journal impact factor.',
  '20261129060000_nfq_evidence_grade_v1'),
 ('genotype-answer-v1', 'genotypeAnswer', '2026-11-30 16:18:28+00',
  'EU authorisation and FDA label side by side for elexacaftor/tezacaftor/ivacaftor and Alyftrek.',
  '20261130190000_nfq_genotype_answer_v1'),
 ('genotype-answer-v2', 'genotypeAnswer', '2026-11-30 21:06:57+00',
  'An allele with no recorded class uses the class I prediction from its HGVS change.',
  '20261201000100_nfq_genotype_answer_v2_predicted_class'),
 ('null-prediction-v2', 'nullPrediction', '2026-11-30 21:06:57+00',
  'Class I predicted from the HGVS change: nonsense, frameshift and canonical splice are class I; missense is not.',
  '20261201000100_nfq_genotype_answer_v2_predicted_class'),
 ('genotype-answer-v3', 'genotypeAnswer', '2026-12-03 12:29:23+00',
  'Kalydeco, Symkevi and Orkambi join, each checked against its EMA SmPC and FDA label.',
  '20261203110000_nfq_genotype_answer_v3'),
 ('genotype-answer-v4', 'genotypeAnswer', '2026-12-04 13:18:32+00',
  'Complex alleles are never counted silently as their parts; published response evidence; phase note.',
  '20261204140000_nfq_complex_alleles'),
 ('null-prediction-v3', 'nullPrediction', '2026-12-04 14:34:26+00',
  'In-frame protein changes (deletion, duplication, insertion) are not class I: a protein is made.',
  '20261204190000_nfq_class_i_protein_made');

update nfq_audit.rule_release set retired_at = now() where rule_id = 'original-ef2d371';

-- The rule in force for a family at a moment.
create or replace function nfq_audit.rule_at(p_family text, p_at timestamptz default now())
returns text language sql stable security definer set search_path to '' as $$
  select r.rule_id from nfq_audit.rule_release r
   where r.family = p_family and r.released_at <= coalesce(p_at, now())
     and (r.retired_at is null or r.retired_at > coalesce(p_at, now()))
   order by r.released_at desc limit 1
$$;
revoke all on function nfq_audit.rule_at(text, timestamptz) from public, anon, authenticated;

do $$
declare f text := pg_get_functiondef('public.nfq_data_versions'::regproc); g text;
begin
  g := replace(f,
    $x$'rules', jsonb_build_object('evidenceGrade', 'evidence-design-v1', 'genotypeAnswer', 'genotype-answer-v2', 'nullPrediction', 'null-prediction-v2'))$x$,
    $x$'rules', jsonb_strip_nulls(jsonb_build_object('evidenceGrade', nfq_audit.rule_at('evidenceGrade', (select at from t)), 'genotypeAnswer', nfq_audit.rule_at('genotypeAnswer', (select at from t)), 'nullPrediction', nfq_audit.rule_at('nullPrediction', (select at from t)))))$x$);
  if g = f then raise exception 'nfq_data_versions: rules block not found'; end if;
  execute g;
end $$;

-- The register and the live rule must agree.
do $$
begin
  if (public.nfq_genotype_answer(18, 18)->>'rule') is distinct from nfq_audit.rule_at('genotypeAnswer') then
    raise exception 'live genotype answer rule % differs from the register %',
      public.nfq_genotype_answer(18, 18)->>'rule', nfq_audit.rule_at('genotypeAnswer');
  end if;
  if (public.nfq_data_versions('2026-12-03 09:26:40+00')->'rules'->>'genotypeAnswer') <> 'genotype-answer-v2'
     or (public.nfq_data_versions()->'rules'->>'genotypeAnswer') <> 'genotype-answer-v4'
     or (public.nfq_data_versions()->'rules'->>'nullPrediction') <> 'null-prediction-v3' then
    raise exception 'data versions do not follow the register';
  end if;
end $$;

-- Saved cases: the frozen answer.
alter table public.genotype_assessments add column answer jsonb;
alter table public.genotype_assessments add constraint genotype_assessments_answer_rule
  check (answer is null or (answer->>'rule' is not null and answer->>'rule' = rule_version));

create or replace function public.genotype_assessments_frozen()
returns trigger language plpgsql set search_path to '' as $$
begin
  if new.answer is distinct from old.answer or new.verdict is distinct from old.verdict
     or new.rule_version is distinct from old.rule_version
     or new.allele1_id is distinct from old.allele1_id or new.allele2_id is distinct from old.allele2_id
     or new.assessed_at is distinct from old.assessed_at then
    raise exception 'A saved case keeps the answer it was saved with' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger genotype_assessments_frozen before update on public.genotype_assessments
  for each row execute function public.genotype_assessments_frozen();

-- Per medicine, the EU and US status: what "the answer" is when two answers are compared.
create or replace function nfq_audit.answer_statuses(p_answer jsonb)
returns jsonb language sql immutable set search_path to '' as $$
  select coalesce(jsonb_object_agg(r->>'id', jsonb_build_object('eu', r->'eu'->>'status', 'us', r->'us'->>'status')), '{}'::jsonb)
    from jsonb_array_elements(coalesce(p_answer->'regimens', '[]'::jsonb)) r
$$;

create or replace function public.nfq_genotype_case_save(p_allele1 bigint, p_allele2 bigint, p_case_code text default null, p_note text default null)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare uid uuid := auth.uid(); v jsonb; new_id bigint; code text := nullif(btrim(p_case_code), ''); txt text := nullif(btrim(p_note), '');
begin
  if uid is null or public.nfq_member_role(uid) is null then
    raise exception 'A research account is required to save cases' using errcode = '42501';
  end if;
  if code is not null and code !~ '^[A-Za-z0-9_-]{1,24}$' then
    raise exception 'Case code must be 1-24 letters, digits, - or _ (no patient identifiers)' using errcode = '22023';
  end if;
  if txt is not null and length(txt) > 500 then raise exception 'Note is limited to 500 characters' using errcode = '22023'; end if;
  v := public.nfq_genotype_answer(p_allele1, p_allele2);
  insert into public.genotype_assessments(clinician_id, allele1_legacy, allele2_legacy, allele1_id, allele2_id, case_code, note,
                                          answer, rule_version, eligible_modulators, jurisdiction)
  values (uid, v->'alleles'->0->>'legacyName', v->'alleles'->1->>'legacyName', p_allele1, p_allele2, code, txt,
          v, v->>'rule',
          (select coalesce(jsonb_agg(r->>'id'), '[]'::jsonb) from jsonb_array_elements(v->'regimens') r where r->'eu'->>'status' = 'eligible'),
          'EU')
  returning id into new_id;
  return jsonb_build_object('id', new_id, 'savedAt', now(), 'rule', v->>'rule');
end $function$;

create or replace function public.nfq_genotype_case_list(p_limit integer default 50)
returns jsonb language sql stable security definer set search_path to '' as $function$
 select coalesce(jsonb_agg(c order by (c->>'savedAt') desc), '[]'::jsonb) from (
  select jsonb_build_object('id', g.id, 'caseCode', g.case_code, 'note', g.note, 'savedAt', g.assessed_at,
   'allele1Id', g.allele1_id, 'allele2Id', g.allele2_id, 'allele1Name', g.allele1_legacy, 'allele2Name', g.allele2_legacy,
   'ruleVersion', g.rule_version, 'retiredRule', g.answer is null,
   'eu', case when g.answer is null then null else
          (select jsonb_object_agg(k, s->>'eu') from jsonb_each(nfq_audit.answer_statuses(g.answer)) x(k, s)) end) c
  from public.genotype_assessments g
  where g.clinician_id = auth.uid() and g.archived_at is null and g.allele1_id is not null
    and public.nfq_member_role(auth.uid()) is not null
  order by g.assessed_at desc limit least(greatest(coalesce(p_limit, 50), 1), 200)) s
$function$;

create or replace function public.nfq_genotype_case_get(p_id bigint)
returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare r public.genotype_assessments; cur jsonb;
begin
  select * into r from public.genotype_assessments where id = p_id and clinician_id = auth.uid() and archived_at is null;
  if r.id is null or public.nfq_member_role(auth.uid()) is null then raise exception 'Case not found' using errcode = 'P0002'; end if;
  cur := public.nfq_genotype_answer(r.allele1_id, r.allele2_id);
  return jsonb_build_object('id', r.id, 'caseCode', r.case_code, 'note', r.note, 'savedAt', r.assessed_at,
    'author', public.nfq_member_display(r.clinician_id), 'ruleVersion', r.rule_version,
    'answer', r.answer,
    'retired', case when r.answer is null then jsonb_build_object('rule', r.rule_version, 'label', r.verdict->>'label',
                 'eligible', r.verdict->'eligible', 'summary',
                 (select rr.summary from nfq_audit.rule_release rr where rr.rule_id = r.rule_version)) end,
    'current', cur,
    'changed', case when r.answer is null then true
                    else nfq_audit.answer_statuses(r.answer) <> nfq_audit.answer_statuses(cur) end);
end $function$;

-- The original rule set no longer answers.
revoke execute on function public.nfq_genotype_interpret(bigint, bigint) from public, anon, authenticated;
