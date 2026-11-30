-- Watchlists: research members follow variants and see what CFTR2/ClinVar changed since they
-- last looked (from the bot's nfq_reference.source_changes). Unfollowing keeps the row with an
-- end date (history kept, nothing deleted). A new follow starts "caught up".
create table if not exists nfq_audit.variant_follows(
  user_id uuid not null,
  variant_id bigint not null,
  followed_at timestamptz not null default now(),
  unfollowed_at timestamptz,
  last_seen_at timestamptz not null default now(),
  primary key(user_id,variant_id)
);
create index if not exists variant_follows_variant on nfq_audit.variant_follows(variant_id) where unfollowed_at is null;
alter table nfq_audit.variant_follows enable row level security;

create or replace function public.nfq_follow_set(p_variant_id bigint,p_follow boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null or public.nfq_member_role(auth.uid()) is null then raise exception 'A research account is required' using errcode='42501'; end if;
  if not exists(select 1 from public.variants where id=p_variant_id) then raise exception 'Variant not found' using errcode='P0002'; end if;
  if p_follow then
    insert into nfq_audit.variant_follows(user_id,variant_id) values(auth.uid(),p_variant_id)
    on conflict (user_id,variant_id) do update set
      followed_at=case when nfq_audit.variant_follows.unfollowed_at is not null then now() else nfq_audit.variant_follows.followed_at end,
      last_seen_at=case when nfq_audit.variant_follows.unfollowed_at is not null then now() else nfq_audit.variant_follows.last_seen_at end,
      unfollowed_at=null;
  else
    update nfq_audit.variant_follows set unfollowed_at=now() where user_id=auth.uid() and variant_id=p_variant_id and unfollowed_at is null;
  end if;
  return jsonb_build_object('variantId',p_variant_id,'following',p_follow);
end $$;

create or replace function public.nfq_follow_status(p_variant_id bigint) returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object('variantId',p_variant_id,'following',exists(
    select 1 from nfq_audit.variant_follows f where f.user_id=auth.uid() and f.variant_id=p_variant_id and f.unfollowed_at is null))
  where auth.uid() is not null
$$;

create or replace function public.nfq_follows_list() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if auth.uid() is null or public.nfq_member_role(auth.uid()) is null then raise exception 'A research account is required' using errcode='42501'; end if;
  return coalesce((select jsonb_agg(x order by (x->>'newCount')::int desc, x->>'legacyName') from (
    select jsonb_build_object('variantId',v.id,'legacyName',v.legacy_name,'proteinName',v.protein_name,
      'followedAt',f.followed_at,'lastSeenAt',f.last_seen_at,
      'status',(public.nfq_variant_sources(v.id))->>'status',
      'newCount',(select count(*) from nfq_reference.source_changes c where c.variant_id=v.id and c.detected_at>f.last_seen_at),
      'changes',coalesce((select jsonb_agg(jsonb_build_object('source',c.source,'kind',c.change_kind,'from',c.old_value,'to',c.new_value,
          'toSnapshot',c.to_snapshot,'isNew',c.detected_at>f.last_seen_at) order by c.to_snapshot desc)
        from (select * from nfq_reference.source_changes c where c.variant_id=v.id order by c.to_snapshot desc limit 3) c),'[]'::jsonb),
      'pendingProposals',(select count(*) from public.nfq_variant_curation_proposals p where p.variant_id=v.id and p.status='submitted'),
      'openDrafts',(select count(*) from nfq_audit.curation_drafts d where d.variant_id=v.id and d.status='open')) x
    from nfq_audit.variant_follows f join public.variants v on v.id=f.variant_id
    where f.user_id=auth.uid() and f.unfollowed_at is null) y),'[]'::jsonb);
end $$;

create or replace function public.nfq_follows_mark_seen(p_variant_id bigint default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare n int;
begin
  if auth.uid() is null then raise exception 'A research account is required' using errcode='42501'; end if;
  update nfq_audit.variant_follows set last_seen_at=now()
   where user_id=auth.uid() and unfollowed_at is null and (p_variant_id is null or variant_id=p_variant_id);
  get diagnostics n=row_count;
  return jsonb_build_object('updated',n);
end $$;

revoke all on function public.nfq_follow_set(bigint,boolean),public.nfq_follow_status(bigint),public.nfq_follows_list(),public.nfq_follows_mark_seen(bigint) from public;
grant execute on function public.nfq_follow_set(bigint,boolean),public.nfq_follow_status(bigint),public.nfq_follows_list(),public.nfq_follows_mark_seen(bigint) to authenticated;
revoke execute on function public.nfq_follow_set(bigint,boolean),public.nfq_follow_status(bigint),public.nfq_follows_list(),public.nfq_follows_mark_seen(bigint) from anon;
