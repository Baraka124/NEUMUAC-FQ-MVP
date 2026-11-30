-- One normalisation for every variant name from every source (catalogue, CFTR2, ClinVar).
-- HGVS c.: transcript prefix, case, spelled deleted/duplicated bases, delins bases and kb size
-- suffixes are notation only. Protein: p./parentheses dropped, 3-letter -> 1-letter, Ter/X -> *.
-- Legacy names keep their bases (stripping them could merge different variants).
create or replace function nfq_reference.name_key(t text) returns text
language plpgsql immutable parallel safe set search_path='' as $$
declare s text;i int;
  aa3 text[]:=array['ala','arg','asn','asp','cys','gln','glu','gly','his','ile','leu','lys','met','phe','pro','ser','thr','trp','tyr','val','ter','sec'];
  aa1 text[]:=array['a','r','n','d','c','q','e','g','h','i','l','k','m','f','p','s','t','w','y','v','*','u'];
begin
  if t is null then return null; end if;
  s:=lower(regexp_replace(btrim(t),'\s+','','g'));
  s:=regexp_replace(s,'^[a-z0-9_.()]*:(?=[cgp]\.)','');      -- transcript / gene prefix
  s:=replace(s,'->','>');
  if s ~ '^c\.' then
    -- HGVS cDNA: deleted/duplicated bases and size suffixes are optional notation
    s:=regexp_replace(s,'del[acgtn]+ins','delins','g');
    s:=regexp_replace(s,'(del|dup)\(?[0-9.]+kb\)?$','\1');
    s:=regexp_replace(s,'(del|dup)[acgtn]+($|[^a-z])','\1\2','g');
    return s;
  end if;
  s:=regexp_replace(s,'^\(?p\.\(?','');                      -- protein: drop p. and parentheses
  if s ~ '^(ala|arg|asn|asp|cys|gln|glu|gly|his|ile|leu|lys|met|phe|pro|ser|thr|trp|tyr|val|ter)[0-9]' then
    s:=replace(replace(s,'(',''),')','');
    for i in 1..array_length(aa3,1) loop s:=replace(s,aa3[i],aa1[i]); end loop;
  end if;
  s:=regexp_replace(s,'^([a-z])([0-9]+)x$','\1\2*');           -- legacy stop: W401X
  s:=regexp_replace(s,'fsx([0-9]+)$','fs*\1');
  return s;
end $$;
