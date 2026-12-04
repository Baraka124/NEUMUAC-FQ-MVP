-- I507del carried "c.1521_1523delCTT" among its aliases. That is F508del's own cDNA name: F508del
-- deletes CTT at c.1521_1523; I507del deletes ATC at c.1519_1521 (also written c.1516_1518delATC),
-- as its record already states. With the wrong alias, F508del's cDNA name resolved to two records
-- (found by the validation import, which refuses ambiguous names). The only cDNA collision in the
-- catalogue. ClinVar: NM_000492.4:c.1519_1521del (p.Ile507del); NM_000492.4:c.1521_1523del (p.Phe508del).
-- The CFTR2 snapshot of 30 Jan 2026 carries the same alias for I507del (the 2024 release did not); a
-- recorded source is not edited, and the lookups prefer a record's own name over an alias.
create or replace function nfq_audit.resolve_allele(p_name text)
returns jsonb language sql stable security definer set search_path to '' as $$
  -- Same rule as the search (nfq_variant_resolve): a record's own name (legacy, cDNA, protein) wins
  -- over another record's alias; only if no record owns the name do aliases count.
  with hits as (
    select distinct v.id, v.legacy_name, (i.kind in ('legacy','cdna','protein')) as own
      from nfq_reference.variant_name_index i join public.variants v on v.id = i.variant_id
     where i.key = nfq_reference.name_key(btrim(coalesce(p_name, ''))) and coalesce(v.data_status, '') <> 'quarantined'),
  best as (select distinct id, legacy_name from hits where own or not exists (select 1 from hits h where h.own))
  select case (select count(*) from best)
    when 1 then (select jsonb_build_object('id', id, 'name', legacy_name) from best)
    when 0 then jsonb_build_object('problem', 'not found in the catalogue')
    else jsonb_build_object('problem', 'matches several records: ' || (select string_agg(legacy_name, ', ' order by legacy_name) from best)) end
$$;

do $$
declare n int;
begin
  perform set_config('nfq.change_reason', 'I507del: removed the alias c.1521_1523delCTT (F508del''s cDNA name); checked against ClinVar 4 Dec 2026', true);
  update public.variants
     set alt_names = btrim(regexp_replace(regexp_replace(alt_names, '\s*,?\s*c\.1521_1523delCTT\s*', '', 'g'), '^,\s*|\s*,$', '', 'g'))
   where id = 14 and legacy_name = 'I507del' and alt_names like '%c.1521_1523delCTT%';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'expected to fix 1 record, got %', n; end if;
end $$;
refresh materialized view nfq_reference.variant_name_index;
do $$ begin
  if nfq_audit.resolve_allele('c.1521_1523delCTT')->>'name' is distinct from 'F508del'
     or nfq_audit.resolve_allele('c.1519_1521del')->>'name' is distinct from 'I507del' then
    raise exception 'c.1521_1523delCTT or c.1519_1521del does not resolve to its own record';
  end if;
  if exists (select 1 from nfq_reference.variant_name_index i join public.variants v on v.id = i.variant_id
              where i.origin = 'catalogue' and v.id = 14 and i.key = nfq_reference.name_key('c.1521_1523delCTT')) then
    raise exception 'the catalogue alias is still there';
  end if;
end $$;
insert into nfq_audit.corrective_action (found_on, closed_at, kind, trigger, title, problem, action, effect, variant_ids, migration, source)
values ('2026-12-04', now(), 'catalogue', 'automated_check', 'I507del carried F508del''s cDNA name as an alias',
  'c.1521_1523delCTT (F508del) also resolved to I507del, so a search or an import by that name was ambiguous.',
  'Alias removed; the name index refreshed. Found by the validation import, which refuses names that match several records.',
  null, array[14,18]::bigint[], '20261204225000_nfq_fix_i507del_alias', 'ClinVar: NM_000492.4:c.1519_1521del (p.Ile507del); NM_000492.4:c.1521_1523del (p.Phe508del)');
