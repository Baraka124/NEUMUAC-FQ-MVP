-- HELIOS helper: check one finding against every official source the platform holds
-- (nfq_audit.allele_evidence). Read-only, for research members. Written rules, no model:
-- each source says "supports", "contradicts" or nothing, and the verdict follows from them.
-- Decidable today: proposals on the ETI response field. Everything else is reported with the
-- evidence and the verdict "undecided" (official sources do not decide it).
create or replace function public.nfq_helios_verify(p_item_id bigint) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare actor uuid := (select auth.uid()); h public.helios_pending_review; e jsonb; checks jsonb := '[]'::jsonb;
  cftr2 text; t6 jsonb; cls text; lab jsonb; t4 jsonb; v text; sup int; con int; verdict text; reason text;
begin
  if actor is null or public.nfq_member_role(actor) is null then
    raise exception 'FQ research membership required' using errcode = '42501'; end if;
  select * into h from public.helios_pending_review where id = p_item_id;
  if not found then raise exception 'Finding not found' using errcode = 'P0002'; end if;
  if h.variant_id is null then
    return jsonb_build_object('findingId', h.id, 'verdict', 'undecided', 'reason', 'The finding is not attached to a catalogue variant.', 'checks', checks, 'computedAt', now());
  end if;
  e := nfq_audit.allele_evidence(h.variant_id);
  cftr2 := e->'allele'->'sources'->'cftr2'->>'value';
  t6 := e->'usLabels'->'trikaftaTable6';
  cls := e->'classI'->>'group';
  lab := e->'laboratory'->'bihler2026'->0;
  t4 := e->'euLabels'->'alyftrekTable4'->0;
  v := h.proposed_value;

  if h.proposed_field = 'eti_prediction' and v in ('responsive','non_responsive') then
    -- CFTR2: a variant that does not cause CF has no modulator response to record.
    if cftr2 = 'Non CF-causing' then
      checks := checks || jsonb_build_object('source', 'CFTR2', 'date', e->'allele'->'sources'->'cftr2'->>'release',
        'says', 'Non CF-causing: a modulator response does not apply.', 'stance', 'contradicts');
    end if;
    -- FDA Trikafta Table 6: listed means responsive to ETI on the FDA label.
    if jsonb_typeof(t6) = 'object' then
      checks := checks || jsonb_build_object('source', 'FDA Trikafta Table 6', 'date', 'rev. ' || (t6->>'revision'),
        'says', 'Listed as ' || (t6->>'name') || ' (' || replace(t6->>'sublist', '_', ' ') || ' data).',
        'stance', case v when 'responsive' then 'supports' else 'contradicts' end);
    else
      checks := checks || jsonb_build_object('source', 'FDA Trikafta Table 6', 'date', 'rev. 03/2026', 'says', 'Not listed.', 'stance', 'silent');
    end if;
    -- Burgel 2025: true class I means no ETI response expected; exceptions are not "non-responsive".
    if cls is not null then
      checks := checks || jsonb_build_object('source', 'Burgel 2025 (class I)', 'date', '2025',
        'says', e->'classI'->>'meaning' || '.',
        'stance', case
          when cls = 'T' and v = 'non_responsive' then 'supports'
          when cls = 'T' and v = 'responsive' then 'contradicts'
          when cls = 'X' and v = 'non_responsive' then 'supports'
          when cls = 'X' and v = 'responsive' then 'contradicts'
          when cls = 'R' and v = 'responsive' then 'supports'
          when cls = 'R' and v = 'non_responsive' then 'contradicts'
          when cls = 'E' and v = 'non_responsive' then 'contradicts'
          else 'silent' end);
    end if;
    -- Laboratory and EU Alyftrek table: shown for context; they concern vanzacaftor, not ETI.
    if lab is not null then
      checks := checks || jsonb_build_object('source', 'Bihler 2026 (in vitro, vanzacaftor)', 'date', '2026',
        'says', 'In vitro: ' || replace(lab->>'response', '_', ' ') || '.', 'stance', 'silent');
    end if;
    if t4 is not null then
      checks := checks || jsonb_build_object('source', 'EU Alyftrek Table 4', 'date', 'checked 2026-12-03',
        'says', 'Listed' || case when (t4->>'clinical')::boolean then ' (clinical data).' else '.' end, 'stance', 'silent');
    end if;
    select count(*) filter (where c->>'stance' = 'supports'), count(*) filter (where c->>'stance' = 'contradicts')
      into sup, con from jsonb_array_elements(checks) c;
    if con > 0 and sup > 0 then verdict := 'conflict'; reason := 'Official sources disagree; a reviewer must weigh them.';
    elsif con > 0 then verdict := 'contradicted'; reason := 'Contradicted by ' || (select string_agg(c->>'source', ', ') from jsonb_array_elements(checks) c where c->>'stance' = 'contradicts') || '.';
    elsif sup > 0 then verdict := 'supported'; reason := 'Supported by ' || (select string_agg(c->>'source', ', ') from jsonb_array_elements(checks) c where c->>'stance' = 'supports') || '.';
    else verdict := 'undecided'; reason := 'No official source the platform holds decides this value.'; end if;
  else
    verdict := 'undecided'; reason := 'Official sources do not decide this kind of finding; the evidence is shown for the reviewer.';
  end if;

  return jsonb_build_object('findingId', h.id, 'variantId', h.variant_id, 'field', h.proposed_field, 'proposed', v,
    'verdict', verdict, 'reason', reason, 'checks', checks, 'evidence', e, 'computedAt', now());
end $$;
revoke all on function public.nfq_helios_verify(bigint) from public, anon;
grant execute on function public.nfq_helios_verify(bigint) to authenticated;
