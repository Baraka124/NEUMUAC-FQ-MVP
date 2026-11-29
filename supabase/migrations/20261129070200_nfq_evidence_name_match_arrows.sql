-- Older literature writes deletion-insertions with long arrows ("2055del9-->A");
-- treat any run of '-' before '>' as the same arrow in both text and name, then re-verify.
create or replace function public.nfq_text_names_variant(p_text text, p_name text)
returns boolean language sql immutable set search_path = '' as $$
  with n as (select regexp_replace(lower(p_text), '-+>', '>', 'g') t, regexp_replace(lower(btrim(p_name)), '-+>', '>', 'g') m)
  select p_text is not null and p_name is not null and length(n.m) > 0 and position(n.m in n.t) > 0 and
    n.t ~ ('(^|[^a-z0-9])' || regexp_replace(n.m, '([.^$*+?()\[\]{}|\\-])', '\\\1', 'g') || '($|[^a-z0-9])')
  from n
$$;
update public.evidence_links set verification_status = 'unverified' where resolved_pmid is not null;
select public.nfq_evidence_verify_collect();
