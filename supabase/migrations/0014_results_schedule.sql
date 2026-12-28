-- Ask the site to check the results feed: every two minutes while a match is
-- on or about to start, every ten otherwise. Nothing is sent when no
-- tournament is following the feed, or once it's well over. Run this once the
-- site has the feed code.

create extension if not exists pg_cron;
create extension if not exists pg_net;

create or replace function public.results_check_due(p_now timestamptz)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select exists (
    select 1 from public.tournaments t
    where t.feed_on and t.feed_key is not null
      and p_now < (t.end_date + 3)::timestamptz
      and (
        extract(minute from p_now)::int % 10 = 0
        or exists (
          select 1
          from public.matches m
          join public.rounds r on r.id = m.round_id
          where r.tournament_id = t.id and m.winner is null
            and (
              m.live_score is not null
              or m.scheduled_start between p_now - interval '12 hours' and p_now + interval '15 minutes'
            )
        )
      )
  );
$$;

create or replace function public.call_results_feed()
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if not public.results_check_due(now()) then return; end if;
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
revoke execute on function public.results_check_due(timestamptz) from public, anon, authenticated;
revoke execute on function public.call_results_feed() from public, anon, authenticated;

select cron.schedule('results-feed', '*/2 * * * *', 'select public.call_results_feed()');
