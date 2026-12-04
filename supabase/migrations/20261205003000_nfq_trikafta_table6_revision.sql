-- Every entry of Trikafta Table 6 was checked against the label of 22 Jun 2026 (migration
-- 20261205000000): the answers cite that revision for all of them, not only for the eight entries
-- added then.
update nfq_reference.fda_trikafta_table6 set label_revision = '06/2026' where label_revision <> '06/2026';
do $$ begin
  if exists (select 1 from nfq_reference.fda_trikafta_table6 where label_revision <> '06/2026') then raise exception 'Table 6 revision not updated'; end if;
end $$;
