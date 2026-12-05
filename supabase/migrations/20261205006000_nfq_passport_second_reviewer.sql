-- Two-person rule for change passports.
--
-- A change passport changes what the platform answers. Until now one reviewer could approve it
-- alone. Now the first approval is recorded as a sign-off and the passport stays a draft; it is
-- approved (verification document issued, reference accepted) only when a different reviewer or
-- administrator approves it as well. One reviewer can still dismiss, with a reason: stopping a
-- change is always safe. The passport row, its "decided passports are final" trigger and the
-- reference acceptance on decision are unchanged.

create table nfq_audit.change_passport_signoff (
  passport_id bigint primary key references nfq_audit.change_passport(id),
  signed_by   uuid not null,
  signed_at   timestamptz not null default now(),
  note        text check (note is null or length(note) <= 1000)
);
alter table nfq_audit.change_passport_signoff enable row level security;
revoke all on nfq_audit.change_passport_signoff from anon, authenticated;

create function nfq_audit.change_passport_signoff_final() returns trigger
language plpgsql set search_path to '' as $$
begin
  raise exception 'A sign-off is never changed or deleted';
end $$;
create trigger change_passport_signoff_final before update or delete on nfq_audit.change_passport_signoff
  for each row execute function nfq_audit.change_passport_signoff_final();

create or replace function public.nfq_change_passport_decide(p_id bigint, p_decision text, p_note text default null)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare role text := public.nfq_member_role(auth.uid()); p nfq_audit.change_passport; doc jsonb;
  note text := nullif(btrim(coalesce(p_note, '')), ''); s nfq_audit.change_passport_signoff;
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
  select * into s from nfq_audit.change_passport_signoff where passport_id = p_id;
  if p_decision = 'approved' then
    if s.passport_id is null then
      insert into nfq_audit.change_passport_signoff (passport_id, signed_by, note) values (p_id, auth.uid(), note);
      return jsonb_build_object('id', p_id, 'status', 'draft', 'signoff', 'first');
    end if;
    if s.signed_by = auth.uid() then
      raise exception 'You gave the first approval; a second reviewer must approve' using errcode = '42501';
    end if;
    doc := public.nfq_document_issue('Change passport', p.headline, nfq_audit.change_passport_shared(p));
  end if;
  update nfq_audit.change_passport set status = p_decision, decided_by = auth.uid(), decided_at = now(),
    decision_note = note, document_code = doc->>'code' where id = p_id;
  return jsonb_build_object('id', p_id, 'status', p_decision, 'documentCode', doc->>'code');
end $function$;

do $$
declare def text := pg_get_functiondef('public.nfq_change_passports()'::regprocedure);
  old text := '''documentCode'', p.document_code, ''correctiveActionId'', p.corrective_action_id,';
  new text := '''documentCode'', p.document_code, ''correctiveActionId'', p.corrective_action_id,' || chr(10) ||
    '        ''firstApproval'', (select jsonb_build_object(''by'', public.nfq_member_display(s.signed_by), ''at'', s.signed_at, ''mine'', s.signed_by = auth.uid(), ''note'', s.note)' || chr(10) ||
    '                           from nfq_audit.change_passport_signoff s where s.passport_id = p.id),';
begin
  if position(old in def) = 0 then raise exception 'nfq_change_passports has changed; patch not applied'; end if;
  execute replace(def, old, new);
end $$;
