-- Automatic source refresh v1 (called by the nfq-source-refresh edge function with the service role).
-- New CFTR2 releases and ClinVar updates become dated snapshots; differences go to the change log
-- for review. The catalogue is never overwritten.

create or replace function public.nfq_source_latest_snapshot(p_source text)
returns date language sql stable security definer set search_path = '' as $$
  select max(snapshot_date) from nfq_reference.source_snapshots where source = p_source
$$;

-- CFTR2 rows as parsed by the edge function (sheet rows, header found by meaning).
create or replace function public.nfq_cftr2_ingest_rows(p_rows jsonb, p_release date, p_file text)
returns integer language plpgsql security definer set search_path = '' as $$
declare hdr int; h jsonb; n int := 0; r jsonb; i int;
        c_leg int; c_prot int; c_cdna int; c_alt int; c_all int; c_freq int; c_prev int; c_cur int; c_chg int;
begin
  if jsonb_typeof(p_rows) <> 'array' then raise exception 'rows must be an array'; end if;
  select min(k) into hdr from generate_series(0, least(30, jsonb_array_length(p_rows) - 1)) k
   where exists (select 1 from jsonb_array_elements_text(p_rows -> k) c where c ilike '%legacy name%');
  if hdr is null then raise exception 'CFTR2 header row not found'; end if;
  h := p_rows -> hdr;
  select min(k) filter (where h ->> k ilike '%legacy name%'),
         min(k) filter (where h ->> k ilike '%protein name%'),
         min(k) filter (where h ->> k ilike '%cdna name%'),
         min(k) filter (where h ->> k ilike '%alternative names%'),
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
  for i in hdr + 1 .. jsonb_array_length(p_rows) - 1 loop
    r := p_rows -> i;
    continue when coalesce(btrim(r ->> c_leg), '') = '' or coalesce(btrim(r ->> c_cur), '') = '';
    insert into nfq_reference.cftr2_variant_list(release, legacy_name, protein_name, cdna_name, alt_names, alleles,
      allele_frequency, determination_previous, determination, changed_from_previous, source_file)
    values (p_release, btrim(r ->> c_leg, E'  \t'), nullif(btrim(r ->> c_prot), ''), nullif(btrim(r ->> c_cdna), ''),
      nullif(btrim(r ->> c_alt), ''), nullif(regexp_replace(coalesce(r ->> c_all, ''), '[^0-9]', '', 'g'), '')::int,
      nullif(btrim(r ->> c_freq), ''), nullif(btrim(r ->> c_prev), ''), btrim(r ->> c_cur), nullif(btrim(r ->> c_chg), ''), p_file)
    on conflict (release, legacy_name) do update set protein_name = excluded.protein_name, cdna_name = excluded.cdna_name,
      alt_names = excluded.alt_names, alleles = excluded.alleles, allele_frequency = excluded.allele_frequency,
      determination_previous = excluded.determination_previous, determination = excluded.determination,
      changed_from_previous = excluded.changed_from_previous, source_file = excluded.source_file, fetched_at = now();
    n := n + 1;
  end loop;
  insert into nfq_reference.source_snapshots(source, snapshot_label, snapshot_date, row_count, origin)
  values ('cftr2', 'CFTR2 ' || to_char(p_release, 'FMDD Mon YYYY'), p_release, n, p_file)
  on conflict (source, snapshot_date) do update set row_count = excluded.row_count, origin = excluded.origin, recorded_at = now();
  return n;
end $$;

