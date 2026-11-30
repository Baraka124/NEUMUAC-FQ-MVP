-- Single-use tokens authorise the source refresh edge function (issued by the scheduler; no shared secret).
create table if not exists nfq_audit.source_refresh_tokens(
  token uuid primary key default gen_random_uuid(),
  purpose text not null check (purpose in ('source_refresh','cftr2_sync')),
  issued_at timestamptz not null default now(),
  used_at timestamptz);
alter table nfq_audit.source_refresh_tokens enable row level security;

create or replace function public.nfq_refresh_token_issue(p_purpose text)
returns uuid language sql security definer set search_path = '' as $$
  insert into nfq_audit.source_refresh_tokens(purpose) values (p_purpose) returning token
$$;

create or replace function public.nfq_refresh_token_consume(p_token uuid, p_purpose text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update nfq_audit.source_refresh_tokens set used_at = now()
   where token = p_token and purpose = p_purpose and used_at is null and issued_at > now() - interval '15 minutes';
  return found;
end $$;

revoke execute on function public.nfq_refresh_token_issue(text) from public, anon, authenticated;
revoke execute on function public.nfq_refresh_token_consume(uuid, text) from public, anon, authenticated;
grant execute on function public.nfq_refresh_token_consume(uuid, text) to service_role;
