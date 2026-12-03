-- Security advisor: pin the search_path of the one function left without it (applied 2026-12-03).
alter function nfq_audit.expand_ids(text) set search_path to '';
