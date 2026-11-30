-- Reproducible answers "as of a date".
--
-- 1. Catalogue versioning. Every transaction that changes what a variant record says (names,
--    determination, class, therapy predictions, ClinVar fields, CFTR2 link) opens one catalogue
--    version and keeps the new content of each changed record. Search counters and timestamps are
--    not content and do not version. Version 1 is the baseline of the whole catalogue today.
-- 2. Data versions: the catalogue version, CFTR2 release, ClinVar snapshot, FDA Table 6 revision,
--    last literature run and rule versions, returned with every answer and printed on every PDF.
-- 3. Issued documents: a signed-in member who saves a PDF receives a verification code. The exact
--    document content, its SHA-256 and the data versions are kept; anyone holding the code can
--    check the PDF against the record (public.nfq_document_verify).
-- 4. Variant as of a moment: catalogue content, CFTR2 release and ClinVar snapshot the platform
--    held at that moment (recorded_at), so an earlier answer is reproduced exactly.

create extension if not exists pgcrypto with schema extensions;

create table if not exists nfq_reference.catalogue_versions(
  version int generated always as identity primary key,
  txid bigint not null unique,
  created_at timestamptz not null default now(),
  reason text not null default 'Catalogue change',
  changed int not null default 0);
create table if not exists nfq_reference.catalogue_rows(
  version int not null references nfq_reference.catalogue_versions(version),
  variant_id bigint not null,
  content jsonb not null,
  primary key(version, variant_id));
create index if not exists catalogue_rows_variant on nfq_reference.catalogue_rows(variant_id, version desc);
alter table nfq_reference.catalogue_versions enable row level security;
alter table nfq_reference.catalogue_rows enable row level security;

create or replace function nfq_reference.catalogue_content(v public.variants) returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'legacyName', v.legacy_name, 'proteinName', v.protein_name, 'cdnaName', v.cdna_name, 'altNames', v.alt_names,
    'finalDetermination', v.final_determination, 'cftrClass', v.cftr_class, 'classSubtype', v.class_subtype,
    'classConfidence', v.class_confidence, 'etiPrediction', v.eti_prediction, 'etiEvidenceTier', v.eti_evidence_tier,
    'etiEvidenceLevel', v.eti_evidence_level, 'etiRecommendation', v.eti_recommendation, 'therapyResponsive', v.therapy_responsive,
    'therapyResponsiveDrugs', v.therapy_responsive_drugs, 'alyftrekPrediction', v.alyftrek_prediction,
    'alyftrekEvidenceTier', v.alyftrek_evidence_tier, 'alyftrekEvidenceLevel', v.alyftrek_evidence_level,
    'alyftrekRecommendation', v.alyftrek_recommendation, 'clinvarId', v.clinvar_id, 'clinvarSignificance', v.clinvar_significance,
    'clinvarStars', v.clinvar_stars, 'cftr2LegacyName', v.cftr2_legacy_name, 'cftr2Release', v.cftr2_release,
    'clinicalAlert', v.clinical_alert, 'phenotypeNotes', v.phenotype_notes, 'populationFrequency', v.population_frequency))
$$;

create or replace function nfq_reference.catalogue_version_trg() returns trigger
language plpgsql security definer set search_path = '' as $$
declare ver int;
begin
  select version into ver from nfq_reference.catalogue_versions where txid = txid_current();
  if ver is null then
    insert into nfq_reference.catalogue_versions(txid, reason)
    values (txid_current(), coalesce(nullif(current_setting('nfq.change_reason', true), ''), 'Catalogue change'))
    returning version into ver;
  end if;
  insert into nfq_reference.catalogue_rows(version, variant_id, content)
  values (ver, new.id, nfq_reference.catalogue_content(new))
  on conflict (version, variant_id) do update set content = excluded.content;
  update nfq_reference.catalogue_versions set changed = (select count(*) from nfq_reference.catalogue_rows r where r.version = ver)
   where version = ver;
  return null;
end $$;

