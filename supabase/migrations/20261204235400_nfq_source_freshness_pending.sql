-- The date line under each decision also says when the watch has found a newer revision that a
-- reviewer has not yet compared with the rule data, so the reviewed revision is never mistaken
-- for the current one.
create or replace function public.nfq_source_freshness()
returns jsonb language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'key', r.key, 'title', r.title, 'issuer', r.issuer, 'kind', r.kind, 'url', r.url, 'revision', r.revision,
    'issuedOn', r.issued_on, 'issuedYear', r.issued_year, 'issuedText', r.issued_text, 'checkedOn', r.checked_on, 'recheckDays', r.recheck_days,
    'overdue', r.checked_on + r.recheck_days < current_date, 'regimenId', r.regimen_id, 'role', r.role,
    'pending', (select jsonb_build_object('value', a.now_value, 'issuedOn', a.issued_on, 'foundOn', a.found_at::date)
                  from nfq_audit.source_alert a where a.source_key = r.key and a.status = 'open' and a.kind = 'revised'
                 order by a.found_at desc limit 1))
    order by r.kind, r.key), '[]'::jsonb)
  from nfq_reference.source_registry r
$$;
