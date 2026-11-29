-- NFQ-006 / NFQ-029 — search logging, search-miss queue and curation worklist.
-- Successor of the original logSearch/persistSearchEvent + miss panel + startCurationSprint.
-- Privacy by design: no IP address, location, name or institution is stored. Only queries
-- that contain a digit are logged (every CFTR identifier has one: F508del, G542X, c.1521_,
-- 3849+10kbC>T, CFTRdele2), so free text such as a patient name is never kept.
-- Session ids are random per visit and rate-limited (200 logs per hour).

alter table public.search_miss_queue add column if not exists resolved_by uuid;
create index if not exists search_logs_session_time_idx on public.search_logs(session_id, searched_at desc);
create index if not exists search_miss_queue_query_idx on public.search_miss_queue(lower(query));

create or replace function public.nfq_log_search(p_query text, p_matched_variant_id bigint default null, p_matched_field text default null, p_session text default null)
returns void language plpgsql volatile security definer set search_path='' as $$
declare q text:=regexp_replace(btrim(coalesce(p_query,'')),'\s+',' ','g'); hit boolean; mid bigint;
begin
 if length(q)<2 or length(q)>80 or q!~'[0-9]' or q~'[@<>{}\\]' then return; end if;
 if p_session is null or p_session!~'^[A-Za-z0-9-]{8,64}$' then return; end if;
 if (select count(*) from public.search_logs where session_id=p_session and searched_at>now()-interval '1 hour')>=200 then return; end if;
 if p_matched_variant_id is not null then select id into mid from public.variants where id=p_matched_variant_id; end if;
 hit:=mid is not null;
 insert into public.search_logs(query,is_hit,matched_field,matched_variant_id,session_id)
 values(q,hit,case when hit then left(nullif(btrim(p_matched_field),''),40) end,mid,p_session);
 if hit then
  update public.variants set search_hit_count=coalesce(search_hit_count,0)+1, last_searched_at=now() where id=mid;
 else
  update public.search_miss_queue m set miss_count=m.miss_count+1, last_seen_at=now(),
   unique_sessions=m.unique_sessions+case when exists(select 1 from public.search_logs l where l.session_id=p_session and lower(l.query)=lower(q) and l.searched_at<now()-interval '1 second') then 0 else 1 end
  where lower(m.query)=lower(q) and m.status in ('pending','in_review');
  if not found and not exists(select 1 from public.search_miss_queue where lower(query)=lower(q)) then
   insert into public.search_miss_queue(query) values(q);
  end if;
 end if;
end $$;

-- Members' curation worklist: unanswered searches first, then unclassified variants by demand.
create or replace function public.nfq_curation_worklist(p_limit int default 10)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare n int:=least(greatest(coalesce(p_limit,10),1),50);
begin
 if auth.uid() is null or public.nfq_member_role(auth.uid()) is null then
  raise exception 'A research account is required' using errcode='42501';
 end if;
 return jsonb_build_object(
  'misses',coalesce((select jsonb_agg(m) from (select jsonb_build_object('id',id,'query',query,'missCount',miss_count,'uniqueSessions',unique_sessions,
      'firstSeenAt',first_seen_at,'lastSeenAt',last_seen_at,'status',status) m
    from public.search_miss_queue where status in ('pending','in_review') order by miss_count desc, unique_sessions desc, last_seen_at desc limit n) x),'[]'::jsonb),
  'variants',coalesce((select jsonb_agg(v) from (select jsonb_build_object('id',v.id,'legacyName',v.legacy_name,'searchHits',coalesce(v.search_hit_count,0),
      'lastSearchedAt',v.last_searched_at,'gapScore',g.gap_score,'gapLevel',g.gap_level,'missing',g.missing_types) v
    from public.variants v left join lateral (select gap_score,gap_level,missing_types from public.research_gaps r where r.variant_id=v.id order by analyzed_at desc limit 1) g on true
    where v.cftr_class is null order by coalesce(v.search_hit_count,0) desc, coalesce(g.gap_score,0) desc, v.legacy_name limit n) y),'[]'::jsonb),
  'unclassifiedTotal',(select count(*) from public.variants where cftr_class is null),
  'openMissTotal',(select count(*) from public.search_miss_queue where status in ('pending','in_review')));
end $$;

-- Reviewer decision on a missed search: resolved (maps to a recorded variant) or dismissed.
create or replace function public.nfq_search_miss_decide(p_id bigint, p_decision text, p_variant_id bigint default null, p_note text default null)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare uid uuid:=auth.uid(); role text:=public.nfq_member_role(auth.uid()); txt text:=nullif(btrim(p_note),'');
begin
 if uid is null or role not in ('reviewer','administrator') then raise exception 'Reviewer access is required' using errcode='42501'; end if;
 if p_decision not in ('resolved','dismissed') then raise exception 'Decision must be resolved or dismissed' using errcode='22023'; end if;
 if txt is null or length(txt)<10 or length(txt)>500 then raise exception 'A note of 10-500 characters is required' using errcode='22023'; end if;
 if p_decision='resolved' and (p_variant_id is null or not exists(select 1 from public.variants where id=p_variant_id)) then
  raise exception 'Resolving requires a recorded variant' using errcode='22023'; end if;
 update public.search_miss_queue set status=p_decision, resolved_variant_id=case when p_decision='resolved' then p_variant_id end,
  resolved_at=now(), resolved_by=uid, notes=txt
 where id=p_id and status in ('pending','in_review');
 if not found then raise exception 'Search miss not found or already decided' using errcode='P0002'; end if;
 return jsonb_build_object('id',p_id,'status',p_decision,'decidedAt',now());
end $$;

revoke all on function public.nfq_log_search(text,bigint,text,text) from public;
grant execute on function public.nfq_log_search(text,bigint,text,text) to anon, authenticated;
revoke all on function public.nfq_curation_worklist(int) from public, anon;
grant execute on function public.nfq_curation_worklist(int) to authenticated;
revoke all on function public.nfq_search_miss_decide(bigint,text,bigint,text) from public, anon;
grant execute on function public.nfq_search_miss_decide(bigint,text,bigint,text) to authenticated;
