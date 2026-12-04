-- Genotype answer v5: an allele named in the EU Alyftrek product information (section 5.1, Table 4)
-- is not class I for the EU rule. The table lists mutations responsive to vanzacaftor/tezacaftor/
-- deutivacaftor; a response requires a CFTR protein, and the EU texts define class I as mutations
-- producing none. Table 4 was checked against the EMA product information on 3 Dec 2026
-- (nfq_reference.ema_alyftrek_table4).
--
-- Before v5, 22 variants that Table 4 names got no EU answer from the platform: 21 "undetermined"
-- (711+3A->G and 20 complex alleles, e.g. F508C;S1251N) and E831X "not eligible" (recorded class I;
-- Burgel 2025 also groups it as exceptional class I, probably ETI-responsive).
-- Table 4 ranks with a recorded class and above a prediction from the HGVS change.

-- 1. Each allele carries its Table 4 entry.
do $$
declare f text := pg_get_functiondef('nfq_audit.genotype_allele'::regproc); g text;
begin
  g := replace(f, $x$    'complex', nfq_audit.complex_allele(v.id),$x$,
$x$    'complex', nfq_audit.complex_allele(v.id),
    'euTable4', (select jsonb_build_object('name', t.name, 'splice', t.noncanonical_splice, 'clinical', t.clinical, 'checkedOn', t.checked_on)
                   from nfq_reference.ema_alyftrek_table4 t
                   join nfq_reference.variant_name_index i on i.key = t.match_key
                  where i.variant_id = v.id
                  order by t.clinical desc limit 1),$x$);
  if g = f then raise exception 'genotype_allele: complex line not found'; end if;
  execute g;
end $$;

-- 2. The EU rule uses it.
do $$
declare f text := pg_get_functiondef('public.nfq_genotype_answer'::regproc); g text; n int := 0;
  procedure_step text;
begin
  g := f;
  -- a new flag
  procedure_step := $x$nonI_cis boolean := false;$x$;
  if position(procedure_step in g) = 0 then raise exception 'v5: declare not found'; end if;
  g := replace(g, procedure_step, $x$nonI_cis boolean := false; nonI_t4 boolean := false;$x$);
  -- Table 4 is checked before the class: listed means not class I.
  procedure_step := $x$    cls := x->>'cftrClass'; pc := x->'predictedNull'->>'category';
    if cx_null then cls := 'I';$x$;
  if position(procedure_step in g) = 0 then raise exception 'v5: class step not found'; end if;
  g := replace(g, procedure_step, $x$    cls := x->>'cftrClass'; pc := x->'predictedNull'->>'category';
    if jsonb_typeof(x->'euTable4') = 'object' then
      if nonI is null or nonI_pred then nonI := i; nonI_pred := false; nonI_cis := false; nonI_t4 := true; end if;
      continue;
    end if;
    if cx_null then cls := 'I';$x$);
  -- a recorded non-I class or a cis F508del allele resets the Table 4 flag when it takes over
  procedure_step := $x$if nonI is null or nonI_pred then nonI := i; nonI_pred := false; nonI_cis := true; end if;$x$;
  if position(procedure_step in g) = 0 then raise exception 'v5: cis step not found'; end if;
  g := replace(g, procedure_step, $x$if nonI is null or nonI_pred then nonI := i; nonI_pred := false; nonI_cis := true; nonI_t4 := false; end if;$x$);
  procedure_step := $x$elsif cls <> 'I' and (nonI is null or nonI_pred) then nonI := i; nonI_pred := false; nonI_cis := false; end if;$x$;
  if position(procedure_step in g) = 0 then raise exception 'v5: class branch not found'; end if;
  g := replace(g, procedure_step, $x$elsif cls <> 'I' and (nonI is null or nonI_pred) then nonI := i; nonI_pred := false; nonI_cis := false; nonI_t4 := false; end if;$x$);
  -- the basis says why
  procedure_step := $x$    eu_basis := case
      when nonI_cis then$x$;
  if position(procedure_step in g) = 0 then raise exception 'v5: basis not found'; end if;
  g := replace(g, procedure_step, $x$    eu_basis := case
      when nonI_t4 then 'Allele ' || nonI || ' (' || (al[nonI]->>'legacyName') || ') is named in the Alyftrek EU product information (section 5.1, Table 4) as responsive' ||
        case when (al[nonI]->'euTable4'->>'splice')::boolean then ' (non-canonical splice variant)' else '' end ||
        ': a CFTR protein is made, so it is not class I.'
      when nonI_cis then$x$);
  -- the rule version
  if position($x$'rule', 'genotype-answer-v4'$x$ in g) = 0 then raise exception 'v5: rule id not found'; end if;
  g := replace(g, $x$'rule', 'genotype-answer-v4'$x$, $x$'rule', 'genotype-answer-v5'$x$);
  execute g;
end $$;

insert into nfq_audit.rule_release (rule_id, family, released_at, summary, migration) values
 ('genotype-answer-v5', 'genotypeAnswer', now(),
  'An allele named in the EU Alyftrek product information (Table 4) as responsive is not class I for the EU rule.',
  '20261204221000_nfq_genotype_answer_v5_eu_table4');

do $$
begin
  if (public.nfq_genotype_answer(18, 18)->>'rule') is distinct from nfq_audit.rule_at('genotypeAnswer') then
    raise exception 'live rule % differs from the register %', public.nfq_genotype_answer(18, 18)->>'rule', nfq_audit.rule_at('genotypeAnswer');
  end if;
end $$;

insert into nfq_audit.corrective_action (found_on, closed_at, kind, trigger, title, problem, action, effect, variant_ids, superseded_rule, migration, source)
select '2026-12-04', now(), 'rule', 'reference_check', 'EU Alyftrek Table 4 not used for the class I test',
  '22 variants named in the EU Alyftrek product information as responsive got no EU answer: 21 "undetermined" (711+3A->G and 20 complex alleles) and E831X "not eligible" (recorded class I).',
  'Rule genotype-answer-v5: an allele named in Table 4 is not class I for the EU rule, because a response requires a protein.',
  null,
  array(select distinct i.variant_id from nfq_reference.ema_alyftrek_table4 t join nfq_reference.variant_name_index i on i.key = t.match_key
         join public.variants v on v.id = i.variant_id
        where coalesce(v.data_status, '') <> 'quarantined'
          and (v.cftr_class = 'I' or (v.cftr_class is null and nfq_reference.null_prediction(v.cdna_name, v.protein_name)->>'category' <> 'not_null'))),
  null, '20261204221000_nfq_genotype_answer_v5_eu_table4', 'EMA Alyftrek product information, section 5.1, Table 4';
