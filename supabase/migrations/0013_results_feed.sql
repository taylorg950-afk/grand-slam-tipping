-- Live results feed: which tournaments follow it, what the last run did, and
-- the live score shown while a match is on court.

alter table public.tournaments
  add column if not exists feed_key        text,                       -- the feed's id for this tournament
  add column if not exists feed_name       text,
  add column if not exists feed_on         boolean     not null default false,
  add column if not exists feed_auto_email boolean     not null default false,
  add column if not exists feed_synced_at  timestamptz,
  add column if not exists feed_report     jsonb;

alter table public.matches
  add column if not exists live_score text;

-- A shared secret between the database's scheduler and the site. The database
-- makes it up and the site reads it with the service role, so nobody ever has
-- to copy it anywhere.
create table public.app_config (
  key   text primary key,
  value text not null
);
alter table public.app_config enable row level security;
revoke all on public.app_config from anon, authenticated;

insert into public.app_config (key, value) values
  ('cron_secret', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')),
  ('site_url', 'https://grand-slam-tipping.vercel.app')
on conflict (key) do nothing;
