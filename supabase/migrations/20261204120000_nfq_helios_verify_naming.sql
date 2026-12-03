-- HELIOS helper, naming findings (INTERNAL_NAMING). Written rules, no model:
--  * "Position mismatch" compared a legacy cDNA number with a protein residue. Legacy CFTR cDNA
--    numbering is HGVS c. numbering + 132 (legacy counts from the first transcribed base), and a
--    coding position c.N lies in codon ceil(N/3). When both hold, the names agree: contradicted.
--  * "cDNA/Protein name ... may not follow HGVS": if the catalogue now holds a valid name, the
--    finding is already resolved (contradicted). Otherwise ClinVar's name is proposed (supported).
-- The verdict never edits the catalogue; a reviewer decides.
create or replace function nfq_audit.helios_verify_naming(p_item_id bigint) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare h public.helios_pending_review; v public.variants; cv record; checks jsonb := '[]'::jsonb;
  legacy text; lnum int; cpos int; cstart int; cend int; codon_end int; intronic boolean; res int; codon int; verdict text; reason text;
  cv_says text; ok1 boolean; ok2 boolean;
begin
  select * into h from public.helios_pending_review where id = p_item_id;
  select * into v from public.variants where id = h.variant_id;
  select r.accession, r.cdna, r.protein_change, r.title, r.fetched_at into cv
    from nfq_reference.variant_clinvar_match m join nfq_reference.clinvar_records r on r.variation_id = m.variation_id
   where m.variant_id = h.variant_id limit 1;
  cv_says := case when cv.title is null then null else 'ClinVar ' || cv.accession || ': ' || cv.title end;
  legacy := btrim(v.legacy_name);

  if h.bot_summary ilike 'Position mismatch%' then
    cstart := (substring(v.cdna_name from '^c\.(-?[0-9]+)'))::int;
    intronic := v.cdna_name ~ '^c\.-?[0-9]+[-+]';
    cend := (substring(v.cdna_name from '^c\.-?[0-9]+_([0-9]+)'))::int;
    if legacy ~ '^c\.[0-9]' then lnum := (substring(legacy from '^c\.([0-9]+)'))::int; cpos := lnum;
    elsif legacy ~ '^[0-9]+' then lnum := (substring(legacy from '^([0-9]+)'))::int; cpos := lnum - 132;
    end if;
    res := (substring(v.protein_name from '^p\.\(?[A-Z][a-z]{2}([0-9]+)'))::int;
    if cpos is null or cstart is null then
      return jsonb_build_object('findingId', h.id, 'variantId', h.variant_id, 'field', 'name', 'verdict', 'undecided',
        'reason', 'The names cannot be parsed into positions; the reviewer compares them.', 'checks', checks, 'computedAt', now());
    end if;
    ok1 := abs(cpos - cstart) <= 10;
    checks := checks || jsonb_build_object('source', 'Legacy to HGVS numbering', 'date', 'NM_000492.4',
      'says', legacy || (case when legacy ~ '^c\.' then ' is already c. numbering: c.' else ' → c.' end) || cpos || '; catalogue cDNA ' || v.cdna_name ||
              case when ok1 then ' (agrees' || case when cpos <> cstart then ', 3'' shift of ' || abs(cpos - cstart) || ' nt' else '' end || ').' else ' (does not agree).' end,
      'stance', case when ok1 then 'contradicts' else 'supports' end);
    if res is not null and not intronic and cstart > 0 then
      codon := ceil(cstart / 3.0)::int;
      -- An insertion or duplication changes the protein after its end, so the end codon also counts.
      codon_end := case when cend is not null and v.cdna_name ~ '(dup|ins)' then ceil((cend + 1) / 3.0)::int end;
      ok2 := res - codon between -1 and 4 or coalesce(res - codon_end between -1 and 4, false);
      checks := checks || jsonb_build_object('source', 'Codon arithmetic', 'date', 'c.N → codon ⌈N/3⌉',
        'says', 'c.' || cstart || ' lies in codon ' || codon || coalesce(' (after the duplicated stretch, codon ' || codon_end || ')', '') || '; protein name ' || v.protein_name || ' names residue ' || res ||
                case when ok2 then ' (agrees).' else ' (does not agree).' end,
        'stance', case when ok2 then 'contradicts' else 'supports' end);
    end if;
    if cv.cdna is not null then
      checks := checks || jsonb_build_object('source', 'ClinVar', 'date', to_char(cv.fetched_at, 'YYYY-MM-DD'),
        'says', cv_says, 'stance', case when (substring(cv.cdna from '^c\.(-?[0-9]+)'))::int = cstart then 'contradicts' else 'supports' end);
    end if;
    if ok1 and coalesce(ok2, true) then
      verdict := 'contradicted';
      reason := 'The names agree: the bot compared a legacy nucleotide number with a protein residue. Legacy cDNA = HGVS c. + 132, and the residue follows from the codon.';
    else
      verdict := 'supported'; reason := 'The positions do not reconcile; the names need checking' || coalesce(' against ' || cv_says, '') || '.';
    end if;

  elsif h.bot_summary ilike 'cDNA name%' or h.bot_summary ilike 'Protein name%' then
    if h.bot_summary ilike 'cDNA name%' and v.cdna_name ~ '^c\.[-*0-9(?]' then
      verdict := 'contradicted'; reason := 'Already resolved: the catalogue now holds ' || v.cdna_name || '.';
      checks := checks || jsonb_build_object('source', 'Catalogue', 'date', 'current', 'says', 'cDNA name ' || v.cdna_name, 'stance', 'contradicts');
    elsif h.bot_summary ilike 'Protein name%' and v.protein_name ~ '^p\.(\?|\(?[A-Z][a-z]{2}|=)' then
      verdict := 'contradicted'; reason := 'Already resolved: the catalogue now holds ' || v.protein_name || '.';
      checks := checks || jsonb_build_object('source', 'Catalogue', 'date', 'current', 'says', 'Protein name ' || v.protein_name, 'stance', 'contradicts');
    elsif cv.cdna is not null then
      verdict := 'supported'; reason := 'The catalogue name is not HGVS. Proposed from ClinVar: ' || cv.cdna || coalesce(' (' || cv.protein_change || ')', '') || '.';
      checks := checks || jsonb_build_object('source', 'ClinVar', 'date', to_char(cv.fetched_at, 'YYYY-MM-DD'), 'says', cv_says, 'stance', 'supports');
    else
      verdict := 'undecided'; reason := 'No HGVS name in the catalogue and no ClinVar record; the name must come from the original report (often a CNV with unknown breakpoints).';
    end if;
  else
    verdict := 'undecided'; reason := 'Official sources do not decide this kind of finding; the evidence is shown for the reviewer.';
  end if;

  return jsonb_build_object('findingId', h.id, 'variantId', h.variant_id, 'field', 'name', 'verdict', verdict,
    'reason', reason, 'checks', checks, 'computedAt', now());
end $$;
revoke all on function nfq_audit.helios_verify_naming(bigint) from public, anon, authenticated;

-- Dispatch naming findings from the core verifier (used by the button and the nightly pre-check).
do $$
declare src text;
begin
  src := pg_get_functiondef('nfq_audit.helios_verify_core(bigint)'::regprocedure);
  if position('helios_verify_naming' in src) = 0 then
    src := replace(src, '  if h.variant_id is null then',
      '  if h.item_type = ''INTERNAL_NAMING'' and h.variant_id is not null then return nfq_audit.helios_verify_naming(h.id); end if;
  if h.variant_id is null then');
    if position('helios_verify_naming' in src) = 0 then raise exception 'naming dispatch did not apply'; end if;
    execute src;
  end if;
end $$;

select nfq_audit.helios_precheck();