-- Baseline: the whole catalogue as version 1.
insert into nfq_reference.catalogue_versions(txid, reason) values (txid_current(), 'Baseline: catalogue at the start of versioning');
insert into nfq_reference.catalogue_rows(version, variant_id, content)
select (select version from nfq_reference.catalogue_versions where txid = txid_current()), v.id, nfq_reference.catalogue_content(v)
  from public.variants v;
update nfq_reference.catalogue_versions set changed = (select count(*) from public.variants) where txid = txid_current();

create trigger nfq_catalogue_version_ins after insert on public.variants
  for each row execute function nfq_reference.catalogue_version_trg();
create trigger nfq_catalogue_version_upd after update on public.variants
  for each row when (nfq_reference.catalogue_content(old) is distinct from nfq_reference.catalogue_content(new))
  execute function nfq_reference.catalogue_version_trg();

-- Data versions in force at a moment (default now).
create or replace function public.nfq_data_versions(p_at timestamptz default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  with t as (select coalesce(p_at, now()) at)
  select jsonb_build_object(
    'at', (select at from t),
    'catalogue', (select jsonb_build_object('version', c.version, 'since', c.created_at)
                    from nfq_reference.catalogue_versions c, t where c.created_at <= t.at order by c.version desc limit 1),
    'cftr2', (select jsonb_build_object('release', s.snapshot_date, 'label', s.snapshot_label)
                from nfq_reference.source_snapshots s, t where s.source = 'cftr2' and s.recorded_at <= t.at order by s.snapshot_date desc limit 1),
    'clinvar', (select jsonb_build_object('snapshot', s.snapshot_date, 'label', s.snapshot_label)
                  from nfq_reference.source_snapshots s, t where s.source = 'clinvar' and s.recorded_at <= t.at order by s.snapshot_date desc limit 1),
    'fdaTable6', (select max(label_revision) from nfq_reference.fda_trikafta_table6),
    'literature', (select jsonb_build_object('run', r.id, 'to', r.window_end)
                     from nfq_audit.literature_watch_runs r, t where r.status = 'completed' and r.finished_at <= t.at order by r.id desc limit 1),
    'rules', jsonb_build_object('evidenceGrade', 'evidence-design-v1', 'genotypeAnswer', 'genotype-answer-v1'))
$$;
revoke execute on function public.nfq_data_versions(timestamptz) from public;
grant execute on function public.nfq_data_versions(timestamptz) to anon, authenticated;

-- Issued documents and verification codes.
create table if not exists nfq_audit.issued_documents(
  code text primary key check (code ~ '^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$'),
  kind text not null check (length(kind) between 2 and 80),
  title text not null check (length(title) between 1 and 300),
  content jsonb not null check (octet_length(content::text) <= 400000),
  content_sha256 text not null,
  data_versions jsonb not null,
  issued_at timestamptz not null default now(),
  issued_by uuid not null);
create index if not exists issued_documents_by on nfq_audit.issued_documents(issued_by, issued_at desc);
alter table nfq_audit.issued_documents enable row level security;

create or replace function nfq_audit.new_code() returns text
language sql volatile set search_path = '' as $$
  select string_agg(case when i in (4, 9) then '-' else substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + (get_byte(b, i) % 32), 1) end, '' order by i)
    from (select extensions.gen_random_bytes(14) b) r, generate_series(0, 13) i
$$;

