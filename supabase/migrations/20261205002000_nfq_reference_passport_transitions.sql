-- A passport drafted by the before-and-after check describes each change as a transition, the
-- way a clinician reads it: "Check the label → Outside the label: 3,309 genotypes". The first
-- drafting grouped the before and after columns separately, so a reader saw "Check the label
-- (3309) · Check the label (1026)" with no link to where each group went. The impact, before and
-- after texts are now built per transition, by one function used both when drafting and to
-- re-draft a passport that is still a draft (passport 5, of the US-label release).

create function nfq_audit.reference_transitions(p_run bigint) returns jsonb
language sql stable set search_path to '' as $$
  with d as (
    select k.key as regimen, role.name as role, c.before->k.key->>role.i as b, c.after->k.key->>role.i as a
      from nfq_audit.reference_change c
      cross join lateral jsonb_object_keys(c.before || c.after) k(key)
      cross join (values (0,'eu'),(1,'us')) role(i, name)
     where c.run_id = p_run),
  x as (select regimen, role, b, a, count(*) n from d where b is distinct from a group by 1, 2, 3, 4),
  named as (select x.*, case regimen when 'eti' then 'ETI' when 'alyftrek' then 'Alyftrek' when 'ivacaftor' then 'Ivacaftor'
                 when 'tezacaftor_ivacaftor' then 'Tez/iva' when 'lumacaftor_ivacaftor' then 'Lum/iva' else regimen end as label from x)
  select jsonb_build_object(
    'impact', coalesce((select jsonb_agg(jsonb_build_object('regimenId', regimen, 'role', role, 'before', nfq_audit.reference_word(b),
                 'after', nfq_audit.reference_word(a) || ' (' || to_char(n, 'FM999,999') || ' genotype' || case when n = 1 then '' else 's' end || ')')
                 order by regimen, role, n desc) from (select * from named order by n desc limit 26) q), '[]'::jsonb)
             || coalesce((select jsonb_agg(distinct jsonb_build_object('regimenId', regimen, 'role', 'sns', 'before', 'Follows the EU answer',
                 'after', 'Follows the EU answer: check the SNS financing for the new answer')) from named where role = 'eu'), '[]'::jsonb),
    'before', 'Accepted answers: ' || coalesce((select string_agg(label || ' · ' || upper(role) || ': ' || nfq_audit.reference_word(b) || ' (' || to_char(n, 'FM999,999') || ')', '; ' order by label, role, n desc) from named), '—') || '.',
    'after', 'Answers now: ' || coalesce((select string_agg(label || ' · ' || upper(role) || ': ' || nfq_audit.reference_word(b) || ' → ' || nfq_audit.reference_word(a) || ' (' || to_char(n, 'FM999,999') || ')', '; ' order by label, role, n desc) from named), '—') || '.')
$$;

-- Drafting uses the transitions.
do $$
declare def text := pg_get_functiondef('nfq_audit.reference_draft_passport(bigint)'::regprocedure);
        a int := position('  with d as (' in def);
        b int := position('  if impact is null or jsonb_array_length(impact) = 0 then return null; end if;' in def);
        c int := position('  select string_agg(REGIMEN' in def);
        e int := position('  insert into nfq_audit.change_passport' in def);
begin
  if a = 0 or b = 0 or c = 0 or e = 0 or not (a < b and b < c and c < e) then raise exception 'reference_draft_passport has changed; patch not applied'; end if;
  def := substr(def, 1, a - 1)
      || '  impact := nfq_audit.reference_transitions(p_run)->''impact'';' || chr(10)
      || '  select array_agg(distinct s.key) into keys from jsonb_array_elements(impact) i join nfq_reference.source_registry s on s.regimen_id = i->>''regimenId'' and s.role = i->>''role'';' || chr(10)
      || substr(def, b, c - b)
      || '  before_t := nfq_audit.reference_transitions(p_run)->>''before''; after_t := nfq_audit.reference_transitions(p_run)->>''after'';' || chr(10)
      || substr(def, e);
  def := replace(def, '''Accepted answers: '' || coalesce(before_t, ''—'') || ''.''', 'before_t');
  def := replace(def, '''Answers now: '' || coalesce(after_t, ''—'') || ''.''', 'after_t');
  execute def;
  if position('reference_transitions' in pg_get_functiondef('nfq_audit.reference_draft_passport(bigint)'::regprocedure)) = 0 then raise exception 'drafting not patched'; end if;
end $$;

-- Re-draft passport 5 (still a draft) with the transitions.
update nfq_audit.change_passport p set
  impact = t->'impact', before_text = left(t->>'before', 2000), after_text = left(t->>'after', 2000)
  from (select nfq_audit.reference_transitions(4) t) q
 where p.status = 'draft' and p.reference_run_id = 4 and p.id = (select passport_id from nfq_audit.reference_run where id = 4);
