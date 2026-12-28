-- Every ten minutes, ask the site to check the results feed. Nothing is sent
-- when no tournament is following it. Run this once the site has the feed code.

create extension if not exists pg_cron;
create extension if not exists pg_net;

create or replace function public.call_results_feed()
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if not exists (select 1 from public.tournaments where feed_on and feed_key is not null) then return; end if;
  perform net.http_post(
    url := (select value from public.app_config where key = 'site_url') || '/api/cron/results',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select value from public.app_config where key = 'cron_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
end;
$$;
revoke execute on function public.call_results_feed() from public, anon, authenticated;

select cron.schedule('results-feed', '*/10 * * * *', 'select public.call_results_feed()');
