-- Curation can now correct the two therapy recommendation texts (eti_recommendation,
-- alyftrek_recommendation) through the same submit -> independent review path as names.
-- The field lists are widened; nothing else in these constraints changes.
alter table public.nfq_variant_curation_proposals drop constraint nfq_variant_curation_proposals_field_name_check;
alter table public.nfq_variant_curation_proposals add constraint nfq_variant_curation_proposals_field_name_check
  check (field_name in ('legacy_name','protein_name','cdna_name','alt_names','eti_recommendation','alyftrek_recommendation'));
alter table public.nfq_variant_curation_events drop constraint nfq_variant_curation_events_field_name_check;
alter table public.nfq_variant_curation_events add constraint nfq_variant_curation_events_field_name_check
  check (field_name in ('legacy_name','protein_name','cdna_name','alt_names','eti_recommendation','alyftrek_recommendation'));
alter table nfq_audit.curation_drafts drop constraint curation_drafts_field_name_check;
alter table nfq_audit.curation_drafts add constraint curation_drafts_field_name_check
  check (field_name in ('legacy_name','protein_name','cdna_name','alt_names','eti_recommendation','alyftrek_recommendation'));
alter table nfq_audit.curation_drafts drop constraint curation_drafts_category_check;
alter table nfq_audit.curation_drafts add constraint curation_drafts_category_check
  check (category in ('cdna_partial','cdna_notation','protein_notation','alias_additions','therapy_text'));