create or replace function public.nfq_document_issue(p_kind text, p_title text, p_content jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c text; dv jsonb := public.nfq_data_versions(); h text; n int;
begin
  if auth.uid() is null or public.nfq_member_role(auth.uid()) is null then
    raise exception 'A research account is required' using errcode = '42501'; end if;
  select count(*) into n from nfq_audit.issued_documents where issued_by = auth.uid() and issued_at > now() - interval '1 hour';
  if n >= 120 then raise exception 'Too many documents issued in the last hour' using errcode = '54000'; end if;
  h := encode(extensions.digest(convert_to(p_content::text, 'UTF8'), 'sha256'), 'hex');
  loop
    c := nfq_audit.new_code();
    begin
      insert into nfq_audit.issued_documents(code, kind, title, content, content_sha256, data_versions, issued_by)
      values (c, left(p_kind, 80), left(p_title, 300), p_content, h, dv, auth.uid());
      exit;
    exception when unique_violation then null;
    end;
  end loop;
  return jsonb_build_object('code', c, 'sha256', h, 'dataVersions', dv, 'issuedAt', now());
end $$;
revoke execute on function public.nfq_document_issue(text, text, jsonb) from public, anon;
grant execute on function public.nfq_document_issue(text, text, jsonb) to authenticated;
revoke execute on function nfq_audit.new_code() from public, anon, authenticated;

create or replace function public.nfq_document_verify(p_code text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('code', d.code, 'kind', d.kind, 'title', d.title, 'issuedAt', d.issued_at,
           'sha256', d.content_sha256, 'dataVersions', d.data_versions, 'content', d.content)
    from nfq_audit.issued_documents d where d.code = upper(btrim(p_code))
$$;
revoke execute on function public.nfq_document_verify(text) from public;
grant execute on function public.nfq_document_verify(text) to anon, authenticated;

-- One variant as of a moment: catalogue content then, CFTR2 release then, ClinVar snapshot then.
create or replace function public.nfq_variant_as_of(p_variant_id bigint, p_at timestamptz) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare dv jsonb := public.nfq_data_versions(p_at); row nfq_reference.catalogue_rows; ver nfq_reference.catalogue_versions;
        lname text; c2 nfq_reference.cftr2_variant_list; cv nfq_reference.clinvar_snapshot; vid bigint; first_at timestamptz;
begin
  if p_variant_id is null or p_at is null then raise exception 'A variant and a moment are required' using errcode = '22023'; end if;
  select min(created_at) into first_at from nfq_reference.catalogue_versions;
  select r.* into row from nfq_reference.catalogue_rows r join nfq_reference.catalogue_versions c on c.version = r.version
   where r.variant_id = p_variant_id and c.created_at <= p_at order by r.version desc limit 1;
  if row.version is not null then select * into ver from nfq_reference.catalogue_versions where version = row.version; end if;
  lname := coalesce(row.content->>'cftr2LegacyName', row.content->>'legacyName',
                    (select coalesce(cftr2_legacy_name, legacy_name) from public.variants where id = p_variant_id));
  select * into c2 from nfq_reference.cftr2_variant_list
   where release = (dv->'cftr2'->>'release')::date and legacy_name = btrim(lname, E' \t');
  select variation_id into vid from nfq_reference.variant_clinvar_match where variant_id = p_variant_id;
  select * into cv from nfq_reference.clinvar_snapshot
   where variation_id = vid and snapshot_date = (dv->'clinvar'->>'snapshot')::date;
  return jsonb_build_object(
    'variantId', p_variant_id, 'at', p_at, 'dataVersions', dv,
    'catalogue', case when row.version is null then jsonb_build_object('recorded', false,
                   'note', 'The catalogue is versioned from ' || to_char(first_at at time zone 'UTC', 'DD Mon YYYY') || '; earlier content was not kept.')
                 else jsonb_build_object('recorded', true, 'version', row.version, 'since', ver.created_at, 'reason', ver.reason, 'content', row.content) end,
    'cftr2', case when dv->'cftr2' is null then null when c2.legacy_name is null then jsonb_build_object('listed', false, 'release', dv->'cftr2'->'release')
             else jsonb_build_object('listed', true, 'release', c2.release, 'determination', c2.determination, 'alleles', c2.alleles) end,
    'clinvar', case when dv->'clinvar' is null or vid is null then jsonb_build_object('listed', false)
               when cv.variation_id is null then jsonb_build_object('listed', false, 'snapshot', dv->'clinvar'->'snapshot')
               else jsonb_build_object('listed', true, 'snapshot', cv.snapshot_date, 'classification', cv.classification,
                      'reviewStatus', cv.review_status, 'stars', cv.stars, 'variationId', cv.variation_id) end);
end $$;
revoke execute on function public.nfq_variant_as_of(bigint, timestamptz) from public;
grant execute on function public.nfq_variant_as_of(bigint, timestamptz) to anon, authenticated;
