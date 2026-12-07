-- Observed response evidence beyond the label: Burgel PR et al., Lancet Respir Med 2024;12(11):888-900,
-- Table 4 (ETI response observed in people without F508del, French compassionate programme).
-- Every record is seeded as 'awaiting_review'. Users see a record only after a clinician administrator
-- approves it; every decision is logged and shown in administrator activity.
-- Transcribed from the author version (HAL hal-04672254). Category totals reconcile with the paper:
-- responsive 17, probably responsive 47, probably non-responsive 96, non-responsive 27 (the results
-- text says 37 but lists 27 names, and 96 + 27 = the abstract's 123), inconclusive 65 (64 present only
-- in trans of responsive variants, plus 1898+3A>C set inconclusive for discordant results).

insert into nfq_reference.source_registry(key, title, issuer, kind, url, issued_year, issued_text, checked_on, recheck_days)
values ('burgel_2024', 'Burgel PR et al., ETI in people with CF without F508del (French compassionate programme), Table 4',
        'Lancet Respir Med 2024;12(11):888-900', 'publication', 'https://doi.org/10.1016/S2213-2600(24)00208-X',
        2024, 'published 2024', date '2026-12-07', 365)
on conflict (key) do nothing;

create table nfq_reference.response_evidence (
  id bigint generated always as identity primary key,
  source_key text not null references nfq_reference.source_registry(key),
  locator text not null,
  regimen_id text not null,
  printed_name text not null,
  prediction_group text not null check (prediction_group in ('fda_approved','predicted_responsive','predicted_non_responsive','unknown')),
  category text not null check (category in ('responsive','probably_responsive','probably_non_responsive','non_responsive','inconclusive')),
  n_patients integer check (n_patients between 1 and 2),
  is_complex boolean not null,
  variant_id bigint references public.variants(id),
  match_method text not null default 'unmatched' check (match_method in ('catalogue','confirmed','suggested','unmatched')),
  suggested_variant_id bigint references public.variants(id),
  review_status text not null default 'awaiting_review' check (review_status in ('awaiting_review','approved','rejected','needs_change')),
  reviewed_by uuid,
  reviewed_at timestamptz,
  review_note text,
  created_at timestamptz not null default now(),
  unique (source_key, regimen_id, printed_name),
  -- n is printed only for the 1-2 patient categories
  check ((category in ('probably_responsive','probably_non_responsive')) = (n_patients is not null)),
  check (review_status <> 'approved' or (variant_id is not null and reviewed_by is not null))
);
create index on nfq_reference.response_evidence (variant_id) where review_status = 'approved';
alter table nfq_reference.response_evidence enable row level security;
revoke all on nfq_reference.response_evidence from public, anon, authenticated;

create table nfq_audit.response_evidence_review (
  id bigint generated always as identity primary key,
  evidence_ids bigint[] not null,
  decision text not null,
  note text,
  variant_id bigint,
  reviewer uuid not null,
  decided_at timestamptz not null default now()
);
alter table nfq_audit.response_evidence_review enable row level security;
revoke all on nfq_audit.response_evidence_review from public, anon, authenticated;

