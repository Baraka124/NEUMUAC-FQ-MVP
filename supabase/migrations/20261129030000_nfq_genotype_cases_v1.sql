-- NFQ-040 Saved genotype cases, part 1 (additive): columns, constraints and functions.
-- A case stores two variant ids, a non-identifying case code (1-24 of [A-Za-z0-9_-]), an optional
-- note, its author and a snapshot of the verdict (with rule version) so an MDT report is reproducible.
alter table public.genotype_assessments
 add column if not exists allele1_id bigint references public.variants(id),
 add column if not exists allele2_id bigint references public.variants(id),
 add column if not exists case_code text,
 add column if not exists note text,
 add column if not exists verdict jsonb,
 add column if not exists rule_version text,
 add column if not exists archived_at timestamptz;
alter table public.genotype_assessments
 add constraint genotype_assessments_case_code_format check (case_code is null or case_code ~ '^[A-Za-z0-9_-]{1,24}$'),
 add constraint genotype_assessments_note_length check (note is null or length(note) <= 500);
create index if not exists genotype_assessments_owner_idx on public.genotype_assessments(clinician_id, assessed_at desc) where archived_at is null;

create or replace function public.nfq_genotype_case_save(p_allele1 bigint, p_allele2 bigint, p_case_code text default null, p_note text default null)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare uid uuid:=auth.uid(); v jsonb; new_id bigint; code text:=nullif(btrim(p_case_code),''); txt text:=nullif(btrim(p_note),'');
begin
 if uid is null or public.nfq_member_role(uid) is null then
  raise exception 'A research account is required to save cases' using errcode='42501';
 end if;
 if code is not null and code !~ '^[A-Za-z0-9_-]{1,24}$' then
  raise exception 'Case code must be 1-24 letters, digits, - or _ (no patient identifiers)' using errcode='22023';
 end if;
 if txt is not null and length(txt) > 500 then raise exception 'Note is limited to 500 characters' using errcode='22023'; end if;
 v:=public.nfq_genotype_interpret(p_allele1,p_allele2);
 insert into public.genotype_assessments(clinician_id,allele1_legacy,allele2_legacy,allele1_id,allele2_id,case_code,note,verdict,rule_version,eligible_modulators,jurisdiction)
 values(uid,coalesce(v->'allele1'->>'legacyName',p_allele1::text),coalesce(v->'allele2'->>'legacyName',p_allele2::text),p_allele1,p_allele2,code,txt,v,v->>'ruleVersion',v->'eligible','EU')
 returning id into new_id;
 return jsonb_build_object('id',new_id,'savedAt',now());
end $$;

create or replace function public.nfq_genotype_case_list(p_limit int default 50)
returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(c order by (c->>'savedAt') desc),'[]'::jsonb) from (
  select jsonb_build_object('id',g.id,'caseCode',g.case_code,'note',g.note,'savedAt',g.assessed_at,
   'allele1Id',g.allele1_id,'allele2Id',g.allele2_id,'allele1Name',g.allele1_legacy,'allele2Name',g.allele2_legacy,
   'ruleVersion',g.rule_version,'label',g.verdict->>'label','category',g.verdict->>'category') c
  from public.genotype_assessments g
  where g.clinician_id=auth.uid() and g.archived_at is null and g.allele1_id is not null
    and public.nfq_member_role(auth.uid()) is not null
  order by g.assessed_at desc limit least(greatest(coalesce(p_limit,50),1),200)) s
$$;

create or replace function public.nfq_genotype_case_get(p_id bigint)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare r public.genotype_assessments;
begin
 select * into r from public.genotype_assessments where id=p_id and clinician_id=auth.uid() and archived_at is null;
 if r.id is null or public.nfq_member_role(auth.uid()) is null then raise exception 'Case not found' using errcode='P0002'; end if;
 return jsonb_build_object('id',r.id,'caseCode',r.case_code,'note',r.note,'savedAt',r.assessed_at,
  'author',public.nfq_member_display(r.clinician_id),'verdict',r.verdict);
end $$;

create or replace function public.nfq_genotype_case_archive(p_id bigint)
returns void language plpgsql volatile security definer set search_path='' as $$
begin
 update public.genotype_assessments set archived_at=now()
 where id=p_id and clinician_id=auth.uid() and archived_at is null and public.nfq_member_role(auth.uid()) is not null;
 if not found then raise exception 'Case not found' using errcode='P0002'; end if;
end $$;

grant execute on function public.nfq_genotype_case_save(bigint,bigint,text,text) to authenticated;
grant execute on function public.nfq_genotype_case_list(int) to authenticated;
grant execute on function public.nfq_genotype_case_get(bigint) to authenticated;
grant execute on function public.nfq_genotype_case_archive(bigint) to authenticated;
