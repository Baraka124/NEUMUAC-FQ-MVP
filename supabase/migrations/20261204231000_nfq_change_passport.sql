-- Change passport: one record per significant change in what the platform answers (a rule or
-- catalogue fix, a new label or financing text, a trial result). The platform drafts it; a
-- reviewer or administrator approves or dismisses it under their own account. Approval freezes a
-- shareable copy (no case counts, no study codes) as an issued document with a verification
-- code; after that the passport cannot change. A later passport refers back to the earlier one.

create table nfq_audit.change_passport (
  id              bigint generated always as identity primary key,
  created_at      timestamptz not null default now(),
  effective_on    date not null,
  significance    text not null check (significance in ('answer','safety','financing','evidence')),
  headline        text not null check (length(headline) between 10 and 200),
  summary         text not null check (length(summary) between 20 and 2000),
  before_text     text not null check (length(before_text) between 5 and 2000),
  after_text      text not null check (length(after_text) between 5 and 2000),
  concerns        jsonb not null check (jsonb_typeof(concerns) = 'array' and jsonb_array_length(concerns) between 1 and 20),
  impact          jsonb not null check (jsonb_typeof(impact) = 'array' and jsonb_array_length(impact) between 1 and 30),
  action_text     text not null check (length(action_text) between 10 and 2000),
  source_keys     text[] not null check (cardinality(source_keys) between 1 and 20),
  rule_from       text,
  rule_to         text,
  corrective_action_id bigint references nfq_audit.corrective_action(id),
  supersedes      bigint references nfq_audit.change_passport(id),
  status          text not null default 'draft' check (status in ('draft','approved','dismissed')),
  decided_by      uuid,
  decided_at      timestamptz,
  decision_note   text check (decision_note is null or length(decision_note) <= 1000),
  document_code   text references nfq_audit.issued_documents(code),
  check ((status = 'draft') = (decided_at is null)),
  check (status <> 'approved' or document_code is not null)
);
alter table nfq_audit.change_passport enable row level security;
revoke all on nfq_audit.change_passport from anon, authenticated;

-- Every source a passport cites must be in the source registry.
create function nfq_audit.change_passport_sources_known() returns trigger language plpgsql set search_path to '' as $$
begin
  if exists (select 1 from unnest(new.source_keys) k where not exists (select 1 from nfq_reference.source_registry s where s.key = k)) then
    raise exception 'Every source of a change passport must be in the source registry';
  end if;
  return new;
end $$;
create trigger change_passport_sources_known before insert or update on nfq_audit.change_passport
  for each row execute function nfq_audit.change_passport_sources_known();

-- Decided passports are final; no passport is ever deleted.
create function nfq_audit.change_passport_final() returns trigger language plpgsql set search_path to '' as $$
begin
  if tg_op = 'DELETE' then raise exception 'Change passports are never deleted'; end if;
  if old.status <> 'draft' then raise exception 'A decided change passport cannot be changed'; end if;
  return new;
end $$;
create trigger change_passport_final before update or delete on nfq_audit.change_passport
  for each row execute function nfq_audit.change_passport_final();

-- The copy shared with clinicians: what changed, for whom, per medicine, what to do, and the
-- sources with the date of their information. Nothing about saved cases or study codes.
create function nfq_audit.change_passport_shared(p nfq_audit.change_passport) returns jsonb
language sql stable set search_path to '' as $$
  select jsonb_build_object(
    'schema', 'nfq-change-passport-1',
    'passportId', p.id, 'effectiveOn', p.effective_on, 'significance', p.significance,
    'headline', p.headline, 'summary', p.summary, 'before', p.before_text, 'after', p.after_text,
    'concerns', p.concerns, 'impact', p.impact, 'action', p.action_text,
    'ruleFrom', p.rule_from, 'ruleTo', p.rule_to,
    'supersedes', (select jsonb_build_object('passportId', e.id, 'code', e.document_code, 'headline', e.headline)
                     from nfq_audit.change_passport e where e.id = p.supersedes),
    'sources', (select jsonb_agg(jsonb_build_object('key', s.key, 'title', s.title, 'issuer', s.issuer, 'url', s.url,
                  'revision', s.revision, 'issuedOn', s.issued_on, 'issuedYear', s.issued_year, 'issuedText', s.issued_text,
                  'checkedOn', s.checked_on) order by k.ord)
                  from unnest(p.source_keys) with ordinality k(key, ord) join nfq_reference.source_registry s on s.key = k.key))
