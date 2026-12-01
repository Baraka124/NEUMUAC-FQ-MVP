-- Research purpose on access requests becomes optional (requested by the owner, 1 Dec 2026).
-- An empty answer is stored as null; a given purpose keeps the 1200-character ceiling.
alter table nfq_audit.access_requests alter column purpose drop not null;
alter table nfq_audit.access_requests drop constraint access_requests_purpose_check;
alter table nfq_audit.access_requests add constraint access_requests_purpose_check
  check (purpose is null or (length(purpose) between 1 and 1200));

do $$
declare d text; n text;
begin
  d:=pg_get_functiondef('public.nfq_access_request_submit(text,text,text,text,text,text,text,text,text,text)'::regprocedure);
  n:=replace(d,'coalesce(p_capability,''read''),btrim(p_purpose),','coalesce(p_capability,''read''),nullif(btrim(p_purpose),''''),');
  if n=d then raise exception 'purpose insert expression not found'; end if;
  execute n;
end $$;
