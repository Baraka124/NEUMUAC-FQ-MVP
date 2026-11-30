-- Supabase default privileges grant EXECUTE to anon/authenticated directly. Admin
-- functions already refuse non-administrators; this removes anonymous access entirely,
-- and keeps the access-request form for signed-out visitors only.
revoke execute on function public.nfq_access_requests_list(text),public.nfq_access_request_decide(bigint,text,text),
  public.nfq_usage_set(boolean,int,text),public.nfq_usage_settings(),public.nfq_is_admin() from anon;
revoke execute on function public.nfq_access_request_submit(text,text,text,text,text,text,text,text,text,text) from authenticated;
