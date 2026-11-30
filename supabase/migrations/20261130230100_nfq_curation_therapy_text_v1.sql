-- Therapy recommendation texts enter the reviewed curation path.
--  * Submit and decide accept eti_recommendation and alyftrek_recommendation. An approved change
--    names its proposal in the catalogue version reason.
--  * The bot drafts corrections for variants on FDA Trikafta Table 6 whose ETI recommendation says
--    "Not applicable - variant not CF-causing" while CFTR2 does not call them non CF-causing.
--    The draft rewrites the text to what the labels say (FDA Table 6 entry; EU non-class I rule
--    from the catalogue class) and changes nothing else. A curator adopts, a second person decides.
--  * Quality gains the matching consistency check.

create or replace function public.nfq_submit_variant_curation(p_variant_id bigint, p_field_name text, p_proposed_value text, p_rationale text, p_source_reference text)
returns bigint language plpgsql security definer set search_path to '' as $function$
declare
 actor uuid := (select auth.uid());
 previous_value text;
 next_value text := btrim(p_proposed_value);
 proposal_id bigint;
 record public.variants%rowtype;
begin
 if actor is null or not exists (
  select 1 from public.nfq_research_memberships m
  where m.user_id=actor and m.revoked_at is null
    and m.role in ('contributor','reviewer','administrator')
 ) then raise exception 'FQ research membership required' using errcode='42501'; end if;
 if p_variant_id is null or p_variant_id<=0 or
    p_field_name is null or p_field_name not in ('legacy_name','protein_name','cdna_name','alt_names','eti_recommendation','alyftrek_recommendation') or
    p_proposed_value is null or length(next_value) not between 2 and 500 or
    p_rationale is null or length(btrim(p_rationale)) not between 20 and 900 or
    p_source_reference is null or length(btrim(p_source_reference)) not between 8 and 250 or
    next_value ~ '[[:cntrl:]]' or btrim(p_rationale) ~ '[[:cntrl:]]' or
    btrim(p_source_reference) ~ '[[:cntrl:]]'
 then raise exception 'Invalid variant correction' using errcode='22023'; end if;
 select * into record from public.variants where id=p_variant_id for share;
 if not found then raise exception 'Variant not found' using errcode='22023'; end if;
 previous_value := case p_field_name
  when 'legacy_name' then record.legacy_name
  when 'protein_name' then record.protein_name
  when 'cdna_name' then record.cdna_name
  when 'alt_names' then record.alt_names
  when 'eti_recommendation' then record.eti_recommendation
  when 'alyftrek_recommendation' then record.alyftrek_recommendation
 end;
 if previous_value is not distinct from next_value then
  raise exception 'No recorded change' using errcode='22023';
 end if;
 insert into public.nfq_variant_curation_proposals
 (variant_id,field_name,recorded_value,proposed_value,rationale,source_reference,submitted_by)
 values(p_variant_id,p_field_name,previous_value,next_value,btrim(p_rationale),btrim(p_source_reference),actor)
 returning id into proposal_id;
 insert into public.nfq_variant_curation_events
 (proposal_id,variant_id,event_type,field_name,before_value,after_value,actor_id)
 values(proposal_id,p_variant_id,'submitted',p_field_name,previous_value,null,actor);
 return proposal_id;
end;$function$;

create or replace function public.nfq_decide_variant_curation(p_proposal_id bigint, p_decision text, p_review_note text)
returns void language plpgsql security definer set search_path to '' as $function$
declare
 actor uuid := (select auth.uid());
 proposal public.nfq_variant_curation_proposals%rowtype;
 record public.variants%rowtype;
 latest_value text;
begin
 if actor is null or not exists (
  select 1 from public.nfq_research_memberships m
  where m.user_id=actor and m.revoked_at is null
    and m.role in ('reviewer','administrator')
 ) then raise exception 'Independent scientific reviewer required' using errcode='42501'; end if;
 if p_proposal_id is null or p_proposal_id<=0 or p_decision is null or
  p_decision not in ('approved','rejected') or p_review_note is null
  or length(btrim(p_review_note)) not between 15 and 900 or
  btrim(p_review_note) ~ '[[:cntrl:]]'
 then raise exception 'Invalid variant review decision' using errcode='22023'; end if;
 select * into proposal from public.nfq_variant_curation_proposals
  where id=p_proposal_id for update;
 if not found or proposal.status<>'submitted' then
  raise exception 'Proposal unavailable or already decided' using errcode='22023'; end if;
 if proposal.submitted_by=actor then
  raise exception 'Reviewer must be different from submitter' using errcode='42501'; end if;
 select * into record from public.variants where id=proposal.variant_id for update;
 if not found then raise exception 'Variant unavailable' using errcode='22023'; end if;
 latest_value := case proposal.field_name
  when 'legacy_name' then record.legacy_name
  when 'protein_name' then record.protein_name
  when 'cdna_name' then record.cdna_name
  when 'alt_names' then record.alt_names
  when 'eti_recommendation' then record.eti_recommendation
  when 'alyftrek_recommendation' then record.alyftrek_recommendation
 end;
 if latest_value is distinct from proposal.recorded_value then
  raise exception 'Variant changed since proposal; re-review required' using errcode='40001'; end if;
 if p_decision='approved' then
  perform set_config('nfq.change_reason', 'Curation proposal #'||proposal.id||' approved ('||proposal.field_name||')', true);
  update public.variants set
   legacy_name=case when proposal.field_name='legacy_name' then proposal.proposed_value else legacy_name end,
   protein_name=case when proposal.field_name='protein_name' then proposal.proposed_value else protein_name end,
   cdna_name=case when proposal.field_name='cdna_name' then proposal.proposed_value else cdna_name end,
   alt_names=case when proposal.field_name='alt_names' then proposal.proposed_value else alt_names end,
   eti_recommendation=case when proposal.field_name='eti_recommendation' then proposal.proposed_value else eti_recommendation end,
   alyftrek_recommendation=case when proposal.field_name='alyftrek_recommendation' then proposal.proposed_value else alyftrek_recommendation end,
   updated_at=now()
  where id=proposal.variant_id;
 end if;
 update public.nfq_variant_curation_proposals set
  status=p_decision,reviewed_by=actor,reviewed_at=now(),review_note=btrim(p_review_note)
 where id=proposal.id;
 insert into public.nfq_variant_curation_events
 (proposal_id,variant_id,event_type,field_name,before_value,after_value,actor_id)
 values(proposal.id,proposal.variant_id,p_decision,proposal.field_name,
  latest_value,case when p_decision='approved' then proposal.proposed_value else latest_value end,actor);
