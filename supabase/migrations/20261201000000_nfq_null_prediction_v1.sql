-- Class I prediction from the HGVS change, for alleles with no catalogue class.
--
-- The EU Kaftrio/Alyftrek indication turns on "at least one non-class I mutation". The SmPC
-- defines class I (null) mutations as those known not to produce CFTR protein; the pivotal study
-- counted nonsense, canonical splice and insertion/deletion frameshift mutations as class I.
-- Applied conservatively:
--   * null (class I):      nonsense (p.…Ter / X / *), frameshift (p.…fs), canonical splice
--                          (c.N+1, +2, -1, -2 substitutions).
--   * not null:            a single missense change (p.Xxx123Yyy).
--   * undetermined:        everything else: in-frame insertions/deletions (F508del is one, and
--                          class II), synonymous, non-canonical splice, start loss, large deletions,
--                          complex alleles, missing notation.
-- The catalogue class, when recorded, always wins. Nothing is written to the catalogue: the
-- prediction is shown with its basis wherever it is used.

create or replace function nfq_reference.null_prediction(p_cdna text, p_protein text) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare c text := btrim(coalesce(p_cdna, '')); p text := btrim(coalesce(p_protein, ''));
  parts text[]; x text; canonical boolean := false;
begin
  if c ~ '[\[;]' or p ~ '[\[;]' then
    return jsonb_build_object('category', 'undetermined', 'basis', 'Complex allele: more than one change');
  end if;
  if p ~* '^p\.\(?[A-Z][a-z]{2}[0-9]+(Ter|X|\*)\)?$' then
    return jsonb_build_object('category', 'null', 'basis', 'Nonsense change (' || p || ')');
  end if;
  if p ~ 'fs' then
    return jsonb_build_object('category', 'null', 'basis', 'Frameshift (' || p || ')');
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
  return jsonb_build_object('category', 'undetermined', 'basis', 'Not a nonsense, frameshift, canonical splice or missense change');
end $$;
