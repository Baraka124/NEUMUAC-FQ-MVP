-- The two draft passports use the words the genotype answer shows ("Within the label",
-- "Outside the label", "Cannot be decided"), so a clinician reads the same terms in both.
create function pg_temp.page_words(t text) returns text language sql immutable as $$
  select replace(replace(replace(replace(replace(replace(t,
    'Not eligible', 'Outside the label'),
    'Eligible', 'Within the label'),
    'Undetermined', 'Cannot be decided'),
    'Now undetermined', 'Now cannot be decided'),
    'are now "Within the label" under', 'are now "Within the label" of'),
    'is now "Within the label" under', 'is now "Within the label" of')
$$;

update nfq_audit.change_passport set
  before_text = pg_temp.page_words(before_text),
  after_text  = pg_temp.page_words(after_text),
  concerns    = pg_temp.page_words(concerns::text)::jsonb,
  impact      = pg_temp.page_words(impact::text)::jsonb
where status = 'draft' and corrective_action_id in (10, 14);

do $$ begin
  if exists (select 1 from nfq_audit.change_passport where status = 'draft'
             and (before_text || after_text || concerns::text || impact::text) ~ '(Eligible|Not eligible|Undetermined|undetermined)') then
    raise exception 'Draft passports still use words the page does not show';
  end if;
end $$;
