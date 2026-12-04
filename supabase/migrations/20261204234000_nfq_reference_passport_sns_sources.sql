-- A passport drafted by the before-and-after check also cites the SNS financing source of each
-- medicine whose EU answer changed, since its Spain · SNS row follows that answer.
do $$
declare def text := pg_get_functiondef('nfq_audit.reference_draft_passport(bigint)'::regprocedure);
        anchor text := '  if impact is null or jsonb_array_length(impact) = 0 then return null; end if;';
begin
  if position(anchor in def) = 0 then raise exception 'reference_draft_passport has changed; patch not applied'; end if;
  def := replace(def, anchor, anchor || E'\n  keys := coalesce(keys, ''{}''::text[]) || coalesce((select array_agg(s.key order by s.key) from nfq_reference.source_registry s\n    where s.role = ''sns'' and s.regimen_id in (select e->>''regimenId'' from jsonb_array_elements(impact) e where e->>''role'' = ''sns'')), ''{}''::text[]);');
  execute def;
  if position('s.role = ''sns''' in pg_get_functiondef('nfq_audit.reference_draft_passport(bigint)'::regprocedure)) = 0 then
    raise exception 'SNS sources were not added';
  end if;
end $$;
