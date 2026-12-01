-- variants.updated_at: a search is not an edit. The generated column clinical_alert is not yet computed in a
-- BEFORE trigger (NEW holds null), so it is excluded from the comparison along with the search counters.
create or replace function public.nfq_variants_touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
declare ignore text[] := array['search_hit_count','last_searched_at','clinical_relevance_score','updated_at','clinical_alert'];
begin
  if (to_jsonb(NEW) - ignore) is not distinct from (to_jsonb(OLD) - ignore) then
    NEW.updated_at := OLD.updated_at;
  else
    NEW.updated_at := now();
  end if;
  return NEW;
end $$;