$$;

create function public.nfq_change_passports() returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare role text := public.nfq_member_role(auth.uid());
begin
  if auth.uid() is null or role is null or role not in ('reviewer','administrator') then
    raise exception 'Change passports are for reviewers and administrators' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'open', (select count(*) from nfq_audit.change_passport where status = 'draft'),
    'passports', coalesce((select jsonb_agg(nfq_audit.change_passport_shared(p) || jsonb_build_object(
        'status', p.status, 'createdAt', p.created_at, 'decidedAt', p.decided_at, 'decisionNote', p.decision_note,
        'decidedBy', case when p.decided_by is null then null else public.nfq_member_display(p.decided_by) end,
        'documentCode', p.document_code, 'correctiveActionId', p.corrective_action_id,
        'affected', case when p.corrective_action_id is null then null else nfq_audit.corrective_action_affected(p.corrective_action_id) end)
      order by (p.status = 'draft') desc, p.effective_on desc, p.id desc) from nfq_audit.change_passport p), '[]'::jsonb));
end $$;
revoke all on function public.nfq_change_passports() from public, anon;
grant execute on function public.nfq_change_passports() to authenticated;

create function public.nfq_change_passport_decide(p_id bigint, p_decision text, p_note text default null) returns jsonb
language plpgsql security definer set search_path to '' as $$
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
end $$;
revoke all on function public.nfq_change_passport_decide(bigint, text, text) from public, anon;
grant execute on function public.nfq_change_passport_decide(bigint, text, text) to authenticated;

-- Drafts for the two changes of 4 December 2026 that changed EU answers. Counts measured with
-- nfq_genotype_answer against G542X as the class I partner.
insert into nfq_audit.change_passport (effective_on, significance, headline, summary, before_text, after_text, concerns, impact,
  action_text, source_keys, rule_from, rule_to, corrective_action_id) values
('2026-12-04', 'answer',
 '28 variants are no longer treated as class I: 12 now within the EU label for ETI and Alyftrek with a class I partner',
 '28 catalogue records said "class I" although the variant makes a CFTR protein: 3 missense changes at Trp1282, 8 in-frame changes and 17 splice changes that the Burgel 2025 class I list does not include. The class was cleared and the prediction rule now treats in-frame changes as not class I.',
 'With a class I partner (for example G542X), the EU answer for elexacaftor/tezacaftor/ivacaftor and for Alyftrek was "Not eligible", because both alleles were taken as class I.',
 'With a class I partner, 12 of the 28 are now "Eligible" under the EU authorisation for both medicines (a CFTR protein is made, so the genotype is not two class I alleles). The other 16, all splice changes, are now "Undetermined": no longer assumed class I, but not yet shown to make a protein.',
 '[{"label":"Now eligible with a class I partner (12)","variants":"1140-1151dup, 1234insACAAAA, 1949del84, 420del9, 591del18, 711+3A->G, H147del, L127dup, L617del, W1282C, W1282G, W1282R"},
   {"label":"Now undetermined with a class I partner (16 splice changes)","variants":"1716+18672A->G, 1717-8G->A, 1811+1634A->G, 1811+1643G->T, 1898+3A->G, 1898+5G->T, 2789+2insA, 296+3insT, 297-3C->T, 3600G->A, 3849+40A->G, 3849+4A->G, 3849+5G->A, 3850-3T->G, 405+3A->C, 621+3A->G"},
   {"label":"Unchanged","variants":"With a partner that is not class I, the answer for these variants did not change. The US (FDA) answers did not change."}]'::jsonb,
 '[{"regimenId":"eti","role":"eu","before":"Not eligible","after":"Eligible (12) · Undetermined (16)"},
   {"regimenId":"alyftrek","role":"eu","before":"Not eligible","after":"Eligible (12) · Undetermined (16)"},
   {"regimenId":"eti","role":"sns","before":"Not financed for this genotype","after":"Follows the EU answer: financed for the 12 within the SNS ages"},
   {"regimenId":"alyftrek","role":"sns","before":"Not financed for this genotype","after":"Follows the EU answer: financed for the 12 within the SNS ages"},
   {"regimenId":"eti","role":"us","before":"Unchanged","after":"Unchanged"}]'::jsonb,
 'Review decisions made before 4 December 2026 for people carrying one of these variants with a class I allele. For the 12, ETI and Alyftrek are within the EU authorisation. For the 16 splice changes, establish whether a protein is made (functional or organoid data, the ECFS route for rare genotypes) before deciding.',
 array['burgel_2025','ema_kaftrio','ema_alyftrek','fda_trikafta'], 'null-prediction-v2', 'null-prediction-v3', 10),