-- Seeded exactly as printed in Table 4, one line per cell: (prediction group, observed category, names).
-- '(n=k)' is printed as '(k)'; '*' marks a complex allele.
insert into nfq_reference.response_evidence (source_key, locator, regimen_id, printed_name, prediction_group, category, n_patients, is_complex)
select 'burgel_2024', 'Table 4', 'eti', regexp_replace(tok, '\(\d\)$', ''), c.grp, c.cat,
       substring(tok from '\((\d)\)$')::integer, position('*' in tok) > 0
  from (values
  ('fda_approved', 'responsive', 'D1152H, G1249R, G551D, G85E, L206W, R347P, S549N, S945L, S977F'),
  ('fda_approved', 'probably_responsive', 'A455E(2), D110H(1), E92K(1), F311L(1), G178R(1), G576A;R668C*(1), H1054D(1), I601F(1), P205S(1), R1066H(1), R117H(2), R347H(1), R74W;V201M;D1270N*(1), R933G(1), S13F(1), S364P(2), S549R(1), V1153E(2), V232D(2)'),
  ('fda_approved', 'probably_non_responsive', 'I175V(1), M152V(1)'),
  ('fda_approved', 'inconclusive', 'A46D, E60K, G628R, G1061R, H1085R, P5L, L165S, L997F, M1101K, S1251N, S492F, R117C'),
  ('predicted_responsive', 'responsive', 'N1303K, R334W, R1066C, 2789+5G>A, 3272-26A>G, 3849+10kbC>T, c.3874-4522A>G, c.870-1113_870-1110del'),
  ('predicted_responsive', 'probably_responsive', 'A559V(1), A1067D(1), D513G(1), D985Y(1), E1044G(1), E1104V(2), F1078S(1), G149R(1), I618N(2), L1065R(1), Q552P(1), R31C(1), R851L(1), T1057R(1), E831X(1), 4374+1G>A(1)'),
  ('predicted_responsive', 'probably_non_responsive', 'G85V(1)'),
  ('predicted_responsive', 'inconclusive', 'D1445N, E292K, F575V, R600S, S1235R, TG12T5*, T1086I, V1020E, Q1476X, 4382delA, c.2989-313A>T'),
  ('predicted_non_responsive', 'probably_responsive', 'A561E(1)'),
  ('predicted_non_responsive', 'probably_non_responsive', 'A559T(1), H199R(2), I601T(1), L558S(2), C1410X(1), K52X(1), K710X(1), Q493X(2), Q525X(1), R1158X(1), R709X(2), R75X(1), R792X(2), R851X(1), S1196X(1), S434X(2), S776X(2), W1063X(1), W1089X(1), W1204X(1), Y275X(2), 1134delG(1), 1213delT(1), 1259insA(1), 1380insT(1), 1448dupC(1), 1609delCA(1), 1874insT(1), 2026_2027delGA(1), 2143delT(1), 2184delA(1), 2184insA(1), 2347delG(2), 241delAT(1), 2567delT(1), 2582delG(1), 2634delT(1), 2711delT(1), 2869insG(1), 2896insAG(1), 3007delG(1), 306delTAGA(1), 3129delAATT(1), 3143delC(1), 3154delG(1), 3213_3214insT(1), 3270delA(1), 3312delA(1), 3586_3587delCA(1), 359insT(1), 3730_3731AA>G(1), 3730delAinsTCT(1), 3791delC(1), 3905insT(2), 4016insT(2), 4040delA(1), 4271delC(1), 440delG(1), 489delC(1), 503delG(1), 733delG(1), 905delG(1), 907delCins11pb(1), 991del5(1), 1525-1G>A(2), 1811+1G>C(1), 185+1G>T(2), 3040+1G>A(1), 3600+1G>T(1), 406-2A>G(1), 621+2T>G(1), M1T(2), CFTRdele2(1), CFTRdele14b-15(1), CFTRdele14b-17b(2), CFTRdele16-17b(1), CFTRdele17a-17b(1), CFTRdele17b(1), CFTRdele19(1), IVS1-5811_IVS2+2186del8108ins182(1), CFTRdele2-4(1), CFTRdele3-10,14b-16;V754M*(2), CFTRdele4(1), CFTRdele7-9;M498I*(2)'),
  ('predicted_non_responsive', 'non_responsive', 'I507del, L227R, E1104X, E585X, G542X, Q220X, R1162X, R553X, S466X, W1098X, W1282X, W846X, Y122X, 1078delT, 1677delTA, 2183AA>G, 3659delC, 394delTT, 1717-1G>A, 2622+1G>A, 3120+1G>A, 621+1G>T, 711+1G>T, CFTRdele17a-18, CFTRdele2-3'),
  ('predicted_non_responsive', 'inconclusive', '3199del6, I506T, E60X, K951X, Q270X, Q290X, S489X, S1206X, W79X, W401X, Y1092X, 1221delCT, 181_182dup, 2640delT, 2875_2877delGTGinsA, 2828delG, 2937_2942delinsTCAGA, 2942insT, 3396delC, 354_355delGCinsA, 3629delT, 3667ins4, 3737delA, 3747delC, 4172delGC, 4326delTC, 852del22, 1248+1G>A, 2790-1G>C, 3121-1G>A, 712-1G>T, 875+1G>A;S1235R*, M1V, CFTRdele4-7,12-18, CFTRdele22-24, CFTRdup4-10'),
  ('unknown', 'probably_responsive', '232del18(1), D192del(1), L101S(1), V938L;A969A*(1), 1341G>A(2), 1898+3A>G(1), 3041-15T>G(2), 3272-11A>G(1), 4096-3C>G(1), 622-3T>G(1), G970V(1)'),
  ('unknown', 'probably_non_responsive', '3600G>A(1), G970R(1), 1717-8G>A(1), 3850-1G>A(2), K464N(1), 4005+1G>A(2), 4374+1G>T(1), 4375-2A>C(1), R560K(2)'),
  ('unknown', 'non_responsive', '1811+1.6kbA>G, c.3469-1304C>G'),
  ('unknown', 'inconclusive', 'K598E, 1898+3A>C, 1898+5G>A, 3120G>A, 4006-1G>A, 711+5G>A')
  ) c(grp, cat, names)
  cross join lateral regexp_split_to_table(c.names, ', ') tok
