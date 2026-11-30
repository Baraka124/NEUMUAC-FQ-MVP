-- Sign in with neumDESK. neumDESK is the identity provider: for a signed-in neumDESK user it issues
-- a short-lived signed assertion (HS256, issuer "neumdesk", audience "neumuacfq", 2 minutes, a
-- random jti and the nonce neumuacFQ sent). The edge function nfq-desk-signin verifies it, refuses a
-- reused jti, and signs in the neumuacFQ account linked to that neumDESK user.
--
-- Rules:
--  * Linking never grants anything: research roles stay in nfq_research_memberships, granted by an
--    administrator. A link only means "this neumDESK person is this neumuacFQ account".
--  * A link is made (a) by a signed-in neumuacFQ user choosing "Connect my neumDESK", or (b) on the
--    first neumDESK sign-in when a neumuacFQ account with the same confirmed email exists.
--    Otherwise nothing is created; the person can send an access request marked as from neumDESK.
--  * Unlinking keeps the row with an end date. Every sign-in and link is recorded.

create table if not exists nfq_audit.desk_links(
  desk_user_id text primary key check (length(desk_user_id) between 1 and 80),
  user_id uuid not null,
  desk_email text not null,
  linked_at timestamptz not null default now(),
  linked_via text not null check (linked_via in ('connect','email_match')),
  unlinked_at timestamptz,
  last_signin_at timestamptz);
create unique index if not exists desk_links_active_user on nfq_audit.desk_links(user_id) where unlinked_at is null;
alter table nfq_audit.desk_links enable row level security;

create table if not exists nfq_audit.desk_assertions(
  jti text primary key check (length(jti) between 16 and 80),
  desk_user_id text not null,
  outcome text not null,
  used_at timestamptz not null default now());
alter table nfq_audit.desk_assertions enable row level security;

-- Service role only (edge function): record the assertion once; a reused jti raises.
create or replace function public.nfq_desk_assertion_use(p_jti text, p_desk_user_id text, p_outcome text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  insert into nfq_audit.desk_assertions(jti, desk_user_id, outcome) values (p_jti, p_desk_user_id, left(p_outcome, 40));
  return true;
exception when unique_violation then
  raise exception 'Assertion already used' using errcode = '23505';
end $$;

-- Service role only: resolve or create the link for a verified neumDESK identity.
-- p_current_user is the neumuacFQ account signed in at the time (Connect flow), or null.
create or replace function public.nfq_desk_resolve(p_desk_user_id text, p_email text, p_current_user uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare l nfq_audit.desk_links; uid uuid; em text := lower(btrim(p_email));
begin
  select * into l from nfq_audit.desk_links where desk_user_id = p_desk_user_id and unlinked_at is null;
  if found then
    if p_current_user is not null and p_current_user <> l.user_id then
      return jsonb_build_object('outcome', 'linked_elsewhere'); end if;
    update nfq_audit.desk_links set last_signin_at = now() where desk_user_id = p_desk_user_id;
    return jsonb_build_object('outcome', 'signed_in', 'userId', l.user_id, 'email', (select email from auth.users where id = l.user_id));
  end if;
  if p_current_user is not null then
    if exists (select 1 from nfq_audit.desk_links where user_id = p_current_user and unlinked_at is null) then
      return jsonb_build_object('outcome', 'account_has_other_link'); end if;
    uid := p_current_user;
    insert into nfq_audit.desk_links(desk_user_id, user_id, desk_email, linked_via, last_signin_at) values (p_desk_user_id, uid, em, 'connect', now())
    on conflict (desk_user_id) do update set user_id = excluded.user_id, desk_email = excluded.desk_email, linked_at = now(),
      linked_via = 'connect', unlinked_at = null, last_signin_at = now();
    return jsonb_build_object('outcome', 'linked', 'userId', uid, 'email', (select email from auth.users where id = uid));
  end if;
  select u.id into uid from auth.users u where lower(u.email) = em and u.email_confirmed_at is not null
     and not exists (select 1 from nfq_audit.desk_links d where d.user_id = u.id and d.unlinked_at is null) limit 1;
  if uid is null then return jsonb_build_object('outcome', 'no_account'); end if;
  insert into nfq_audit.desk_links(desk_user_id, user_id, desk_email, linked_via, last_signin_at) values (p_desk_user_id, uid, em, 'email_match', now())
  on conflict (desk_user_id) do update set user_id = excluded.user_id, desk_email = excluded.desk_email, linked_at = now(),
    linked_via = 'email_match', unlinked_at = null, last_signin_at = now();
  return jsonb_build_object('outcome', 'linked', 'userId', uid, 'email', (select email from auth.users where id = uid));
end $$;
revoke execute on function public.nfq_desk_assertion_use(text, text, text), public.nfq_desk_resolve(text, text, uuid) from public, anon, authenticated;
grant execute on function public.nfq_desk_assertion_use(text, text, text), public.nfq_desk_resolve(text, text, uuid) to service_role;

-- The signed-in user's own link, and unlinking it.
create or replace function public.nfq_desk_link_status() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce((select jsonb_build_object('linked', true, 'deskEmail', d.desk_email, 'linkedAt', d.linked_at, 'via', d.linked_via, 'lastSignInAt', d.last_signin_at)
    from nfq_audit.desk_links d where d.user_id = auth.uid() and d.unlinked_at is null), jsonb_build_object('linked', false))
  where auth.uid() is not null
$$;
create or replace function public.nfq_desk_unlink() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if auth.uid() is null then raise exception 'Sign in first' using errcode = '42501'; end if;
  update nfq_audit.desk_links set unlinked_at = now() where user_id = auth.uid() and unlinked_at is null;
  get diagnostics n = row_count;
  return jsonb_build_object('unlinked', n > 0);
end $$;
revoke execute on function public.nfq_desk_link_status(), public.nfq_desk_unlink() from public, anon;
grant execute on function public.nfq_desk_link_status(), public.nfq_desk_unlink() to authenticated;
