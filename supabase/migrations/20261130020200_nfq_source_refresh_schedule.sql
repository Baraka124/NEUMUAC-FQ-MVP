-- Monthly source refresh: 2nd of each month, 03:17 UTC. The publishable (anon) key is public;
-- authorisation is the single-use token issued in the same statement.
create extension if not exists pg_cron;
select cron.schedule('nfq-source-refresh-monthly', '17 3 2 * *', $job$
  select net.http_post(
    'https://oxlkisjwfarseyqgeyuw.supabase.co/functions/v1/nfq-source-refresh',
    body => '{}'::jsonb,
    headers => jsonb_build_object(
      'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im94bGtpc2p3ZmFyc2V5cWdleXV3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzA2NjU2MzgsImV4cCI6MjA4NjI0MTYzOH0.O3RSGW2eMF_M_kywWsjXK9DM0saxvtu9aQUu8-YPkdU',
      'Content-Type', 'application/json',
      'x-nfq-refresh-token', public.nfq_refresh_token_issue('source_refresh')::text),
    timeout_milliseconds => 300000);
$job$);