on conflict do nothing;

-- Match printed names to the catalogue with the platform's own resolver. Only a single, exact catalogue
-- match is taken; a near-identical name (similarity >= 0.9, e.g. CFTRdele2-3 vs CFTRdele2,3) is kept as a
-- suggestion the reviewer must confirm; everything else stays unmatched and can never be approved.
do $match$
declare terms text[]; e jsonb; i integer := 0;
begin
  loop
    select array_agg(t order by t) into terms from (
      select replace(printed_name, '*', '') t from nfq_reference.response_evidence
       where source_key = 'burgel_2024' order by printed_name offset i limit 100) s;
    exit when terms is null;
    for e in select * from jsonb_array_elements(public.nfq_variant_resolve(terms)) loop
      update nfq_reference.response_evidence r set
        variant_id = case when e->>'status' = 'catalogue' and jsonb_array_length(e->'matches') = 1
                          then (e->'matches'->0->>'variantId')::bigint end,
        match_method = case when e->>'status' = 'catalogue' and jsonb_array_length(e->'matches') = 1 then 'catalogue'
                            when coalesce((e->'suggestions'->0->>'similarity')::numeric, 0) >= 0.9 then 'suggested'
                            else 'unmatched' end,
        suggested_variant_id = case when not (e->>'status' = 'catalogue' and jsonb_array_length(e->'matches') = 1)
                                     and coalesce((e->'suggestions'->0->>'similarity')::numeric, 0) >= 0.9
                                    then (e->'suggestions'->0->>'variantId')::bigint end
       where r.source_key = 'burgel_2024' and replace(r.printed_name, '*', '') = e->>'term';
    end loop;
    i := i + 100;
  end loop;
end $match$;

-- Approved records for one allele, with their citation. Never returns a record awaiting review.
create or replace function nfq_audit.observed_response(p_variant bigint)
returns jsonb language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'regimen', r.regimen_id, 'category', r.category, 'n', r.n_patients, 'group', r.prediction_group,
           'printedName', r.printed_name, 'complex', r.is_complex, 'locator', r.locator,
           'citation', s.issuer, 'title', s.title, 'url', s.url, 'approvedAt', r.reviewed_at)
         order by r.source_key, r.regimen_id), '[]'::jsonb)
    from nfq_reference.response_evidence r
    join nfq_reference.source_registry s on s.key = r.source_key
   where r.variant_id = p_variant and r.review_status = 'approved'
$$;
revoke all on function nfq_audit.observed_response(bigint) from public, anon, authenticated;

create or replace function public.nfq_allele_evidence(p_variant bigint)
returns jsonb language sql stable security definer set search_path to '' as $$
  select nfq_audit.allele_evidence(p_variant) || jsonb_build_object('observedResponse', nfq_audit.observed_response(p_variant))
$$;

-- Administrator review queue: every record, its catalogue match and its review state.
create or replace function public.nfq_response_evidence_queue()
returns jsonb language plpgsql stable security definer set search_path to '' as $$
begin
  if not public.nfq_is_admin() then raise exception 'Administrator access is required' using errcode = '42501'; end if;
  return jsonb_build_object(
    'sources', (select coalesce(jsonb_agg(jsonb_build_object('key', s.key, 'title', s.title, 'citation', s.issuer, 'url', s.url)), '[]'::jsonb)
                  from nfq_reference.source_registry s where exists (select 1 from nfq_reference.response_evidence r where r.source_key = s.key)),
    'items', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', r.id, 'source', r.source_key, 'locator', r.locator, 'regimen', r.regimen_id, 'printedName', r.printed_name,
        'group', r.prediction_group, 'category', r.category, 'n', r.n_patients, 'complex', r.is_complex,
        'match', r.match_method,
        'variant', case when v.id is null then null else jsonb_build_object('id', v.id, 'legacyName', v.legacy_name, 'cdnaName', v.cdna_name) end,
        'suggested', case when sv.id is null then null else jsonb_build_object('id', sv.id, 'legacyName', sv.legacy_name, 'cdnaName', sv.cdna_name) end,
        'status', r.review_status, 'note', r.review_note, 'reviewedAt', r.reviewed_at,
        'reviewedBy', case when r.reviewed_by is null then null else public.nfq_member_display(r.reviewed_by) end)
      order by r.id), '[]'::jsonb)
      from nfq_reference.response_evidence r
      left join public.variants v on v.id = r.variant_id
      left join public.variants sv on sv.id = r.suggested_variant_id));
