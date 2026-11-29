-- NFQ-010 Evidence quality grading, rubric evidence-design-v1.
--
-- Why this replaces the original scoring:
--  * The original evidenceGradeLabel() treated quality_score >= 9 as HIGH, but the
--    stored quality_score ranges 30-95, so every recorded reference rendered HIGH.
--  * Journal impact factor drove the original numeric score. Impact factor is a
--    journal metric, not a property of the study (DORA), so it no longer grades.
--  * Unknown design is not weak evidence: references whose design cannot be
--    established are 'ungraded' instead of 'very low'.
--
-- The grade describes the position of the study DESIGN in the evidence
-- hierarchy (GRADE starting level). It is not an appraisal of risk of bias,
-- imprecision, indirectness or of the paper's conclusions.
--
-- Design precedence (first that yields a design wins):
--   1. curated study_type     (basis 'curated')
--   2. PubMed publication types recorded from NCBI (basis 'pubmed_pubtype')
--   3. curator category        (basis 'category')
--   4. title pattern            (basis 'title_pattern') — same patterns as the original
--   5. source type: ClinVar / CFTR2 records, search links (basis 'source_type')

alter table public.evidence_links
  add column if not exists pub_types text[],
  add column if not exists pub_types_retrieved_at timestamptz,
  add column if not exists study_design text,
  add column if not exists evidence_grade text,
  add column if not exists grade_basis text,
  add column if not exists grade_rule_version text;

alter table public.evidence_links
  add constraint evidence_links_grade_chk check (
    evidence_grade is null or evidence_grade in ('high','moderate','low','very_low','not_graded','ungraded'));
alter table public.evidence_links
  add constraint evidence_links_pub_types_chk check (
    pub_types is null or (cardinality(pub_types) between 1 and 32));

-- Who recorded publication types is kept out of the publicly readable table.
create table if not exists nfq_audit.evidence_pubtype_records(
  id bigint generated always as identity primary key,
  link_id bigint not null references public.evidence_links(id),
  pub_types text[] not null,
  recorded_by uuid not null,
  recorded_at timestamptz not null default now());
alter table nfq_audit.evidence_pubtype_records enable row level security;

create or replace function public.nfq_evidence_design_from_text(p text)
returns text language sql immutable set search_path = '' as $$
  select case
    when p is null or btrim(p) = '' then null
    when p ~* '(randomi[sz]ed|\mrct\M|placebo.controlled|double.blind|phase (iii|iv|3|4)\M)' then 'randomized_trial'
    when p ~* '(meta.analys|systematic review)' then 'systematic_review'
    when p ~* '(clinical trial|phase (i|ii|1|2)\M|open.label)' then 'clinical_trial'
    when p ~* '(cohort|observational|registry|population.based|real.world|multicent|retrospective|prospective)' then 'observational'
    when p ~* '(case report|case series|case stud)' then 'case_report'
    when p ~* '(\mfrt\M|fischer rat|organoid|in vitro|ussing|patch.clamp|forskolin|nasal epithel|bronchial epithel|functional (study|assay)|cell line|hbe cells)' then 'laboratory'
    when p ~* '(\mreview\M)' then 'narrative_review'
    when p ~* '(editorial|comment|letter|expert opinion|consensus|guideline)' then 'expert_opinion'
    else null end
$$;

create or replace function public.nfq_evidence_design_from_pubtypes(p text[])
returns text language sql immutable set search_path = '' as $$
  -- Highest-ranked PubMed publication type wins (NLM Publication Types vocabulary).
  select case
    when p is null or cardinality(p) = 0 then null
    when exists (select 1 from unnest(p) t where lower(t) in
         ('randomized controlled trial','clinical trial, phase iii','clinical trial, phase iv','pragmatic clinical trial','equivalence trial')) then 'randomized_trial'
    when exists (select 1 from unnest(p) t where lower(t) in ('meta-analysis','systematic review','network meta-analysis')) then 'systematic_review'
    when exists (select 1 from unnest(p) t where lower(t) in
         ('clinical trial','clinical trial, phase i','clinical trial, phase ii','controlled clinical trial','clinical study','adaptive clinical trial')) then 'clinical_trial'
    when exists (select 1 from unnest(p) t where lower(t) in
         ('observational study','multicenter study','comparative study','validation study','twin study')) then 'observational'
    when exists (select 1 from unnest(p) t where lower(t) in ('case reports')) then 'case_report'
    when exists (select 1 from unnest(p) t where lower(t) in ('review','scoping review')) then 'narrative_review'
    when exists (select 1 from unnest(p) t where lower(t) in ('editorial','comment','letter','guideline','practice guideline','consensus development conference')) then 'expert_opinion'
    else null end
