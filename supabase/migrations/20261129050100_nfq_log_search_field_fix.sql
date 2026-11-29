-- Fix: search_logs.matched_field accepts only legacy_name, protein_name, cdna_name, alt_names.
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
 values(q,hit,case when hit and p_matched_field in ('legacy_name','protein_name','cdna_name','alt_names') then p_matched_field end,mid,p_session);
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

