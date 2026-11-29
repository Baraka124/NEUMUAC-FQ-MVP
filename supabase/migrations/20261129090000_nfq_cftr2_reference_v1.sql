-- Official CFTR2 variant list (cftr2.org "Variant List History"), fetched by the
-- nfq-cftr2-sync edge function after accepting the CFTR2 site usage agreement on the
-- project owner's instruction (2026-11-29). Permitted use per CFTR2: clinical, research
-- and educational. Kept as a non-public reference table for verifying the catalogue.

create table if not exists nfq_reference.cftr2_variant_list(
  release date not null,
  legacy_name text not null,
  protein_name text,
  cdna_name text,
  alt_names text,
  alleles integer,
  allele_frequency text,
  determination_previous text,
  determination text not null,
  changed_from_previous text,
  source_file text not null,
  fetched_at timestamptz not null default now(),
  primary key (release, legacy_name));
alter table nfq_reference.cftr2_variant_list enable row level security;

create or replace function public.nfq_cftr2_ingest(p_net_response_id bigint, p_release date)
returns integer language plpgsql security definer set search_path = '' as $$
declare rows jsonb; f text; hdr int; n int := 0; r jsonb; i int;
begin
  select content::jsonb -> 'sheets' -> 0 -> 'rows', content::jsonb ->> 'file' into rows, f
    from net._http_response where id = p_net_response_id and status_code = 200;
  if rows is null then raise exception 'No CFTR2 response'; end if;
  select min(k) into hdr from generate_series(0, 30) k where rows -> k ->> 0 = 'Variant legacy name';
  if hdr is null or rows -> hdr ->> 7 !~ ('final determination .*' || extract(year from p_release)) then
    raise exception 'Unexpected CFTR2 sheet layout';
  end if;
  for i in hdr + 1 .. jsonb_array_length(rows) - 1 loop
    r := rows -> i;
    continue when coalesce(btrim(r ->> 0), '') = '' or coalesce(btrim(r ->> 7), '') = '';
    insert into nfq_reference.cftr2_variant_list(release, legacy_name, protein_name, cdna_name, alt_names, alleles,
      allele_frequency, determination_previous, determination, changed_from_previous, source_file)
    values (p_release, btrim(r ->> 0), nullif(btrim(r ->> 1), ''), nullif(btrim(r ->> 2), ''), nullif(btrim(r ->> 3), ''),
      nullif(regexp_replace(coalesce(r ->> 4, ''), '[^0-9]', '', 'g'), '')::int, nullif(btrim(r ->> 5), ''),
      nullif(btrim(r ->> 6), ''), btrim(r ->> 7), nullif(btrim(r ->> 8), ''), f)
    on conflict (release, legacy_name) do update set protein_name = excluded.protein_name, cdna_name = excluded.cdna_name,
      alt_names = excluded.alt_names, alleles = excluded.alleles, allele_frequency = excluded.allele_frequency,
      determination_previous = excluded.determination_previous, determination = excluded.determination,
      changed_from_previous = excluded.changed_from_previous, source_file = excluded.source_file, fetched_at = now();
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function public.nfq_cftr2_ingest(bigint, date) from public, anon, authenticated;
