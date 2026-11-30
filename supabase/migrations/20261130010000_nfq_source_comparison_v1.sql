-- Source comparison v1: the catalogue is one witness among official sources, not the master.
-- * Dated snapshots of each official source (CFTR2 releases, ClinVar fetches) are kept, never overwritten.
-- * Changes between snapshots are recorded in nfq_reference.source_changes for review.
-- * public.nfq_variant_sources(variant) returns catalogue, CFTR2 and ClinVar side by side with a
--   status: all_agree | catalogue_only | sources_disagree | official_uncertain | no_interpretation.

create table if not exists nfq_reference.source_snapshots(
  source text not null check (source in ('cftr2','clinvar')),
  snapshot_date date not null,
  snapshot_label text not null,
  row_count integer not null,
  origin text,
  recorded_at timestamptz not null default now(),
  primary key (source, snapshot_date));
alter table nfq_reference.source_snapshots enable row level security;

create table if not exists nfq_reference.clinvar_snapshot(
  snapshot_date date not null,
  variation_id bigint not null,
  classification text,
  review_status text,
  stars smallint,
  primary key (snapshot_date, variation_id));
alter table nfq_reference.clinvar_snapshot enable row level security;

create table if not exists nfq_reference.source_changes(
  id bigint generated always as identity primary key,
  source text not null check (source in ('cftr2','clinvar')),
  source_key text not null,
  variant_id bigint references public.variants(id),
  change_kind text not null check (change_kind in ('added','removed','reclassified','review_changed')),
  old_value text,
  new_value text,
  from_snapshot date,
  to_snapshot date not null,
  detected_at timestamptz not null default now(),
  review_status text not null default 'pending' check (review_status in ('pending','acknowledged')),
  reviewed_by uuid,
  reviewed_at timestamptz,
  unique (source, source_key, change_kind, to_snapshot));
alter table nfq_reference.source_changes enable row level security;

-- CFTR2 ingest reads columns by header name (column order differs between releases).
create or replace function public.nfq_cftr2_ingest(p_net_response_id bigint, p_release date)
returns integer language plpgsql security definer set search_path = '' as $$
declare rows jsonb; f text; hdr int; h jsonb; n int := 0; r jsonb; i int;
        c_leg int; c_prot int; c_cdna int; c_alt int; c_all int; c_freq int; c_prev int; c_cur int; c_chg int;
begin
  select content::jsonb -> 'sheets' -> 0 -> 'rows', content::jsonb ->> 'file' into rows, f
    from net._http_response where id = p_net_response_id and status_code = 200;
  if rows is null then raise exception 'No CFTR2 response'; end if;
  select min(k) into hdr from generate_series(0, 30) k where rows -> k ->> 0 = 'Variant legacy name';
  if hdr is null then raise exception 'CFTR2 header row not found'; end if;
  h := rows -> hdr;
  select min(k) filter (where h ->> k = 'Variant legacy name'),
         min(k) filter (where h ->> k = 'Variant protein name'),
         min(k) filter (where h ->> k = 'Variant cDNA name'),
         min(k) filter (where h ->> k ilike 'Variant alternative names%'),
         min(k) filter (where h ->> k ilike '# alleles%'),
         min(k) filter (where h ->> k ilike 'Allele frequency%'),
         min(k) filter (where h ->> k ilike '%final determination%previous%'),
         min(k) filter (where h ->> k ilike '%final determination%current%'),
         min(k) filter (where h ->> k ilike 'Change from previous%')
    into c_leg, c_prot, c_cdna, c_alt, c_all, c_freq, c_prev, c_cur, c_chg
    from generate_series(0, jsonb_array_length(h) - 1) k;
  if c_cur is null or h ->> c_cur !~ extract(year from p_release)::text then
    raise exception 'Determination column does not match release %', p_release;
  end if;
  for i in hdr + 1 .. jsonb_array_length(rows) - 1 loop
    r := rows -> i;
    continue when coalesce(btrim(r ->> c_leg), '') = '' or coalesce(btrim(r ->> c_cur), '') = '';
    insert into nfq_reference.cftr2_variant_list(release, legacy_name, protein_name, cdna_name, alt_names, alleles,
      allele_frequency, determination_previous, determination, changed_from_previous, source_file)
    values (p_release, btrim(r ->> c_leg, E' \u00a0\t'), nullif(btrim(r ->> c_prot), ''), nullif(btrim(r ->> c_cdna), ''),
      nullif(btrim(r ->> c_alt), ''), nullif(regexp_replace(coalesce(r ->> c_all, ''), '[^0-9]', '', 'g'), '')::int,
      nullif(btrim(r ->> c_freq), ''), nullif(btrim(r ->> c_prev), ''), btrim(r ->> c_cur), nullif(btrim(r ->> c_chg), ''), f)
    on conflict (release, legacy_name) do update set protein_name = excluded.protein_name, cdna_name = excluded.cdna_name,
      alt_names = excluded.alt_names, alleles = excluded.alleles, allele_frequency = excluded.allele_frequency,
      determination_previous = excluded.determination_previous, determination = excluded.determination,
      changed_from_previous = excluded.changed_from_previous, source_file = excluded.source_file, fetched_at = now();
    n := n + 1;
  end loop;
  insert into nfq_reference.source_snapshots(source, snapshot_label, snapshot_date, row_count, origin)
  values ('cftr2', 'CFTR2 ' || to_char(p_release, 'FMDD Mon YYYY'), p_release, n, f)
  on conflict (source, snapshot_date) do update set row_count = excluded.row_count, origin = excluded.origin, recorded_at = now();
  return n;
