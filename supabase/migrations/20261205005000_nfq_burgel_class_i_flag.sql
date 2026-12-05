-- Rule genotype-answer-v7 (same release, before approval): flag a disagreement between sources on
-- whether the qualifying allele produces CFTR protein.
--
-- The catalogue class and Burgel PR et al. (eClinicalMedicine 2025;88:103476, Table 3, "true class
-- I") agree on 1,023 of the 1,026 variants they share. Three late-truncating variants recorded as
-- class VI in the catalogue (Q1412X, 4279insA, 4326delTC) are true class I in Burgel. The answer
-- keeps the catalogue class (status unchanged) but now says so, for the CF team, in the EU and US
-- columns. Group R (exceptional, probably responsive; e.g. E831X) is not flagged.

do $$
declare def text := pg_get_functiondef('public.nfq_genotype_answer(bigint,bigint)'::regprocedure);
  old text := '  elsif unknown_cls then eu := ''undetermined'';';
  new text := '    if exists (select 1 from nfq_reference.burgel_2025_class_i bg where bg.variant_id = (al[nonI]->>''id'')::bigint and bg.burgel_group = ''T'') then' || chr(10) ||
    '      eu_flag := concat_ws('' '', eu_flag, ''Burgel et al. 2025 (eClinicalMedicine, Table 3) list this allele among the true class I variants (no CFTR protein), while the catalogue records it as producing protein: confirm with the CF team.'');' || chr(10) ||
    '    end if;' || chr(10) || old;
begin
  if position(old in def) = 0 or position('burgel_2025_class_i' in def) > 0 then raise exception 'nfq_genotype_answer has changed; patch not applied'; end if;
  execute replace(def, old, new);
end $$;

update nfq_audit.rule_release
   set summary = summary || ' A disagreement with the Burgel 2025 true class I list on the qualifying allele is flagged.'
 where rule_id = 'genotype-answer-v7';

do $$
declare r jsonb; q int; g int;
begin
  select id into q from public.variants where legacy_name = 'Q1412X' limit 1;
  select id into g from public.variants where legacy_name = 'G542X' limit 1;
  r := public.nfq_genotype_answer(q, g);
  if position('Burgel et al. 2025' in coalesce(r->'regimens'->0->'eu'->>'flag', '')) = 0
     or position('Burgel et al. 2025' in coalesce(r->'regimens'->0->'us'->>'flag', '')) = 0 then
    raise exception 'Burgel flag missing for Q1412X'; end if;
end $$;