$$;

create or replace function public.nfq_evidence_grade_for_design(p_design text)
returns text language sql immutable set search_path = '' as $$
  select case p_design
    when 'randomized_trial'  then 'high'
    when 'systematic_review' then 'moderate'
    when 'clinical_trial'    then 'moderate'
    when 'observational'     then 'moderate'
    when 'case_report'       then 'low'
    when 'laboratory'        then 'low'
    when 'narrative_review'  then 'low'
    when 'expert_opinion'    then 'very_low'
    when 'database_record'   then 'not_graded'
    when 'search_link'       then 'not_graded'
    else 'ungraded' end
$$;

create or replace function public.nfq_evidence_classify(
  p_study_type text, p_pub_types text[], p_category text, p_type text, p_title text)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare d text; b text;
begin
  d := public.nfq_evidence_design_from_text(p_study_type);
  if d is not null then b := 'curated'; end if;
  if d is null then
    d := public.nfq_evidence_design_from_pubtypes(p_pub_types);
    if d is not null then b := 'pubmed_pubtype'; end if;
  end if;
  if d is null then
    d := case lower(coalesce(p_category,''))
      when 'clinical_trial' then 'clinical_trial'
      when 'case_report' then 'case_report'
      when 'functional_study' then 'laboratory'
      when 'review' then 'narrative_review'
      else null end;
    if d is not null then b := 'category'; end if;
  end if;
  if d is null and coalesce(p_title,'') !~* '^(pubmed article [0-9]+|search results for )' then
    d := public.nfq_evidence_design_from_text(p_title);
    if d is not null then b := 'title_pattern'; end if;
  end if;
  if d is null then
    if lower(coalesce(p_type,'')) in ('clinvar','cftr2') then d := 'database_record'; b := 'source_type';
    elsif lower(coalesce(p_type,'')) = 'google_scholar' or coalesce(p_title,'') ~* '^search results for ' then d := 'search_link'; b := 'source_type';
    end if;
  end if;
  return jsonb_build_object(
    'design', coalesce(d,'unclassified'),
    'grade', public.nfq_evidence_grade_for_design(d),
    'basis', coalesce(b,'none'),
    'rule_version', 'evidence-design-v1');
end $$;

create or replace function public.nfq_evidence_grade_trg()
returns trigger language plpgsql set search_path = '' as $$
declare c jsonb;
begin
  c := public.nfq_evidence_classify(new.study_type, new.pub_types, new.category, new.type, new.title);
  new.study_design := c->>'design';
  new.evidence_grade := c->>'grade';
  new.grade_basis := c->>'basis';
  new.grade_rule_version := c->>'rule_version';
  return new;
end $$;

create trigger trg_evidence_grade
  before insert or update of study_type, pub_types, category, type, title
  on public.evidence_links
  for each row execute function public.nfq_evidence_grade_trg();

-- Members record NCBI publication types they retrieved on request.
create or replace function public.nfq_evidence_record_pubtypes(p_link_id bigint, p_pub_types text[])
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.evidence_links; clean text[];
begin
  if public.nfq_member_role(auth.uid()) is null then
    raise exception 'Membership required' using errcode = '42501';
  end if;
  select array_agg(distinct btrim(t) order by btrim(t)) into clean
    from unnest(coalesce(p_pub_types,'{}')) t
   where btrim(t) <> '' and length(btrim(t)) <= 160;
  if clean is null or cardinality(clean) > 32 then
    raise exception 'Publication types missing or invalid' using errcode = '22023';
  end if;
  update public.evidence_links
     set pub_types = clean, pub_types_retrieved_at = now()
   where id = p_link_id and pmid ~ '^[1-9][0-9]{0,11}$'
  returning * into r;
  if not found then
    raise exception 'Reference without a recorded PMID' using errcode = 'P0002';
  end if;
  insert into nfq_audit.evidence_pubtype_records(link_id, pub_types, recorded_by)
  values (r.id, clean, auth.uid());
  return jsonb_build_object('id', r.id, 'design', r.study_design, 'grade', r.evidence_grade,
    'basis', r.grade_basis, 'rule_version', r.grade_rule_version);
end $$;

grant execute on function public.nfq_evidence_record_pubtypes(bigint, text[]) to authenticated;
grant execute on function public.nfq_evidence_classify(text, text[], text, text, text) to anon, authenticated;
