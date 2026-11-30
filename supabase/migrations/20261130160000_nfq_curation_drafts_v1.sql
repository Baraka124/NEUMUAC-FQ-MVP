-- Bot-drafted curation proposals. The bot never submits or publishes: it writes drafts
-- from high-confidence CFTR2 comparisons; a curator adopts one (submitted under the
-- curator's own name through nfq_submit_variant_curation, so every rule applies) and an
-- independent reviewer decides as before. Drafts are rebuilt idempotently.
create table if not exists nfq_audit.curation_drafts(
  id bigint generated always as identity primary key,
  variant_id bigint not null,
  field_name text not null check (field_name in ('legacy_name','protein_name','cdna_name','alt_names')),
  category text not null check (category in ('cdna_partial','cdna_notation','protein_notation','alias_additions')),
  current_value text,
  proposed_value text not null check (length(proposed_value) between 2 and 500),
  source_reference text not null check (length(source_reference) between 8 and 250),
  rationale text not null check (length(rationale) between 20 and 900),
  status text not null default 'open' check (status in ('open','adopted','dismissed','stale')),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid,
  decision_note text check (length(decision_note)<=600),
  proposal_id bigint,
  unique(variant_id,field_name,proposed_value)
);
create index if not exists curation_drafts_open on nfq_audit.curation_drafts(status,category);
alter table nfq_audit.curation_drafts enable row level security;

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
    select id,'cdna_name','cdna_notation',vc,cc,
      format('Same change written in the notation CFTR2 (%s) and current HGVS use: %s. Notation update only; the catalogue''s spelled-out bases (%s) are not checked against the reference here.',rel_txt,cc,vc)
    from j where cc not like '%|%' and cc ~ '^c\.' and vc<>cc and nfq_reference.name_key(vc)=nfq_reference.name_key(cc)
    union all
    select id,'protein_name','protein_notation',vp,cp,format('Same protein change written as CFTR2 (%s) records it: %s. Notation update only.',rel_txt,cp)
    from j where vp<>cp and cp ~ '^p\.' and nfq_reference.name_key(vp)=nfq_reference.name_key(cp)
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

create or replace function public.nfq_curation_drafts_list(p_category text default null,p_limit int default 50,p_offset int default 0) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if auth.uid() is null or public.nfq_member_role(auth.uid()) is null then raise exception 'A research account is required' using errcode='42501'; end if;
  return jsonb_build_object(
    'counts',(select coalesce(jsonb_object_agg(category,n),'{}'::jsonb) from (select category,count(*) n from nfq_audit.curation_drafts where status='open' group by 1) c),
    'drafts',coalesce((select jsonb_agg(x order by x->>'legacyName') from (
      select jsonb_build_object('id',d.id,'variantId',d.variant_id,'legacyName',v.legacy_name,'field',d.field_name,'category',d.category,
        'currentValue',d.current_value,'proposedValue',d.proposed_value,'sourceReference',d.source_reference,'rationale',d.rationale,'createdAt',d.created_at) x
      from nfq_audit.curation_drafts d join public.variants v on v.id=d.variant_id
      where d.status='open' and (p_category is null or d.category=p_category)
      order by v.legacy_name limit least(greatest(coalesce(p_limit,50),1),200) offset greatest(coalesce(p_offset,0),0)) y),'[]'::jsonb));
end $$;

-- Adopt: submit the draft under the caller's name through the normal submission rules.
create or replace function public.nfq_curation_draft_adopt(p_id bigint) returns jsonb
language plpgsql security definer set search_path='' as $$
declare d nfq_audit.curation_drafts;pid bigint;
begin
  select * into d from nfq_audit.curation_drafts where id=p_id and status='open' for update;
  if not found then raise exception 'Draft not open' using errcode='P0002'; end if;
  pid:=public.nfq_submit_variant_curation(d.variant_id,d.field_name,d.proposed_value,
        d.rationale||' (Drafted from official sources by the neumuacFQ source bot; adopted by the submitting curator.)',d.source_reference);
  update nfq_audit.curation_drafts set status='adopted',decided_at=now(),decided_by=auth.uid(),proposal_id=pid where id=p_id;
  return jsonb_build_object('draftId',p_id,'proposalId',pid);
end $$;

create or replace function public.nfq_curation_draft_dismiss(p_id bigint,p_note text) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null or coalesce(public.nfq_member_role(auth.uid()),'') not in ('reviewer','administrator') then
    raise exception 'Reviewer required' using errcode='42501'; end if;
  if length(btrim(coalesce(p_note,'')))<5 then raise exception 'A reason is required' using errcode='22023'; end if;
  update nfq_audit.curation_drafts set status='dismissed',decided_at=now(),decided_by=auth.uid(),decision_note=left(btrim(p_note),600)
   where id=p_id and status='open';
  if not found then raise exception 'Draft not open' using errcode='P0002'; end if;
  return jsonb_build_object('draftId',p_id,'status','dismissed');
end $$;

create or replace function public.nfq_curation_drafts_refresh() returns jsonb
language plpgsql security definer set search_path='' as $$
begin
  if not public.nfq_is_admin() then raise exception 'Administrator required' using errcode='42501'; end if;
  return nfq_audit.curation_drafts_build();
end $$;

revoke all on function nfq_audit.curation_drafts_build(),public.nfq_curation_drafts_list(text,int,int),public.nfq_curation_draft_adopt(bigint),
  public.nfq_curation_draft_dismiss(bigint,text),public.nfq_curation_drafts_refresh() from public;
grant execute on function public.nfq_curation_drafts_list(text,int,int),public.nfq_curation_draft_adopt(bigint),
  public.nfq_curation_draft_dismiss(bigint,text),public.nfq_curation_drafts_refresh() to authenticated;
revoke execute on function public.nfq_curation_drafts_list(text,int,int),public.nfq_curation_draft_adopt(bigint),
  public.nfq_curation_draft_dismiss(bigint,text),public.nfq_curation_drafts_refresh() from anon;

-- After each monthly source refresh (which runs on the 2nd at 03:17 UTC).
select cron.schedule('nfq-curation-drafts-monthly','43 5 2 * *','select nfq_audit.curation_drafts_build()')
where not exists (select 1 from cron.job where jobname='nfq-curation-drafts-monthly');
select nfq_audit.curation_drafts_build();
