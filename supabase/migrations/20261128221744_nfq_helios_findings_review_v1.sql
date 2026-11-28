-- NFQ-022 / NFQ-023 — HELIOS findings review (inbox, claim/release, decide, revalidate, trail, calibration)
-- Restores the original HELIOS review loop on top of the research-membership model:
--   * reads: any active research member; claims/decisions: reviewer or administrator
--   * identity comes from auth.uid(), never from a client-supplied name
--   * a finding that changes data is applied only if the live value still equals the value the bot saw
--   * every decision writes helios_audit_log and updates helios_feedback (calibration)
-- Additive only: no existing rows are modified by this migration.

alter table public.helios_pending_review add column if not exists claimed_by_id uuid;
alter table public.helios_audit_log add column if not exists actor_id uuid;

-- ---------------------------------------------------------------- helpers
create or replace function public.nfq_member_role(p_user uuid)
returns text language sql stable security definer set search_path = '' as $$
  select m.role from public.nfq_research_memberships m
  where m.user_id = p_user and m.revoked_at is null
  order by case m.role when 'administrator' then 3 when 'reviewer' then 2 when 'contributor' then 1 else 0 end desc
  limit 1
$$;

create or replace function public.nfq_member_display(p_user uuid)
returns text language sql stable security definer set search_path = '' as $$
  select coalesce(nullif(btrim(p.display_name), ''), 'Member ' || left(p_user::text, 8))
  from (select p_user as u) x
  left join public.nfq_professional_profiles p on p.user_id = x.u
$$;

-- What a decision on a finding is allowed to do.
--   apply_change      : approving writes proposed_value into a whitelisted clinical field
--   confirm_duplicate : decision only; merging records is a separate, audited data operation
--   acknowledge       : informational finding; decision only
create or replace function public.nfq_helios_action_kind(p_item_type text, p_field text)
returns text language sql immutable set search_path = '' as $$
  select case
    when p_item_type in ('INTERNAL_LOGIC','CONTRADICTION','EXTERNAL_GUIDELINE','DRIFT_ALERT')
         and p_field in ('eti_prediction','alyftrek_prediction','cftr_class','class_subtype') then 'apply_change'
    when p_item_type = 'INTERNAL_DUPLICATE' then 'confirm_duplicate'
    else 'acknowledge' end
$$;

