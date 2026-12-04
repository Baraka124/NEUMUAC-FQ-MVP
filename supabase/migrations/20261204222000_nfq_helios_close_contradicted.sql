-- Close, in one step, the pending Helios findings that the overnight check against official sources
-- contradicts (for the naming findings: legacy cDNA = HGVS c. + 132, codon arithmetic, ClinVar).
-- Each one goes through public.nfq_helios_decide under the reviewer who clicks, so every closure is
-- that reviewer's decision, with its own trail entry and the reason that disproved it. Nothing in the
-- catalogue changes: a rejected finding proposes nothing. Findings claimed by someone else are skipped.
create or replace function public.nfq_helios_close_contradicted()
returns jsonb language plpgsql security definer set search_path to '' as $$
declare uid uuid := auth.uid(); r record; closed int := 0; skipped int := 0;
begin
  if uid is null or coalesce(public.nfq_member_role(uid), '') not in ('reviewer','administrator') then
    raise exception 'Reviewer access required' using errcode = '42501';
  end if;
  for r in select h.id, h.updated_at, v.reason
             from public.helios_pending_review h join nfq_audit.helios_verification v on v.item_id = h.id
            where h.status = 'pending' and v.verdict = 'contradicted'
              and (h.claimed_by_id is null or h.claimed_by_id = uid or h.claim_expires_at <= now())
            order by h.id loop
    begin
      perform public.nfq_helios_decide(r.id, 'rejected',
        left('Closed after the overnight check against official sources: ' || coalesce(nullif(btrim(r.reason), ''), 'see the verification record') || '.', 900),
        r.updated_at);
      closed := closed + 1;
    exception when others then skipped := skipped + 1;
    end;
  end loop;
  return jsonb_build_object('closed', closed, 'skipped', skipped);
end $$;
revoke all on function public.nfq_helios_close_contradicted() from public, anon;
grant execute on function public.nfq_helios_close_contradicted() to authenticated;