end $$;

-- Freeze the current ClinVar cache as a dated snapshot.
create or replace function public.nfq_clinvar_snapshot(p_date date default current_date)
returns integer language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  insert into nfq_reference.clinvar_snapshot(snapshot_date, variation_id, classification, review_status, stars)
  select p_date, variation_id, classification, review_status, stars from nfq_reference.clinvar_records
  on conflict (snapshot_date, variation_id) do update set classification = excluded.classification,
    review_status = excluded.review_status, stars = excluded.stars;
  get diagnostics n = row_count;
  insert into nfq_reference.source_snapshots(source, snapshot_label, snapshot_date, row_count, origin)
  values ('clinvar', 'ClinVar ' || to_char(p_date, 'FMDD Mon YYYY'), p_date, n, 'NCBI E-utilities')
  on conflict (source, snapshot_date) do update set row_count = excluded.row_count, recorded_at = now();
  return n;
end $$;

-- Record differences between two snapshots of one source.
create or replace function public.nfq_detect_source_changes(p_source text, p_from date, p_to date)
returns integer language plpgsql security definer set search_path = '' as $$
declare n int := 0; k int;
begin
  if p_source = 'cftr2' then
    insert into nfq_reference.source_changes(source, source_key, variant_id, change_kind, old_value, new_value, from_snapshot, to_snapshot)
    select 'cftr2', coalesce(b.legacy_name, a.legacy_name),
           (select v.id from public.variants v where btrim(coalesce(v.cftr2_legacy_name, v.legacy_name), E' \u00a0\t') = coalesce(b.legacy_name, a.legacy_name) limit 1),
           case when a.legacy_name is null then 'added' when b.legacy_name is null then 'removed' else 'reclassified' end,
           a.determination, b.determination, p_from, p_to
      from (select * from nfq_reference.cftr2_variant_list where release = p_from) a
      full join (select * from nfq_reference.cftr2_variant_list where release = p_to) b on a.legacy_name = b.legacy_name
     where a.legacy_name is null or b.legacy_name is null or a.determination is distinct from b.determination
    on conflict (source, source_key, change_kind, to_snapshot) do nothing;
    get diagnostics n = row_count;
  elsif p_source = 'clinvar' then
    insert into nfq_reference.source_changes(source, source_key, variant_id, change_kind, old_value, new_value, from_snapshot, to_snapshot)
    select 'clinvar', coalesce(b.variation_id, a.variation_id)::text,
           (select m.variant_id from nfq_reference.variant_clinvar_match m where m.variation_id = coalesce(b.variation_id, a.variation_id) limit 1),
           case when a.variation_id is null then 'added' when b.variation_id is null then 'removed'
                when a.classification is distinct from b.classification then 'reclassified' else 'review_changed' end,
           case when a.classification is distinct from b.classification or a.variation_id is null or b.variation_id is null
                then a.classification else a.review_status end,
           case when a.classification is distinct from b.classification or a.variation_id is null or b.variation_id is null
                then b.classification else b.review_status end,
           p_from, p_to
      from (select * from nfq_reference.clinvar_snapshot where snapshot_date = p_from) a
      full join (select * from nfq_reference.clinvar_snapshot where snapshot_date = p_to) b on a.variation_id = b.variation_id
     where a.variation_id is null or b.variation_id is null
        or a.classification is distinct from b.classification or a.review_status is distinct from b.review_status
    on conflict (source, source_key, change_kind, to_snapshot) do nothing;
    get diagnostics n = row_count;
  else
    raise exception 'Unknown source %', p_source;
  end if;
  return n;
end $$;

