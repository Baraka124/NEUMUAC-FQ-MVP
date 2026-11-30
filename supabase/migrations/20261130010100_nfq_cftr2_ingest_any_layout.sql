-- CFTR2 ingest for every historical layout (2016-2026): header row and columns located by meaning
-- ("Variant"/"Mutation" wording, column order and embedded line breaks differ between releases).
create or replace function public.nfq_cftr2_ingest(p_net_response_id bigint, p_release date)
returns integer language plpgsql security definer set search_path = '' as $$
declare rows jsonb; f text; hdr int; h jsonb; n int := 0; r jsonb; i int;
        c_leg int; c_prot int; c_cdna int; c_alt int; c_all int; c_freq int; c_prev int; c_cur int; c_chg int;
begin
  select content::jsonb -> 'sheets' -> 0 -> 'rows', content::jsonb ->> 'file' into rows, f
    from net._http_response where id = p_net_response_id and status_code = 200;
  if rows is null then raise exception 'No CFTR2 response'; end if;
  select min(k) into hdr from generate_series(0, 30) k
   where exists (select 1 from jsonb_array_elements_text(rows -> k) c where c ilike '%legacy name%');
  if hdr is null then raise exception 'CFTR2 header row not found'; end if;
  h := rows -> hdr;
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

revoke execute on function public.nfq_cftr2_ingest(bigint, date) from public, anon, authenticated;
