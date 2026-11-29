-- ClinVar (NCBI) reference cache for CFTR, fetched in-database via E-utilities.
-- ClinVar is a public-domain NCBI resource; classifications are stored with review
-- status, star level and evaluation date, and matched to catalogue variants by HGVS cDNA.

create table if not exists nfq_reference.clinvar_records(
  variation_id bigint primary key,
  accession text not null,
  title text not null,
  cdna text,
  protein_change text,
  classification text,
  review_status text,
  stars smallint,
  last_evaluated date,
  fetched_at timestamptz not null default now());
alter table nfq_reference.clinvar_records enable row level security;
create index if not exists clinvar_records_cdna_idx on nfq_reference.clinvar_records(cdna);

-- ClinVar review status -> star level (NCBI definition).
create or replace function public.nfq_clinvar_stars(p text)
returns smallint language sql immutable set search_path = '' as $$
  select case lower(coalesce(p,''))
    when 'practice guideline' then 4
    when 'reviewed by expert panel' then 3
    when 'criteria provided, multiple submitters, no conflicts' then 2
    when 'criteria provided, conflicting classifications' then 1
    when 'criteria provided, single submitter' then 1
    else 0 end::smallint
$$;

-- HGVS cDNA normalised for matching: trims, drops deleted/duplicated base letters
-- ("c.1521_1523delCTT" -> "c.1521_1523del"), which current HGVS omits.
create or replace function public.nfq_hgvs_cdna_key(p text)
returns text language sql immutable set search_path = '' as $$
  select nullif(regexp_replace(regexp_replace(lower(btrim(coalesce(p,''))), '\s+', '', 'g'),
                '(del|dup)[acgt]+$', '\1'), '')
$$;

create or replace function public.nfq_clinvar_ingest(p_net_response_id bigint)
returns integer language plpgsql security definer set search_path = '' as $$
declare j jsonb; uid text; d jsonb; n int := 0; cdna text;
begin
  select content::jsonb -> 'result' into j from net._http_response where id = p_net_response_id and status_code = 200;
  if j is null then return 0; end if;
  for uid in select jsonb_array_elements_text(j -> 'uids') loop
    d := j -> uid;
    cdna := (select x ->> 'cdna_change' from jsonb_array_elements(d -> 'variation_set') x limit 1);
    if cdna is null or cdna = '' then
      cdna := substring(d ->> 'title' from ':(c\.[^ ]+)');
    end if;
    insert into nfq_reference.clinvar_records(variation_id, accession, title, cdna, protein_change, classification, review_status, stars, last_evaluated)
    values (uid::bigint, d ->> 'accession', d ->> 'title', cdna, nullif(d ->> 'protein_change',''),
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

revoke execute on function public.nfq_clinvar_ingest(bigint) from public, anon, authenticated;