('2026-12-04', 'answer',
 '22 variants named in the EU Alyftrek product information are now within the EU label for ETI and Alyftrek',
 'Table 4 of the EU Alyftrek product information (section 5.1) names variants as responsive. The genotype rule did not use it to tell whether an allele is class I, so 22 of them got no EU answer. Rule genotype-answer-v5 treats an allele named in Table 4 as not class I, because a response requires a protein.',
 'For these 22 variants the EU answer was "Undetermined" for 21 (711+3A->G and 20 complex alleles) and "Not eligible" for E831X, which was recorded as class I.',
 'With any partner, including a class I allele such as G542X, all 22 are now "Eligible" under the EU authorisation for elexacaftor/tezacaftor/ivacaftor and for Alyftrek, with the basis "named in the Alyftrek EU product information (section 5.1, Table 4) as responsive".',
 '[{"label":"Variants named in EU Alyftrek Table 4 (22)","variants":"711+3A->G, E831X, D443Y;G576A;R668C, F508C;S1251N, G149R;G576A;R668C, H939R;H949L, I148T;H609R, L102R;F1016S, L15P;L1253F, L967F;L1096R, R117C;G576A;R668C, R117L;L997F, R74Q;R297Q, R74Q;V201M;D1270N, R74W;R1070W;D1270N, R74W;V201M, R74W;V201M;L997F, R75Q;L1065P, R75Q;N1088D, S912L;G1244V, S977F;R1438W, T351S;R851L"},
   {"label":"Unchanged","variants":"The US (FDA) answers did not change: the FDA lists are separate."}]'::jsonb,
 '[{"regimenId":"eti","role":"eu","before":"Undetermined (21) · Not eligible (E831X)","after":"Eligible (22)"},
   {"regimenId":"alyftrek","role":"eu","before":"Undetermined (21) · Not eligible (E831X)","after":"Eligible (22)"},
   {"regimenId":"eti","role":"sns","before":"Not financed for this genotype","after":"Follows the EU answer: financed within the SNS ages"},
   {"regimenId":"alyftrek","role":"sns","before":"Not financed for this genotype","after":"Follows the EU answer: financed within the SNS ages"}]'::jsonb,
 'Review decisions made before 4 December 2026 for people carrying one of these 22 variants. ETI and Alyftrek are within the EU authorisation for them; check the authorised age and the SNS financing window for each person.',
 array['ema_alyftrek','ema_kaftrio','sns_eti','sns_alyftrek'], 'genotype-answer-v4', 'genotype-answer-v5', 14);

do $$ begin
  if (select count(*) from nfq_audit.change_passport where status = 'draft') <> 2 then raise exception 'Expected two drafts'; end if;
  if exists (select 1 from nfq_audit.change_passport p where jsonb_array_length(nfq_audit.change_passport_shared(p)->'sources') <> cardinality(p.source_keys)) then
    raise exception 'A passport source did not resolve'; end if;
end $$;
