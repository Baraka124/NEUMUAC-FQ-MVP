-- Resolve typed variant names through the catalogue, CFTR2 and ClinVar (local snapshots).
-- Per term:
--   catalogue      one catalogue record (its own legacy/protein/cDNA outranks other records' aliases)
--   ambiguous      several catalogue records
--   official_only  known to CFTR2/ClinVar, not in the catalogue
--   not_found      with suggestions: re-readings of mixed legacy/HGVS writing (legacy = c. + 132)
--                  and similar names. Suggestions are never treated as matches.
create or replace function public.nfq_variant_resolve(p_terms text[]) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare t text;k text;out jsonb:='[]'::jsonb;ids bigint[];strong bigint[];alias_only bigint[];vias jsonb;official jsonb;sugg jsonb;status text;
  m text[];alt text;reading jsonb;
begin
  if p_terms is null or array_length(p_terms,1)>100 then raise exception 'Up to 100 terms' using errcode='22023'; end if;
  foreach t in array p_terms loop
    t:=left(btrim(coalesce(t,'')),120);
    k:=nfq_reference.name_key(t);
    if k is null or k !~ '[0-9]' then
      out:=out||jsonb_build_array(jsonb_build_object('term',t,'status','not_found','reason','no_position','matches','[]'::jsonb,'official','[]'::jsonb,'suggestions','[]'::jsonb,'aliasNotes','[]'::jsonb));
      continue;
    end if;
    select coalesce(array_agg(distinct i.variant_id) filter (where i.variant_id is not null),'{}'),
           coalesce(array_agg(distinct i.variant_id) filter (where i.variant_id is not null and i.kind<>'alias'),'{}'),
           coalesce(jsonb_agg(distinct jsonb_build_object('origin',i.origin,'kind',i.kind,'raw',i.raw,'variantId',i.variant_id)),'[]')
      into ids,strong,vias from nfq_reference.variant_name_index i where i.key=k;
    alias_only:='{}';
    if array_length(strong,1)=1 and array_length(ids,1)>1 then
      alias_only:=array(select x from unnest(ids) x where x<>strong[1]); ids:=strong;
    end if;
    select coalesce(jsonb_agg(o),'[]') into official from (
      select distinct on (coalesce(i.cftr2_legacy,'')||'|'||coalesce(i.clinvar_variation_id,0))
        jsonb_build_object('origin',i.origin,'name',coalesce(i.cftr2_legacy,r.title),'raw',i.raw,
          'cftr2Determination',c.determination,'clinvarAccession',r.accession,'clinvarClassification',r.classification,'clinvarStars',r.stars,
          'variationId',i.clinvar_variation_id) o
      from nfq_reference.variant_name_index i
      left join nfq_reference.clinvar_records r on r.variation_id=i.clinvar_variation_id
      left join nfq_reference.cftr2_variant_list c on c.legacy_name=i.cftr2_legacy and c.release=(select max(release) from nfq_reference.cftr2_variant_list)
      where i.key=k and i.variant_id is null and i.origin<>'catalogue'
      order by coalesce(i.cftr2_legacy,'')||'|'||coalesce(i.clinvar_variation_id,0), i.origin limit 5) x;
    status:=case when array_length(ids,1)=1 then 'catalogue' when array_length(ids,1)>1 then 'ambiguous'
                 when jsonb_array_length(official)>0 then 'official_only' else 'not_found' end;
    sugg:='[]'::jsonb;
    if status='not_found' then
      m:=regexp_match(k,'^c\.(-?[0-9]+)(.*)$');
      if m is not null then
        foreach alt in array array[m[1]||m[2], ((m[1])::int+132)::text||m[2]] loop
          reading:=null;
          select jsonb_build_object('raw',v.legacy_name,'variantId',v.id,'origin','catalogue','legacyName',v.legacy_name,'similarity',1,
                   'reading',case when alt=m[1]||m[2] then 'Read as legacy '||v.legacy_name||' (a legacy number written with a c. prefix)'
                                  else 'Read as legacy '||v.legacy_name||' (c.'||m[1]||' + 132 = legacy '||((m[1])::int+132)::text||')' end)
            into reading from nfq_reference.variant_name_index i join public.variants v on v.id=i.variant_id where i.key=alt limit 1;
          if reading is not null then sugg:=sugg||jsonb_build_array(reading); end if;
        end loop;
      end if;
      select sugg||coalesce(jsonb_agg(s order by (s->>'similarity')::numeric desc),'[]') into sugg from (
        select jsonb_build_object('raw',raw,'variantId',variant_id,'origin',origin,'legacyName',(select legacy_name from public.variants where id=variant_id),
                 'similarity',round(sim::numeric,2)) s
        from (select distinct on (coalesce(i.variant_id,-1),coalesce(i.clinvar_variation_id,0)) i.raw,i.variant_id,i.origin,public.similarity(i.key,k) sim
              from nfq_reference.variant_name_index i where i.key operator(public.%) k and i.key ~ '[0-9]'
              order by coalesce(i.variant_id,-1),coalesce(i.clinvar_variation_id,0),public.similarity(i.key,k) desc) d
        where sim>=0.45 and not exists (select 1 from jsonb_array_elements(sugg) e where (e->>'variantId')::bigint is not distinct from d.variant_id)
        order by sim desc limit greatest(0,3-jsonb_array_length(sugg))) z;
    end if;
    out:=out||jsonb_build_array(jsonb_build_object('term',t,'key',k,'status',status,
      'matches',coalesce((select jsonb_agg(jsonb_build_object('variantId',v.id,'legacyName',v.legacy_name,'proteinName',v.protein_name,'cdnaName',v.cdna_name,
          'via',(select jsonb_agg(x) from jsonb_array_elements(vias) x where (x->>'variantId')::bigint=v.id)))
        from public.variants v where v.id=any(ids)),'[]'::jsonb),
      'aliasNotes',coalesce((select jsonb_agg(jsonb_build_object('variantId',v.id,'legacyName',v.legacy_name,
          'origins',(select jsonb_agg(distinct x->>'origin') from jsonb_array_elements(vias) x where (x->>'variantId')::bigint=v.id)))
        from public.variants v where v.id=any(alias_only)),'[]'::jsonb),
      'official',official,'suggestions',sugg));
  end loop;
  return out;
end $$;
revoke all on function public.nfq_variant_resolve(text[]) from public;
grant execute on function public.nfq_variant_resolve(text[]) to anon,authenticated;
