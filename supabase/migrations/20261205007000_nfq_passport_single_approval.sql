-- Back to a single approval for change passports (decision of the platform owner, 5 Dec 2026).
-- Reverts 20261205006000_nfq_passport_second_reviewer: one reviewer or administrator approves or
-- dismisses. No sign-off had been recorded, so nothing is lost.

do $$
declare def text := pg_get_functiondef('public.nfq_change_passports()'::regprocedure);
  old text := '        ''firstApproval'', (select jsonb_build_object(''by'', public.nfq_member_display(s.signed_by), ''at'', s.signed_at, ''mine'', s.signed_by = auth.uid(), ''note'', s.note)' || chr(10) ||
    '                           from nfq_audit.change_passport_signoff s where s.passport_id = p.id),' || chr(10);
begin
  if position(old in def) = 0 then raise exception 'nfq_change_passports has changed; patch not applied'; end if;
  execute replace(def, old, '');
end $$;

create or replace function public.nfq_change_passport_decide(p_id bigint, p_decision text, p_note text default null)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare role text := public.nfq_member_role(auth.uid()); p nfq_audit.change_passport; doc jsonb; note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if auth.uid() is null or role is null or role not in ('reviewer','administrator') then
    raise exception 'Change passports are decided by reviewers and administrators' using errcode = '42501';
  end if;
  if p_decision not in ('approved','dismissed') then raise exception 'Decide approved or dismissed' using errcode = '22023'; end if;
  if p_decision = 'dismissed' and note is null then raise exception 'Say why the passport is dismissed' using errcode = '22023'; end if;
  if length(note) > 1000 then raise exception 'The note is too long' using errcode = '22023'; end if;
  select * into p from nfq_audit.change_passport where id = p_id for update;
  if not found then raise exception 'No such change passport' using errcode = 'P0002'; end if;
  if p.status <> 'draft' then raise exception 'This change passport was already decided' using errcode = '55000'; end if;
  if p_decision = 'approved' then
    doc := public.nfq_document_issue('Change passport', p.headline, nfq_audit.change_passport_shared(p));
  end if;
  update nfq_audit.change_passport set status = p_decision, decided_by = auth.uid(), decided_at = now(),
    decision_note = note, document_code = doc->>'code' where id = p_id;
  return jsonb_build_object('id', p_id, 'status', p_decision, 'documentCode', doc->>'code');
end $function$;

do $$ begin
  if exists (select 1 from nfq_audit.change_passport_signoff) then raise exception 'Sign-offs exist; not removing the table'; end if;
end $$;
drop trigger change_passport_signoff_final on nfq_audit.change_passport_signoff;
drop function nfq_audit.change_passport_signoff_final();
drop table nfq_audit.change_passport_signoff;
