-- The nightly reference check now watches the Swiss answer too. Each stored answer per regimen
-- becomes [EU, US, CH]. The first check after this compares against answers stored without CH, so
-- every genotype will show its Swiss answer as new: the change passport says "No answer before" →
-- the Swiss answer, per regimen, for the administrator to approve. Passport wording also names
-- regimens by active ingredient (as the app does since #486).

create or replace function nfq_audit.reference_compact(a bigint, b bigint)
returns jsonb language sql stable set search_path to '' as $function$
  select coalesce(jsonb_object_agg(r->>'id', jsonb_build_array(r->'eu'->>'status', r->'us'->>'status', r->'ch'->>'status')), '{}'::jsonb)
    from jsonb_array_elements(public.nfq_genotype_answer(a, b)->'regimens') r
$function$;

create or replace function nfq_audit.reference_word(s text)
returns text language sql immutable set search_path to '' as $function$
  select case s when 'eligible' then 'Within the label' when 'not_eligible' then 'Outside the label'
                when 'undetermined' then 'Cannot be decided' when 'check' then 'Check the label' else coalesce(s, 'No answer before') end
$function$;

create or replace function nfq_audit.reference_transitions(p_run bigint)
returns jsonb language sql stable set search_path to '' as $function$
  with d as (
    select k.key as regimen, role.name as role, c.before->k.key->>role.i as b, c.after->k.key->>role.i as a
      from nfq_audit.reference_change c
      cross join lateral jsonb_object_keys(c.before || c.after) k(key)
      cross join (values (0,'eu'),(1,'us'),(2,'ch')) role(i, name)
     where c.run_id = p_run),
  x as (select regimen, role, b, a, count(*) n from d where b is distinct from a group by 1, 2, 3, 4),
  named as (select x.*, case regimen when 'eti' then 'ETI' when 'alyftrek' then 'Vanza/teza/deu' when 'ivacaftor' then 'Ivacaftor'
                 when 'tezacaftor_ivacaftor' then 'Teza/iva' when 'lumacaftor_ivacaftor' then 'Luma/iva' else regimen end as label from x)
  select jsonb_build_object(
    'impact', coalesce((select jsonb_agg(jsonb_build_object('regimenId', regimen, 'role', role, 'before', nfq_audit.reference_word(b),
                 'after', nfq_audit.reference_word(a) || ' (' || to_char(n, 'FM999,999') || ' genotype' || case when n = 1 then '' else 's' end || ')')
                 order by regimen, role, n desc) from (select * from named order by n desc limit 26) q), '[]'::jsonb)
             || coalesce((select jsonb_agg(distinct jsonb_build_object('regimenId', regimen, 'role', 'sns', 'before', 'Follows the EU answer',
                 'after', 'Follows the EU answer: check the SNS financing for the new answer')) from named where role = 'eu'), '[]'::jsonb),
    'before', 'Accepted answers: ' || coalesce((select string_agg(label || ' · ' || upper(role) || ': ' || nfq_audit.reference_word(b) || ' (' || to_char(n, 'FM999,999') || ')', '; ' order by label, role, n desc) from named), '—') || '.',
    'after', 'Answers now: ' || coalesce((select string_agg(label || ' · ' || upper(role) || ': ' || nfq_audit.reference_word(b) || ' → ' || nfq_audit.reference_word(a) || ' (' || to_char(n, 'FM999,999') || ')', '; ' order by label, role, n desc) from named), '—') || '.')
$function$;

do $$
declare g int; v jsonb;
begin
  select id into g from public.variants where legacy_name = 'G542X' limit 1;
  v := nfq_audit.reference_compact(g, g);
  if jsonb_array_length(v->'eti') <> 3 or v->'eti'->>2 <> 'not_eligible' then raise exception 'compact: CH missing'; end if;
end $$;
