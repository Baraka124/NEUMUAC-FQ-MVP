-- Drafts move the catalogue toward current HGVS only: cDNA without spelled-out bases,
-- stop codons as Ter (never back to X). The 5 protein drafts from v1 that pointed the
-- other way are withdrawn with a reason (kept, not deleted).
update nfq_audit.curation_drafts set status='dismissed',decided_at=now(),
  decision_note='Withdrawn by the source bot: CFTR2 writes this stop as X (older notation); the catalogue already uses the current HGVS Ter form.'
where status='open' and category='protein_notation' and proposed_value ~ 'X' and current_value ~ 'Ter';

create or replace function nfq_audit.curation_drafts_build() returns jsonb
language plpgsql security definer set search_path='' as $$
declare rel date;rel_txt text;n_new int:=0;n_stale int;
begin
  select max(release) into rel from nfq_reference.cftr2_variant_list;
  rel_txt:='CFTR2 release '||to_char(rel,'FMDD Mon YYYY');
  -- Drafts whose starting value no longer matches the catalogue are stale.
  update nfq_audit.curation_drafts d set status='stale',decided_at=now()
   from public.variants v where v.id=d.variant_id and d.status='open' and
   (case d.field_name when 'cdna_name' then v.cdna_name when 'protein_name' then v.protein_name when 'alt_names' then v.alt_names else v.legacy_name end) is distinct from d.current_value;
  get diagnostics n_stale=row_count;
  with c as (select * from nfq_reference.cftr2_variant_list where release=rel),
  j as (select v.id,v.legacy_name,v.cdna_name vc,c.cdna_name cc,v.protein_name vp,c.protein_name cp,v.alt_names va,c.alt_names ca
        from public.variants v join c on c.legacy_name=v.legacy_name),
  pending as (select variant_id,field_name from public.nfq_variant_curation_proposals where status='submitted'),
  drafts as (
    select id,'cdna_name' f,'cdna_partial' cat,vc cur,cc prop,
      format('CFTR2 (%s) lists %s cDNA changes for %s (%s); the catalogue records only %s.',rel_txt,cardinality(string_to_array(cc,'|')),legacy_name,replace(cc,'|',', '),vc) why
    from j where cc like '%|%' and vc not like '%|%' and cc ~ '^c\.'
      and nfq_reference.name_key(vc)=any(select nfq_reference.name_key(x) from unnest(string_to_array(cc,'|')) x)
    union all
    -- Toward current HGVS only: the official form omits bases the catalogue spells out.
    select id,'cdna_name','cdna_notation',vc,cc,
      format('Same change written in the notation CFTR2 (%s) and current HGVS use: %s. Notation update only; the catalogue''s spelled-out bases (%s) are not checked against the reference here.',rel_txt,cc,vc)
    from j where cc not like '%|%' and cc ~ '^c\.' and vc<>cc and nfq_reference.name_key(vc)=nfq_reference.name_key(cc)
      and length(cc)<length(vc)
    union all
    -- Toward current HGVS only: X stops become Ter, never the reverse.
    select id,'protein_name','protein_notation',vp,cp,format('Same protein change written in current HGVS form as CFTR2 (%s) records it: %s. Notation update only.',rel_txt,cp)
    from j where vp<>cp and cp ~ '^p\.' and nfq_reference.name_key(vp)=nfq_reference.name_key(cp)
      and cp !~ 'X' and vp ~ 'X'
    union all
    select id,'alt_names','alias_additions',va,
      concat_ws(', ',nullif(btrim(va),''),array_to_string(missing,', ')),
      format('CFTR2 (%s) lists %s for %s, which the catalogue''s aliases do not include. Adds them; existing aliases are kept.',rel_txt,array_to_string(missing,', '),legacy_name)
    from (select j.*,array(select btrim(x) from unnest(regexp_split_to_array(ca,'\s*,(?![0-9])\s*')) x
                where btrim(x)<>'' and btrim(x) not in (select btrim(y) from unnest(regexp_split_to_array(coalesce(va,''),'\s*,(?![0-9])\s*')) y)) missing
          from j where ca is not null) a where cardinality(missing)>0
  )
  insert into nfq_audit.curation_drafts(variant_id,field_name,category,current_value,proposed_value,source_reference,rationale)
  select d.id,d.f,d.cat,d.cur,d.prop,rel_txt,left(d.why,900) from drafts d
  where length(d.prop) between 2 and 500 and length(d.why)>=20
    and not exists (select 1 from pending p where p.variant_id=d.id and p.field_name=d.f)
  on conflict (variant_id,field_name,proposed_value) do nothing;
  get diagnostics n_new=row_count;
  return jsonb_build_object('created',n_new,'stale',n_stale,'release',rel,
    'open',(select count(*) from nfq_audit.curation_drafts where status='open'));
end $$;

