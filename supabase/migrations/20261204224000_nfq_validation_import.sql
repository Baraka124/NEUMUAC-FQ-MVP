-- Validation study: record many MDT decisions at once (for example the unit's past MDT cases).
-- Each row names the two alleles as written in the report; a name must resolve to exactly one
-- catalogue record, otherwise the row is refused with the candidates. Rows are recorded through
-- public.nfq_validation_record, so the platform's EU answer is frozen exactly as for a single case.
-- A dry run resolves and checks every row without recording anything. Study codes only.
create or replace function nfq_audit.resolve_allele(p_name text)
returns jsonb language sql stable security definer set search_path to '' as $$
  with hits as (
    select distinct v.id, v.legacy_name from nfq_reference.variant_name_index i join public.variants v on v.id = i.variant_id
     where i.key = nfq_reference.name_key(btrim(coalesce(p_name, ''))) and coalesce(v.data_status, '') <> 'quarantined')
  select case (select count(*) from hits)
    when 1 then (select jsonb_build_object('id', id, 'name', legacy_name) from hits)
    when 0 then jsonb_build_object('problem', 'not found in the catalogue')
    else jsonb_build_object('problem', 'matches several records: ' || (select string_agg(legacy_name, ', ' order by legacy_name) from hits)) end
$$;
revoke all on function nfq_audit.resolve_allele(text) from public, anon, authenticated;

create or replace function public.nfq_validation_import(p_rows jsonb, p_dry_run boolean default true)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare actor uuid := auth.uid(); r jsonb; n int := 0; out jsonb := '[]'::jsonb; a jsonb; b jsonb; mdt jsonb; k text;
  code text; status text; msg text; recorded int := 0; refused int := 0; seen text[] := '{}';
begin
  if actor is null or coalesce(public.nfq_member_role(actor), '') not in ('reviewer','administrator') then
    raise exception 'Only reviewers can record validation cases' using errcode = '42501';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 or jsonb_array_length(p_rows) > 500 then
    raise exception 'Send 1 to 500 rows' using errcode = '22023';
  end if;
  for r in select value from jsonb_array_elements(p_rows) loop
    n := n + 1; code := upper(btrim(coalesce(r->>'caseCode', ''))); status := 'ready'; msg := null;
    a := nfq_audit.resolve_allele(r->>'allele1'); b := nfq_audit.resolve_allele(r->>'allele2');
    mdt := '{}'::jsonb;
    foreach k in array array['eti','alyftrek','ivacaftor','tezacaftor_ivacaftor','lumacaftor_ivacaftor'] loop
      if nullif(btrim(coalesce(r->>k, '')), '') is not null then mdt := mdt || jsonb_build_object(k, lower(btrim(r->>k))); end if;
    end loop;
    if code !~ '^[A-Z0-9][A-Z0-9-]{2,23}$' then status := 'refused'; msg := 'Study code must be 3-24 letters, digits or hyphens.';
    elsif a ? 'problem' then status := 'refused'; msg := 'Allele 1 "' || coalesce(r->>'allele1', '') || '" ' || (a->>'problem') || '.';
    elsif b ? 'problem' then status := 'refused'; msg := 'Allele 2 "' || coalesce(r->>'allele2', '') || '" ' || (b->>'problem') || '.';
    elsif mdt = '{}'::jsonb then status := 'refused'; msg := 'No MDT decision recorded for any medicine.';
    elsif exists (select 1 from jsonb_each_text(mdt) e where e.value not in ('eligible','not_eligible')) then
      status := 'refused'; msg := 'Decisions must be eligible or not_eligible.';
    elsif exists (select 1 from nfq_audit.validation_cases c where c.case_code = code) then status := 'refused'; msg := 'This study code is already recorded.';
    elsif code = any(seen) then status := 'refused'; msg := 'This study code appears twice in the file.';
    elsif not p_dry_run then
      begin
        perform public.nfq_validation_record(code, (a->>'id')::bigint, (b->>'id')::bigint, mdt);
        status := 'recorded';
      exception when others then status := 'refused'; msg := sqlerrm;
      end;
    end if;
    seen := seen || code;
    if status = 'refused' then refused := refused + 1; elsif status = 'recorded' then recorded := recorded + 1; end if;
    out := out || jsonb_build_array(jsonb_build_object('row', n, 'caseCode', code, 'status', status, 'message', msg,
      'allele1', a->>'name', 'allele2', b->>'name', 'mdt', mdt));
  end loop;
  return jsonb_build_object('dryRun', p_dry_run, 'rows', out, 'recorded', recorded, 'refused', refused, 'ready', n - refused - recorded);
end $$;
revoke all on function public.nfq_validation_import(jsonb, boolean) from public, anon;
grant execute on function public.nfq_validation_import(jsonb, boolean) to authenticated;
