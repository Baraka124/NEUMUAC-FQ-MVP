-- search_miss_queue.status allows pending|in_review|resolved. A reviewer decision is stored as
-- status 'resolved' plus an explicit outcome: 'mapped' (to a recorded variant) or 'dismissed'.
alter table public.search_miss_queue add column if not exists outcome text check (outcome is null or outcome in ('mapped','dismissed'));

create or replace function public.nfq_search_miss_decide(p_id bigint, p_decision text, p_variant_id bigint default null, p_note text default null)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare uid uuid:=auth.uid(); role text:=public.nfq_member_role(auth.uid()); txt text:=nullif(btrim(p_note),'');
begin
 if uid is null or role not in ('reviewer','administrator') then raise exception 'Reviewer access is required' using errcode='42501'; end if;
 if p_decision not in ('mapped','dismissed') then raise exception 'Decision must be mapped or dismissed' using errcode='22023'; end if;
 if txt is null or length(txt)<10 or length(txt)>500 then raise exception 'A note of 10-500 characters is required' using errcode='22023'; end if;
 if p_decision='mapped' and (p_variant_id is null or not exists(select 1 from public.variants where id=p_variant_id)) then
  raise exception 'Mapping requires a recorded variant' using errcode='22023'; end if;
 update public.search_miss_queue set status='resolved', outcome=p_decision,
  resolved_variant_id=case when p_decision='mapped' then p_variant_id end,
  resolved_at=now(), resolved_by=uid, notes=txt
 where id=p_id and status in ('pending','in_review');
 if not found then raise exception 'Search miss not found or already decided' using errcode='P0002'; end if;
 return jsonb_build_object('id',p_id,'outcome',p_decision,'decidedAt',now());
end $$;