-- Payloads were historically stored as JSON text inside jsonb; read both shapes.
create or replace function public.nfq_helios_payload(p jsonb)
returns jsonb language plpgsql immutable set search_path = '' as $$
begin
  if p is null then return '[]'::jsonb; end if;
  if jsonb_typeof(p) = 'string' then
    begin return (p #>> '{}')::jsonb; exception when others then return jsonb_build_array(p #>> '{}'); end;
  end if;
  return p;
end $$;

create or replace function public.nfq_variant_field(p_variant bigint, p_field text)
returns text language sql stable security definer set search_path = '' as $$
  select case p_field
    when 'eti_prediction' then v.eti_prediction
    when 'alyftrek_prediction' then v.alyftrek_prediction
    when 'cftr_class' then v.cftr_class
    when 'class_subtype' then v.class_subtype
    when 'legacy_name' then v.legacy_name
    when 'protein_name' then v.protein_name
    when 'cdna_name' then v.cdna_name
    when 'alt_names' then v.alt_names
  end
  from public.variants v where v.id = p_variant
$$;

-- ------------------------------------------------------------- revalidate
-- Supersedes pending findings that no longer describe the live record.
create or replace function public.nfq_helios_revalidate()
returns integer language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := (select auth.uid());
  r record; reason text; n integer := 0; live text;
begin
  if actor is not null and coalesce(public.nfq_member_role(actor), '') not in ('reviewer','administrator') then
    raise exception 'Reviewer access required' using errcode = '42501';
  end if;
  for r in select h.* from public.helios_pending_review h
           where h.status in ('pending','deferred') for update loop
    reason := null;
    if r.variant_id is not null and not exists (select 1 from public.variants v where v.id = r.variant_id) then
      reason := 'Variant no longer exists (merged or archived)';
    elsif public.nfq_helios_action_kind(r.item_type, r.proposed_field) = 'apply_change' then
      live := public.nfq_variant_field(r.variant_id, r.proposed_field);
      if live is not distinct from r.proposed_value then
        reason := 'Proposed value is already recorded';
      elsif live is distinct from r.current_value then
        reason := format('Record changed since the finding (now %s)', coalesce(live, 'empty'));
      end if;
    elsif r.item_type = 'INTERNAL_DUPLICATE' and r.proposed_value is not null
          and not exists (select 1 from public.variants v where v.legacy_name = r.proposed_value) then
      reason := 'Duplicate name no longer a separate record (merged)';
    end if;
    if reason is not null then
      update public.helios_pending_review set status = 'superseded', reviewer_note = reason,
        reviewed_by = 'HELIOS revalidation', reviewed_at = now(), updated_at = now(),
        claimed_by = null, claimed_by_id = null, claimed_at = null, claim_expires_at = null
      where id = r.id;
      insert into public.helios_audit_log(review_id, action, clinician_name, clinician_role, variant_id, variant_name,
        item_type, note, review_snapshot, actor_id)
      values (r.id, 'superseded', 'HELIOS revalidation', 'system', r.variant_id, r.variant_name, r.item_type, reason,
        to_jsonb(r), actor);
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;

-- ------------------------------------------------------------------ queue
create or replace function public.nfq_helios_queue(
  p_status text default 'pending', p_item_type text default null, p_priority text default null,
  p_limit integer default 25, p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  actor uuid := (select auth.uid());
  result jsonb;
begin
  if actor is null or public.nfq_member_role(actor) is null then
    raise exception 'FQ research membership required' using errcode = '42501';
  end if;
  if p_status not in ('pending','deferred','approved','rejected','superseded')
     or p_limit not between 1 and 50 or p_offset not between 0 and 5000
     or (p_priority is not null and p_priority not in ('URGENT','ROUTINE','LOW'))
     or (p_item_type is not null and p_item_type !~ '^[A-Z_]{3,40}$') then
    raise exception 'Invalid HELIOS queue request' using errcode = '22023';
  end if;

  with base as (
    select h.* from public.helios_pending_review h
    where (case when p_status = 'pending'
                then h.status = 'pending' or (h.status = 'deferred' and h.deferred_until <= current_date)
                else h.status = p_status end)
      and (p_item_type is null or h.item_type = p_item_type)
      and (p_priority is null or h.priority = p_priority)
  ), page as (
    select b.*, v.legacy_name as live_name,
           public.nfq_variant_field(b.variant_id, b.proposed_field) as live_value
    from base b left join public.variants v on v.id = b.variant_id
    order by case b.priority when 'URGENT' then 0 when 'ROUTINE' then 1 else 2 end, b.created_at, b.id
    limit p_limit offset p_offset
  )
  select jsonb_build_object(
    'offset', p_offset,
    'total', (select count(*) from base),
    'counts', coalesce((select jsonb_object_agg(item_type, n) from (select item_type, count(*) n from base group by 1) c), '{}'::jsonb),
    'items', coalesce((select jsonb_agg(jsonb_build_object(
        'id', p.id, 'itemType', p.item_type, 'priority', p.priority,
        'variantId', p.variant_id, 'variantName', coalesce(p.live_name, p.variant_name),
        'summary', p.bot_summary, 'reasoning', p.bot_reasoning, 'confidence', p.bot_confidence,
        'proposedField', p.proposed_field, 'proposedValue', p.proposed_value,
        'currentValue', p.current_value, 'liveValue', p.live_value,
        'actionKind', public.nfq_helios_action_kind(p.item_type, p.proposed_field),
        'evidence', public.nfq_helios_payload(p.evidence_payload), 'scanSource', p.scan_source,
        'status', p.status, 'deferredUntil', p.deferred_until, 'deferCount', coalesce(p.defer_count, 0),
        'createdAt', p.created_at, 'updatedAt', p.updated_at,
        'claimedBy', case when p.claim_expires_at > now() then p.claimed_by end,
        'claimedByMe', (p.claimed_by_id = actor and p.claim_expires_at > now()),
        'claimExpiresAt', case when p.claim_expires_at > now() then p.claim_expires_at end,
        'reviewedBy', p.reviewed_by, 'reviewedAt', p.reviewed_at, 'reviewerNote', p.reviewer_note)
      order by case p.priority when 'URGENT' then 0 when 'ROUTINE' then 1 else 2 end, p.created_at, p.id)
      from page p), '[]'::jsonb)
  ) into result;
  return result;
end $$;

-- ---------------------------------------------------------- claim/release
create or replace function public.nfq_helios_claim(p_item_id bigint)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid := (select auth.uid()); r public.helios_pending_review%rowtype;
begin
  if actor is null or coalesce(public.nfq_member_role(actor), '') not in ('reviewer','administrator') then
    raise exception 'Reviewer access required' using errcode = '42501';
  end if;
  update public.helios_pending_review set claimed_by = public.nfq_member_display(actor), claimed_by_id = actor,
    claimed_at = now(), claim_expires_at = now() + interval '15 minutes'
  where id = p_item_id and status in ('pending','deferred')
    and (claimed_by_id is null or claimed_by_id = actor or claim_expires_at is null or claim_expires_at < now())
  returning * into r;
  if not found then
    raise exception 'Finding unavailable or claimed by another reviewer' using errcode = '55P03';
  end if;
  return jsonb_build_object('id', r.id, 'claimExpiresAt', r.claim_expires_at, 'updatedAt', r.updated_at);
end $$;

create or replace function public.nfq_helios_release(p_item_id bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare actor uuid := (select auth.uid());
begin
  if actor is null or coalesce(public.nfq_member_role(actor), '') not in ('reviewer','administrator') then
    raise exception 'Reviewer access required' using errcode = '42501';
  end if;
  update public.helios_pending_review set claimed_by = null, claimed_by_id = null, claimed_at = null, claim_expires_at = null
  where id = p_item_id and claimed_by_id = actor;
end $$;

-- ----------------------------------------------------------------- decide
create or replace function public.nfq_helios_decide(
  p_item_id bigint, p_decision text, p_note text, p_expected_updated_at timestamptz,
  p_defer_until date default null, p_evidence_tier text default null, p_authority_source text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := (select auth.uid());
  v_role text := public.nfq_member_role(actor);
  v_who text; kind text; live text; applied boolean := false;
  r public.helios_pending_review%rowtype;
  v_note text := btrim(coalesce(p_note, ''));
  v_src text := nullif(btrim(coalesce(p_authority_source, '')), '');
begin
  if actor is null or coalesce(v_role, '') not in ('reviewer','administrator') then
    raise exception 'Reviewer access required' using errcode = '42501';
  end if;
  if p_item_id is null or p_decision not in ('approved','rejected','deferred')
     or length(v_note) not between 15 and 900 or v_note ~ '[[:cntrl:]]'
     or (p_decision = 'deferred' and (p_defer_until is null or p_defer_until <= current_date or p_defer_until > current_date + 365)) then
    raise exception 'Invalid HELIOS decision' using errcode = '22023';
  end if;
  v_who := public.nfq_member_display(actor);

  select * into r from public.helios_pending_review where id = p_item_id for update;
  if not found or r.status not in ('pending','deferred') then
    raise exception 'Finding unavailable or already decided' using errcode = '22023';
  end if;
  if r.updated_at is distinct from p_expected_updated_at then
    raise exception 'Finding changed since it was opened; reload' using errcode = '40001';
  end if;
  if r.claimed_by_id is not null and r.claimed_by_id <> actor and r.claim_expires_at > now() then
    raise exception 'Finding is claimed by another reviewer' using errcode = '55P03';
  end if;

  kind := public.nfq_helios_action_kind(r.item_type, r.proposed_field);
  if p_decision = 'approved' and kind = 'apply_change' then
    if v_src is null or length(v_src) not between 8 and 250 or v_src ~ '[[:cntrl:]]' then
      raise exception 'An authority source (8–250 characters) is required to change a clinical field' using errcode = '22023';
    end if;
    if r.proposed_field = 'eti_prediction' and coalesce(p_evidence_tier, '') not in ('fda_approved','fda_non_responsive','literature','insufficient') then
      raise exception 'ETI changes require an evidence tier' using errcode = '22023';
    end if;
    if r.proposed_field = 'alyftrek_prediction' and coalesce(p_evidence_tier, '') not in ('clinical_trial','frt_assay','extrapolation','insufficient') then
      raise exception 'Alyftrek changes require an evidence tier' using errcode = '22023';
    end if;
    perform 1 from public.variants where id = r.variant_id for update;
    live := public.nfq_variant_field(r.variant_id, r.proposed_field);
    if live is distinct from r.current_value then
      raise exception 'Variant changed since the finding; run revalidation' using errcode = '40001';
    end if;
    update public.variants set
      eti_prediction = case when r.proposed_field = 'eti_prediction' then r.proposed_value else eti_prediction end,
      eti_evidence_tier = case when r.proposed_field = 'eti_prediction' then p_evidence_tier else eti_evidence_tier end,
      eti_authority_source = case when r.proposed_field = 'eti_prediction' then v_src else eti_authority_source end,
      alyftrek_prediction = case when r.proposed_field = 'alyftrek_prediction' then r.proposed_value else alyftrek_prediction end,
      alyftrek_evidence_tier = case when r.proposed_field = 'alyftrek_prediction' then p_evidence_tier else alyftrek_evidence_tier end,
      cftr_class = case when r.proposed_field = 'cftr_class' then r.proposed_value else cftr_class end,
      class_subtype = case when r.proposed_field = 'class_subtype' then r.proposed_value else class_subtype end,
      updated_at = now()
    where id = r.variant_id;
    applied := true;
  end if;

  update public.helios_pending_review set
    status = p_decision, reviewer_note = v_note, reviewed_by = v_who, reviewed_by_role = v_role, reviewed_at = now(),
    deferred_until = case when p_decision = 'deferred' then p_defer_until else deferred_until end,
    defer_count = coalesce(defer_count, 0) + case when p_decision = 'deferred' then 1 else 0 end,
    claimed_by = null, claimed_by_id = null, claimed_at = null, claim_expires_at = null, updated_at = now()
  where id = r.id;

  -- A resolved source conflict closes its contradiction record.
  if r.item_type = 'CONTRADICTION' and p_decision in ('approved','rejected')
     and (public.nfq_helios_payload(r.evidence_payload) ->> 'contradiction_id') ~ '^[0-9]+$' then
    update public.contradictions set resolved = true, resolved_at = now(), resolved_by = v_who,
      resolved_note = p_decision || ': ' || v_note || coalesce(' [source: ' || v_src || ']', '')
    where id = (public.nfq_helios_payload(r.evidence_payload) ->> 'contradiction_id')::bigint;
  end if;

  insert into public.helios_audit_log(review_id, action, clinician_name, clinician_role, variant_id, variant_name,
    item_type, note, db_change_field, db_change_old, db_change_new, review_snapshot, actor_id)
  values (r.id, p_decision, v_who, v_role, r.variant_id, r.variant_name, r.item_type,
    v_note || coalesce(' [source: ' || v_src || ']', ''),
    case when applied then r.proposed_field end, case when applied then live end,
    case when applied then r.proposed_value end, to_jsonb(r), actor);

  insert into public.helios_feedback(scan_source, item_type, approved, rejected, deferred, total, last_updated)
  values (coalesce(r.scan_source, 'UNKNOWN'), r.item_type,
    (p_decision = 'approved')::int, (p_decision = 'rejected')::int, (p_decision = 'deferred')::int, 1, now())
  on conflict (scan_source, item_type) do update set
    approved = public.helios_feedback.approved + excluded.approved,
    rejected = public.helios_feedback.rejected + excluded.rejected,
    deferred = public.helios_feedback.deferred + excluded.deferred,
    total = public.helios_feedback.total + 1, last_updated = now();

  return jsonb_build_object('id', r.id, 'status', p_decision, 'applied', applied);
end $$;

-- -------------------------------------------------------- trail/calibration
create or replace function public.nfq_helios_trail(p_limit integer default 25, p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare actor uuid := (select auth.uid());
begin
  if actor is null or public.nfq_member_role(actor) is null then
    raise exception 'FQ research membership required' using errcode = '42501';
  end if;
  if p_limit not between 1 and 50 or p_offset not between 0 and 10000 then
    raise exception 'Invalid trail request' using errcode = '22023';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', a.id, 'reviewId', a.review_id, 'action', a.action, 'by', a.clinician_name, 'role', a.clinician_role,
      'variantName', a.variant_name, 'itemType', a.item_type, 'note', a.note,
      'field', a.db_change_field, 'oldValue', a.db_change_old, 'newValue', a.db_change_new, 'at', a.created_at)
    order by a.created_at desc, a.id desc)
    from (select * from public.helios_audit_log order by created_at desc, id desc limit p_limit offset p_offset) a), '[]'::jsonb);
end $$;

-- Calibration is derived from the audit trail (the record of truth), per source and finding type.
create or replace function public.nfq_helios_calibration()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare actor uuid := (select auth.uid());
begin
  if actor is null or public.nfq_member_role(actor) is null then
    raise exception 'FQ research membership required' using errcode = '42501';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'scanSource', s.scan_source, 'itemType', s.item_type, 'approved', s.approved, 'rejected', s.rejected,
      'deferred', s.deferred, 'superseded', s.superseded, 'pending', s.pending,
      'precision', case when s.approved + s.rejected > 0 then round(s.approved::numeric / (s.approved + s.rejected), 3) end)
    order by s.pending desc, s.item_type)
    from (select coalesce(h.scan_source, 'UNKNOWN') scan_source, h.item_type,
            count(*) filter (where h.status = 'approved') approved,
            count(*) filter (where h.status = 'rejected') rejected,
            count(*) filter (where h.status = 'deferred') deferred,
            count(*) filter (where h.status = 'superseded') superseded,
            count(*) filter (where h.status = 'pending') pending
          from public.helios_pending_review h group by 1, 2) s), '[]'::jsonb);
end $$;

-- ------------------------------------------------------------------ grants
revoke all on function public.nfq_member_role(uuid), public.nfq_member_display(uuid),
  public.nfq_variant_field(bigint, text) from public, anon, authenticated;
revoke all on function public.nfq_helios_action_kind(text, text), public.nfq_helios_payload(jsonb) from public, anon;
revoke all on function public.nfq_helios_revalidate(), public.nfq_helios_queue(text, text, text, integer, integer),
  public.nfq_helios_claim(bigint), public.nfq_helios_release(bigint),
  public.nfq_helios_decide(bigint, text, text, timestamptz, date, text, text),
  public.nfq_helios_trail(integer, integer), public.nfq_helios_calibration() from public, anon;
grant execute on function public.nfq_helios_revalidate(), public.nfq_helios_queue(text, text, text, integer, integer),
  public.nfq_helios_claim(bigint), public.nfq_helios_release(bigint),
  public.nfq_helios_decide(bigint, text, text, timestamptz, date, text, text),
  public.nfq_helios_trail(integer, integer), public.nfq_helios_calibration() to authenticated;