end $$;
revoke all on function public.nfq_response_evidence_queue() from public, anon;
grant execute on function public.nfq_response_evidence_queue() to authenticated;

-- One decision over one or more records, recorded under the signed-in administrator.
-- p_variant confirms (or corrects) the catalogue match of a single record.
create or replace function public.nfq_response_evidence_decide(p_ids bigint[], p_decision text, p_note text default null, p_variant bigint default null)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare v_uid uuid := auth.uid(); v_note text := nullif(btrim(coalesce(p_note, '')), ''); v_n integer;
begin
  if not public.nfq_is_admin() then raise exception 'Administrator access is required' using errcode = '42501'; end if;
  if p_decision not in ('approved','rejected','needs_change','awaiting_review') then raise exception 'Unknown decision'; end if;
  if p_ids is null or cardinality(p_ids) = 0 or cardinality(p_ids) > 300 then raise exception 'Choose between 1 and 300 records'; end if;
  if p_decision <> 'approved' and (v_note is null or length(v_note) < 3) then raise exception 'A note is required for this decision'; end if;
  if v_note is not null and length(v_note) > 1000 then raise exception 'The note is too long'; end if;
  if p_variant is not null then
    if cardinality(p_ids) <> 1 then raise exception 'A catalogue match can be confirmed for one record at a time'; end if;
    if not exists (select 1 from public.variants where id = p_variant) then raise exception 'Unknown variant'; end if;
  end if;
  if (select count(*) from nfq_reference.response_evidence where id = any(p_ids)) <> cardinality(p_ids) then raise exception 'Unknown record'; end if;
  if p_decision = 'approved' and exists (select 1 from nfq_reference.response_evidence
       where id = any(p_ids) and coalesce(p_variant, variant_id) is null) then
    raise exception 'A record without a confirmed catalogue match cannot be approved';
  end if;
  update nfq_reference.response_evidence set
    variant_id = coalesce(p_variant, variant_id),
    match_method = case when p_variant is not null then 'confirmed' else match_method end,
    review_status = p_decision,
    review_note = v_note,
    reviewed_by = case when p_decision = 'awaiting_review' then null else v_uid end,
    reviewed_at = case when p_decision = 'awaiting_review' then null else now() end
   where id = any(p_ids);
  get diagnostics v_n = row_count;
  insert into nfq_audit.response_evidence_review (evidence_ids, decision, note, variant_id, reviewer)
  values (p_ids, p_decision, v_note, p_variant, v_uid);
  return jsonb_build_object('updated', v_n, 'decision', p_decision);
end $$;
revoke all on function public.nfq_response_evidence_decide(bigint[], text, text, bigint) from public, anon;
grant execute on function public.nfq_response_evidence_decide(bigint[], text, text, bigint) to authenticated;

-- Administrator activity: every review decision.
do $patch$
declare d text := pg_get_functiondef('public.nfq_admin_activity(integer)'::regprocedure); n text;
begin
  if d like '%response_evidence_review%' then return; end if;
  n := replace(d, '    ) q(e) where e->>''at'' is not null)', '      union all
      select jsonb_build_object(''at'', rr.decided_at, ''kind'', ''response'',
             ''title'', ''Response evidence: '' || cardinality(rr.evidence_ids) || '' record(s) '' || replace(rr.decision, ''_'', '' ''),
             ''detail'', coalesce(rr.note, ''''), ''by'', public.nfq_member_display(rr.reviewer))
        from nfq_audit.response_evidence_review rr where rr.decided_at >= since
    ) q(e) where e->>''at'' is not null)');
  if n = d then raise exception 'nfq_admin_activity patch did not apply'; end if;
  execute n;
end $patch$;
