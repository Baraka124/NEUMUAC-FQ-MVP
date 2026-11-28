-- Applied to project oxlkisjwfarseyqgeyuw on 2026-11-25 (accuracy audit vs CFTR2 30-Jan-2026 and Burgel 2025). Recorded here so the repo reflects the live schema.
create schema if not exists nfq_audit;
create schema if not exists nfq_reference;
revoke all on schema nfq_audit, nfq_reference from public, anon, authenticated;
create or replace function nfq_audit.expand_ids(p text) returns table(id bigint) language sql immutable as $f$
  select generate_series(split_part(r,'-',1)::bigint, coalesce(nullif(split_part(r,'-',2),''),split_part(r,'-',1))::bigint)
  from unnest(string_to_array(p,',')) r $f$;
create table nfq_audit.variants_before_20261125 as select * from public.variants;
create table nfq_audit.variant_corrections_20261125(id bigserial primary key, variant_id bigint, action text, field text, old_value text, new_value text, reason text, source text, logged_at timestamptz default now());
create table nfq_audit.variants_removed_20261125(variant_id bigint primary key, legacy_name text, action text, merged_into bigint, reason text, row_data jsonb);
create table nfq_audit.references_moved_20261125(tbl text, col text, old_variant_id bigint, new_variant_id bigint, outcome text, row_data jsonb);