-- ClinVar esummary "result" object (up to 500 records) into the current cache.
create or replace function public.nfq_clinvar_ingest_result(p_result jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare uid text; d jsonb; n int := 0; cdna text;
begin
  for uid in select jsonb_array_elements_text(p_result -> 'uids') loop
    continue when uid !~ '^[0-9]{1,12}$';
    d := p_result -> uid;
    continue when d is null or d ? 'error';
    cdna := (select x ->> 'cdna_change' from jsonb_array_elements(d -> 'variation_set') x limit 1);
    if cdna is null or cdna = '' then cdna := substring(d ->> 'title' from ':(c\.[^ ]+)'); end if;
    insert into nfq_reference.clinvar_records(variation_id, accession, title, cdna, protein_change, classification, review_status, stars, last_evaluated)
    values (uid::bigint, d ->> 'accession', d ->> 'title', public.nfq_hgvs_cdna_key(cdna), nullif(d ->> 'protein_change',''),
      nullif(d -> 'germline_classification' ->> 'description',''),
      nullif(d -> 'germline_classification' ->> 'review_status',''),
      public.nfq_clinvar_stars(d -> 'germline_classification' ->> 'review_status'),
      case when (d -> 'germline_classification' ->> 'last_evaluated') ~ '^[12][0-9]{3}/' then
        to_date(substring(d -> 'germline_classification' ->> 'last_evaluated' from '^([0-9/]+)'), 'YYYY/MM/DD') end)
    on conflict (variation_id) do update set accession = excluded.accession, title = excluded.title, cdna = excluded.cdna,
      protein_change = excluded.protein_change, classification = excluded.classification, review_status = excluded.review_status,
      stars = excluded.stars, last_evaluated = excluded.last_evaluated, fetched_at = now();
    n := n + 1;
  end loop;
  return n;
end $$;

-- After a refresh: match, snapshot, detect changes against the previous snapshot of each source,
-- and re-record the CFTR2 check on every catalogue variant.
create or replace function public.nfq_source_refresh_finalize(p_clinvar_date date)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare c_prev date; c_last date; c_before date; cv_prev date; m jsonb; snap int; ch_cv int := 0; ch_c2 int := 0;
begin
  m := public.nfq_clinvar_match_all();
  select max(snapshot_date) into cv_prev from nfq_reference.source_snapshots where source = 'clinvar' and snapshot_date < p_clinvar_date;
  snap := public.nfq_clinvar_snapshot(p_clinvar_date);
  if cv_prev is not null then ch_cv := public.nfq_detect_source_changes('clinvar', cv_prev, p_clinvar_date); end if;
  select max(snapshot_date) into c_last from nfq_reference.source_snapshots where source = 'cftr2';
  select max(snapshot_date) into c_before from nfq_reference.source_snapshots where source = 'cftr2' and snapshot_date < c_last;
  if c_before is not null then ch_c2 := public.nfq_detect_source_changes('cftr2', c_before, c_last); end if;
  update public.variants v
     set field_provenance = coalesce(v.field_provenance, '{}'::jsonb) || jsonb_build_object('cftr2', jsonb_build_object(
           'status', k.status, 'release', k.cftr2_release, 'official_determination', k.cftr2_determination,
           'source', 'CFTR2 variant list ' || coalesce(k.cftr2_release::text, '(not listed)'), 'verified_at', now()))
    from nfq_reference.cftr2_catalogue_check k
   where k.variant_id = v.id
     and (v.field_provenance -> 'cftr2' ->> 'status' is distinct from k.status
          or (v.field_provenance -> 'cftr2' ->> 'release') is distinct from k.cftr2_release::text);
  return jsonb_build_object('clinvar_match', m, 'clinvar_snapshot', snap, 'clinvar_changes', ch_cv,
    'cftr2_latest', c_last, 'cftr2_changes', ch_c2, 'finished_at', now());
end $$;

-- The CFTR2 check view must follow the newest release.
create or replace view nfq_reference.cftr2_catalogue_check as
select v.id variant_id, v.legacy_name, v.final_determination catalogue_determination,
       c.determination cftr2_determination, c.release cftr2_release, c.alleles cftr2_alleles,
       v.clinvar_significance, v.clinvar_stars,
       case when c.legacy_name is null then 'not_in_cftr2'
            when c.determination = v.final_determination then 'matches_official'
            else 'differs_from_official' end as status
  from public.variants v
  left join nfq_reference.cftr2_variant_list c
    on c.release = (select max(snapshot_date) from nfq_reference.source_snapshots where source = 'cftr2')
   and c.legacy_name = btrim(coalesce(v.cftr2_legacy_name, v.legacy_name), E'  \t');

-- Pending source changes for curators (members read; reviewers acknowledge).
create or replace function public.nfq_source_changes_worklist(p_limit int default 100)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or public.nfq_member_role(auth.uid()) is null then
    raise exception 'Membership required' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(to_jsonb(w) order by w.to_snapshot desc, w.id) from (
    select s.id, s.source, s.source_key, s.variant_id, v.legacy_name, v.final_determination as catalogue_value,
           s.change_kind, s.old_value, s.new_value, s.from_snapshot, s.to_snapshot
      from nfq_reference.source_changes s join public.variants v on v.id = s.variant_id
     where s.review_status = 'pending' and s.change_kind in ('reclassified','removed','review_changed')
     order by s.to_snapshot desc, s.id
     limit greatest(1, least(coalesce(p_limit, 100), 300))) w), '[]'::jsonb);
end $$;

create or replace function public.nfq_source_change_acknowledge(p_id bigint)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null or public.nfq_member_role(uid) not in ('reviewer','administrator') then
    raise exception 'Reviewer access is required' using errcode = '42501'; end if;
  update nfq_reference.source_changes set review_status = 'acknowledged', reviewed_by = uid, reviewed_at = now()
   where id = p_id and review_status = 'pending';
  if not found then raise exception 'Change not found or already acknowledged' using errcode = 'P0002'; end if;
  return jsonb_build_object('id', p_id, 'acknowledgedAt', now());
end $$;

revoke execute on function public.nfq_source_latest_snapshot(text) from public, anon, authenticated;
revoke execute on function public.nfq_cftr2_ingest_rows(jsonb, date, text) from public, anon, authenticated;
revoke execute on function public.nfq_clinvar_ingest_result(jsonb) from public, anon, authenticated;
revoke execute on function public.nfq_source_refresh_finalize(date) from public, anon, authenticated;
revoke execute on function public.nfq_source_changes_worklist(int) from public, anon;
revoke execute on function public.nfq_source_change_acknowledge(bigint) from public, anon;
grant execute on function public.nfq_source_latest_snapshot(text), public.nfq_cftr2_ingest_rows(jsonb, date, text),
  public.nfq_clinvar_ingest_result(jsonb), public.nfq_source_refresh_finalize(date) to service_role;
grant execute on function public.nfq_source_changes_worklist(int), public.nfq_source_change_acknowledge(bigint) to authenticated;