-- Interpretation tone shared by all witnesses.
create or replace function public.nfq_interpretation_tone(p text)
returns text language sql immutable set search_path = '' as $$
  select case
    when p is null or p ~* '^(no interpretation available|not provided)$' then null
    when p ~* '^cf-causing$' or p ~* '^(pathogenic|likely pathogenic|pathogenic/likely pathogenic)' then 'causing'
    when p ~* '^non cf-causing$' or p ~* '^(benign|likely benign|benign/likely benign)' then 'benign'
    when p ~* '^varying clinical consequence$' then 'varying'
    when p ~* '(uncertain|conflicting)' then 'uncertain'
    else null end
$$;

-- Side-by-side witnesses for one variant (public read: values are public catalogue fields and
-- official classifications; CFTR2 is reported as a determination with release, not the file).
create or replace function public.nfq_variant_sources(p_variant_id bigint)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v public.variants; c2 nfq_reference.cftr2_variant_list; c2prev nfq_reference.cftr2_variant_list; cv nfq_reference.clinvar_records;
        latest date; prev date; t_cat text; t_c2 text; t_cv text; official text[]; status text; changes jsonb;
begin
  select * into v from public.variants where id = p_variant_id;
  if not found then return null; end if;
  select max(snapshot_date) into latest from nfq_reference.source_snapshots where source = 'cftr2';
  select max(snapshot_date) into prev from nfq_reference.source_snapshots where source = 'cftr2' and snapshot_date < latest;
  select * into c2 from nfq_reference.cftr2_variant_list
   where release = latest and legacy_name = btrim(coalesce(v.cftr2_legacy_name, v.legacy_name), E' \u00a0\t');
  select * into c2prev from nfq_reference.cftr2_variant_list
   where release = prev and legacy_name = btrim(coalesce(v.cftr2_legacy_name, v.legacy_name), E' \u00a0\t');
  select c.* into cv from nfq_reference.variant_clinvar_match m join nfq_reference.clinvar_records c on c.variation_id = m.variation_id
   where m.variant_id = v.id;
  t_cat := public.nfq_interpretation_tone(v.final_determination);
  t_c2 := public.nfq_interpretation_tone(c2.determination);
  t_cv := public.nfq_interpretation_tone(cv.classification);
  official := array_remove(array[t_c2, t_cv], null);
  -- Disagreement = one witness says disease-causing and another says benign. CFTR2 "varying"
  -- alongside ClinVar "pathogenic" (e.g. R117H) is not a contradiction.
  status := case
    when cardinality(official) = 0 and t_cat is null then 'no_interpretation'
    when cardinality(official) = 0 then 'catalogue_only'
    when 'causing' = any(array_append(official, t_cat)) and 'benign' = any(array_append(official, t_cat)) then 'sources_disagree'
    when not exists (select 1 from unnest(official) o where o <> 'uncertain') then 'official_uncertain'
    when t_cat is null then 'official_only'
    else 'all_agree' end;
  select coalesce(jsonb_agg(jsonb_build_object('source', s.source, 'kind', s.change_kind, 'from', s.old_value, 'to', s.new_value,
           'fromSnapshot', s.from_snapshot, 'toSnapshot', s.to_snapshot, 'reviewed', s.review_status = 'acknowledged') order by s.to_snapshot desc), '[]'::jsonb)
    into changes from nfq_reference.source_changes s where s.variant_id = v.id;
  return jsonb_build_object(
    'variantId', v.id, 'status', status,
    'catalogue', jsonb_build_object('value', v.final_determination, 'tone', t_cat,
       'origin', case when c2.legacy_name is not null and c2.determination = v.final_determination then 'matches_cftr2'
                      when v.final_determination is null or v.final_determination = 'No interpretation available' then 'none'
                      else 'submitted' end),
    'cftr2', case when c2.legacy_name is null then jsonb_build_object('listed', false, 'release', latest)
             else jsonb_build_object('listed', true, 'value', c2.determination, 'tone', t_c2, 'release', latest,
               'previousValue', c2prev.determination, 'previousRelease', case when c2prev.legacy_name is not null then prev end,
               'newInRelease', c2prev.legacy_name is null and prev is not null, 'alleles', c2.alleles) end,
    'clinvar', case when cv.variation_id is null then jsonb_build_object('listed', false)
             else jsonb_build_object('listed', true, 'value', cv.classification, 'tone', t_cv, 'stars', cv.stars,
               'reviewStatus', cv.review_status, 'lastEvaluated', cv.last_evaluated, 'accession', cv.accession,
               'variationId', cv.variation_id, 'fetchedAt', cv.fetched_at) end,
    'changes', changes);
end $$;

revoke execute on function public.nfq_cftr2_ingest(bigint, date) from public, anon, authenticated;
revoke execute on function public.nfq_clinvar_snapshot(date) from public, anon, authenticated;
revoke execute on function public.nfq_detect_source_changes(text, date, date) from public, anon, authenticated;
grant execute on function public.nfq_variant_sources(bigint) to anon, authenticated;
