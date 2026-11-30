-- Access requests v1: outside researchers ask for an account; an administrator decides.
-- Approval does not grant any capability: it leads to the normal guest invitation
-- (nfq-admin-invite), which also proves the requester owns the address. Research
-- capabilities are then granted explicitly through the audited role management.

create table if not exists nfq_audit.access_requests(
  id bigint generated always as identity primary key,
  email text not null check (length(email) between 6 and 254 and email=lower(email) and email ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$'),
  full_name text not null check (length(full_name) between 2 and 120),
  institution text not null check (length(institution) between 2 and 160),
  position text check (length(position)<=120),
  country text check (length(country)<=80),
  orcid text check (orcid is null or orcid ~ '^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$'),
  capability text not null default 'read' check (capability in ('read','contribute','review')),
  purpose text not null check (length(purpose) between 20 and 1200),
  language text not null default 'en' check (language in ('en','es')),
  status text not null default 'pending' check (status in ('pending','approved','declined','withdrawn')),
  source_hash text,                       -- salted hash of the client address, for rate limiting only
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid,
  decision_note text check (length(decision_note)<=600)
);
create unique index if not exists access_requests_one_pending on nfq_audit.access_requests(email) where status='pending';
create index if not exists access_requests_status_idx on nfq_audit.access_requests(status,created_at desc);
create index if not exists access_requests_source_idx on nfq_audit.access_requests(source_hash,created_at);
alter table nfq_audit.access_requests enable row level security;

insert into nfq_audit.platform_settings(key,value)
values('request_salt',jsonb_build_object('salt',encode(extensions.gen_random_bytes(24),'hex')))
on conflict (key) do nothing;

-- Public submission. Same answer whether or not the address is new, so the form
-- cannot be used to discover who has asked for access.
create or replace function public.nfq_access_request_submit(
  p_email text,p_full_name text,p_institution text,p_purpose text,
  p_capability text default 'read',p_position text default null,p_country text default null,
  p_orcid text default null,p_language text default 'en',p_website text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_email text:=lower(btrim(p_email));v_hash text;v_ip text;v_salt text;
begin
  if nullif(btrim(p_website),'') is not null then return jsonb_build_object('received',true); end if; -- honeypot
  if auth.uid() is not null then raise exception 'Already signed in' using errcode='22023'; end if;
  v_ip:=split_part(coalesce(current_setting('request.headers',true)::json->>'x-forwarded-for',''),',',1);
  select value->>'salt' into v_salt from nfq_audit.platform_settings where key='request_salt';
  v_hash:=encode(extensions.digest(v_salt||btrim(v_ip),'sha256'),'hex');
  if (select count(*) from nfq_audit.access_requests where source_hash=v_hash and created_at>now()-interval '1 hour')>=5
     or (select count(*) from nfq_audit.access_requests where status='pending')>=300 then
    raise exception 'Too many requests' using errcode='53400'; end if;
  if exists(select 1 from nfq_audit.access_requests where email=v_email and status='pending') then
    return jsonb_build_object('received',true); end if;
  begin
    insert into nfq_audit.access_requests(email,full_name,institution,position,country,orcid,capability,purpose,language,source_hash)
    values(v_email,btrim(p_full_name),btrim(p_institution),nullif(btrim(p_position),''),nullif(btrim(p_country),''),
      nullif(upper(btrim(p_orcid)),''),coalesce(p_capability,'read'),btrim(p_purpose),coalesce(p_language,'en'),v_hash);
  exception when check_violation then
    raise exception 'Invalid request' using errcode='22023';
  end;
  return jsonb_build_object('received',true);
end $$;

create or replace function public.nfq_access_requests_list(p_status text default 'pending') returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if not public.nfq_is_admin() then raise exception 'Administrator required' using errcode='42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'email',r.email,'fullName',r.full_name,'institution',r.institution,
      'position',r.position,'country',r.country,'orcid',r.orcid,'capability',r.capability,'purpose',r.purpose,'language',r.language,
      'status',r.status,'createdAt',r.created_at,'decidedAt',r.decided_at,'decisionNote',r.decision_note,
      'invitation',(select jsonb_build_object('status',i.status,'at',i.updated_at) from public.nfq_account_invitations i
                    where i.recipient_email=r.email and i.requested_at>=r.created_at order by i.requested_at desc limit 1),
      'hasAccount',exists(select 1 from auth.users u where lower(u.email)=r.email))
    order by r.created_at desc)
   from (select * from nfq_audit.access_requests where p_status='all' or status=p_status order by created_at desc limit 200) r),'[]'::jsonb);
end $$;

create or replace function public.nfq_access_request_decide(p_id bigint,p_decision text,p_note text default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r nfq_audit.access_requests;
begin
  if not public.nfq_is_admin() then raise exception 'Administrator required' using errcode='42501'; end if;
  if p_decision not in ('approved','declined') then raise exception 'Invalid decision' using errcode='22023'; end if;
  if p_decision='declined' and length(btrim(coalesce(p_note,'')))<5 then
    raise exception 'A reason is required to decline' using errcode='22023'; end if;
  update nfq_audit.access_requests set status=p_decision,decided_at=now(),decided_by=auth.uid(),decision_note=nullif(btrim(p_note),'')
   where id=p_id and status='pending' returning * into r;
  if not found then raise exception 'Request not pending' using errcode='P0002'; end if;
  return jsonb_build_object('id',r.id,'email',r.email,'status',r.status);
end $$;


revoke all on function public.nfq_access_request_submit(text,text,text,text,text,text,text,text,text,text),
  public.nfq_access_requests_list(text),public.nfq_access_request_decide(bigint,text,text) from public;
grant execute on function public.nfq_access_request_submit(text,text,text,text,text,text,text,text,text,text) to anon;
grant execute on function public.nfq_access_requests_list(text),public.nfq_access_request_decide(bigint,text,text) to authenticated;