end;$function$;

-- Therapy-text drafts, built alongside the CFTR2 drafts (monthly) and once now.
create or replace function nfq_audit.curation_drafts_therapy() returns int
language plpgsql security definer set search_path = '' as $$
declare n int; rel date := (select max(release) from nfq_reference.cftr2_variant_list);
begin
  update nfq_audit.curation_drafts d set status = 'stale', decided_at = now()
    from public.variants v where v.id = d.variant_id and d.status = 'open' and d.category = 'therapy_text'
     and (case d.field_name when 'eti_recommendation' then v.eti_recommendation else v.alyftrek_recommendation end) is distinct from d.current_value;
  with t6 as (
    select distinct on (i.variant_id) i.variant_id, t.name, t.sublist, t.label_revision
      from nfq_reference.fda_trikafta_table6 t join nfq_reference.variant_name_index i on i.key = nfq_reference.name_key(t.name)
     where i.variant_id is not null order by i.variant_id, t.sublist = 'clinical' desc),
  c as (
    select v.id, v.eti_recommendation cur, nullif(btrim(coalesce(v.cftr_class, '')), '') cls, t6.name, t6.sublist, t6.label_revision rev,
           coalesce(c2.determination, 'not listed') det
      from public.variants v join t6 on t6.variant_id = v.id
      left join nfq_reference.cftr2_variant_list c2 on c2.release = rel and c2.legacy_name = btrim(coalesce(v.cftr2_legacy_name, v.legacy_name))
     where v.eti_recommendation = 'Not applicable - variant not CF-causing' and coalesce(c2.determination, '') <> 'Non CF-causing')
  insert into nfq_audit.curation_drafts(variant_id, field_name, category, current_value, proposed_value, source_reference, rationale)
  select c.id, 'eti_recommendation', 'therapy_text', c.cur,
    format('Elexacaftor/Tezacaftor/Ivacaftor - on the FDA label (Table 6, %s data, rev. %s); %s',
      case c.sublist when 'clinical' then 'clinical' else 'in vitro' end, c.rev,
      case when c.cls is null then 'EU authorisation: CFTR class not recorded'
           when c.cls = 'I' then 'EU authorisation: class I in the catalogue (outside the non-class I rule)'
           else 'within the EU authorisation (non-class I)' end),
    'FDA Trikafta label Table 6, revision ' || c.rev,
    format('Listed on the Trikafta label Table 6 as %s (%s data, revision %s). The current text says "not CF-causing", but CFTR2 (%s) records "%s". Rewrites the recommendation to what the FDA label and the EU non-class I rule say; the variant''s interpretation is not changed.',
      c.name, case c.sublist when 'clinical' then 'clinical' else 'in vitro' end, c.rev, to_char(rel, 'FMDD Mon YYYY'), c.det)
    from c
   where not exists (select 1 from public.nfq_variant_curation_proposals p where p.variant_id = c.id and p.field_name = 'eti_recommendation' and p.status = 'submitted')
  on conflict (variant_id, field_name, proposed_value) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function nfq_audit.curation_drafts_therapy() from public, anon, authenticated;
select cron.schedule('nfq-curation-therapy-drafts-monthly', '47 5 2 * *', 'select nfq_audit.curation_drafts_therapy()');
select nfq_audit.curation_drafts_therapy();

-- The monthly name-draft build marks drafts stale when their field changed; it must leave
-- therapy-text drafts to their own builder (it compared them with the legacy name).
do $$
declare d text := pg_get_functiondef('nfq_audit.curation_drafts_build'::regproc);
begin
  d := replace(d, $q$ d.status='open' and$q$, $q$ d.status='open' and d.category<>'therapy_text' and$q$);
  execute d;
end $$;
