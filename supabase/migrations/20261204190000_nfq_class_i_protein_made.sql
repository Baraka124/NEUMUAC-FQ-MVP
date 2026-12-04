-- Class I means no CFTR protein (EMA Kaftrio/Alyftrek SmPC: "non-class I mutation"). Checked on
-- 2026-12-04 against Burgel PR et al., eClinicalMedicine 2025;88:103476 (Tables 3-4: the 955 true
-- class I variants from CFTR2 and CFTR-France), the FDA Trikafta label (Table 6, rev. 03/2026) and
-- the HGVS change of each record.
--
-- 1. null-prediction-v3: an in-frame deletion, duplication, insertion or delins at protein level
--    (no frameshift, no stop) means a protein is made: not class I. v2 returned "undetermined".
-- 2. Eleven records said "true class I" although a protein is made: three missense changes at
--    Trp1282 (W1282G and W1282R are listed as ETI-responsive in vitro in FDA Table 6) and eight
--    in-frame deletions or duplications. Their class is cleared; the predictor now says "not class I".
-- 3. Seventeen non-canonical or deep-intronic splice records said "true class I", but none is in
--    the Burgel true class I list (which took canonical +/-1,2 splice changes, nonsense, frameshift
--    and large deletions). Such changes often leave some normal transcript. Their class is
--    cleared, so the EU answer becomes "undetermined" (MDT check) instead of "not eligible".
-- No class is invented: the cleared records fall back to the HGVS predictor.

create or replace function nfq_reference.null_prediction(p_cdna text, p_protein text)
 returns jsonb language plpgsql immutable set search_path to '' as $function$
declare c text := btrim(coalesce(p_cdna, '')); p text := btrim(coalesce(p_protein, ''));
  parts text[]; x text; canonical boolean := false; pos int;
begin
  if c ~ '[\[;]' or p ~ '[\[;]' then
    return jsonb_build_object('category', 'undetermined', 'basis', 'Complex allele: more than one change');
  end if;
  pos := nullif(substring(p from '^p\.\(?[A-Z][a-z]{2}([0-9]+)'), '')::int;
  if p ~* '^p\.\(?[A-Z][a-z]{2}[0-9]+(Ter|X|\*)\)?$' or p ~ 'fs' then
    if pos >= 1300 then
      return jsonb_build_object('category', 'undetermined', 'basis', 'Truncation at codon ' || pos || ', late in the protein: may escape nonsense-mediated decay and still produce protein (' || p || ')');
    end if;
    return jsonb_build_object('category', 'null', 'basis', case when p ~ 'fs' then 'Frameshift (' else 'Nonsense change (' end || p || ')');
  end if;
  parts := array(select btrim(y) from unnest(string_to_array(c, '|')) y where btrim(y) <> '');
  if cardinality(parts) > 0 then
    canonical := true;
    foreach x in array parts loop
      if x !~ '^c\.-?[0-9]+[+-][12][ACGT]>[ACGT]$' then canonical := false; end if;
    end loop;
    if canonical then
      return jsonb_build_object('category', 'null', 'basis', 'Canonical splice site (' || array_to_string(parts, ', ') || ')');
    end if;
  end if;
  if p ~ '^p\.\(?[A-Z][a-z]{2}[0-9]+[A-Z][a-z]{2}\)?$' and p !~ 'Ter\)?$' and substring(p from '^p\.\(?([A-Z][a-z]{2})') <> substring(p from '([A-Z][a-z]{2})\)?$') then
    return jsonb_build_object('category', 'not_null', 'basis', 'Missense change (' || p || ')');
  end if;
  if p ~ '^p\.\(?[A-Z][a-z]{2}[0-9]+(_[A-Z][a-z]{2}[0-9]+)?(del|dup|ins([A-Z][a-z]{2})+|delins([A-Z][a-z]{2})+)\)?$'
     and p !~ '(Ter|X|\*)' and p !~ '^p\.\(?Met1(_|del|dup|ins|\))' then
    return jsonb_build_object('category', 'not_null', 'basis', 'In-frame change (' || p || '): a protein is made, shorter or longer');
  end if;
  return jsonb_build_object('category', 'undetermined', 'basis', 'Not a nonsense, frameshift, canonical splice, missense or in-frame change');
end $function$;

do $$
declare n int;
begin
  perform set_config('nfq.change_reason',
    'Class I cleared where a protein is made (3 missense at Trp1282, 8 in-frame) or where Burgel 2025 does not list the splice change as true class I (17); checked 4 Dec 2026', true);
  update public.variants set cftr_class = null, class_subtype = null
   where cftr_class = 'I' and (id, legacy_name) in (
     (724,'W1282G'),(390,'W1282R'),(929,'W1282C'),
     (1521,'1140-1151dup'),(1522,'1234insACAAAA'),(402,'1949del84'),(753,'420del9'),(1199,'591del18'),
     (863,'H147del'),(1523,'L127dup'),(1200,'L617del'),
     (397,'1717-8G->A'),(80,'1811+1634A->G'),(370,'1811+1643G->T'),(351,'1898+3A->G'),(2696,'1898+5G->T'),
     (965,'296+3insT'),(763,'297-3C->T'),(420,'3600G->A'),(568,'3849+40A->G'),(515,'3849+4A->G'),
     (2697,'3849+5G->A'),(558,'3850-3T->G'),(566,'405+3A->C'),(86,'711+3A->G'),(500,'621+3A->G'),
     (71,'2789+2insA'),(448,'1716+18672A->G'));
  get diagnostics n = row_count;
  if n <> 28 then raise exception 'expected 28 class I records to clear, got %', n; end if;
  if exists (select 1 from nfq_reference.burgel_2025_class_i b where b.burgel_group = 'T' and b.variant_id in
     (724,390,929,1521,1522,402,753,1199,863,1523,1200,397,80,370,351,2696,965,763,420,568,515,2697,558,566,86,500,71,448)) then
    raise exception 'a cleared record is on the Burgel true class I list';
  end if;
end $$;
