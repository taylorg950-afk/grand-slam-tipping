-- Country and photo for each player, shown beside their name when picking.
--
-- Matches store players as plain names, so this is keyed on a tidied form of
-- the name (see src/lib/players.ts). Photos come from Wikimedia Commons and
-- are free to use with credit, so the credit is stored alongside.

create table public.players (
  key           text        primary key,
  name          text        not null,
  country       text        check (country ~ '^[a-z]{2}$'),   -- ISO 3166-1 alpha-2
  photo_url     text,
  photo_page    text,
  photo_author  text,
  photo_licence text,
  updated_at    timestamptz not null default now()
);

alter table public.players enable row level security;
revoke all on public.players from anon, authenticated;
grant select on public.players to anon, authenticated;
grant insert, update, delete on public.players to authenticated;

create policy "Anyone can read players"
  on public.players for select to anon, authenticated using (true);
create policy "Admin can add players"
  on public.players for insert to authenticated with check (public.is_admin());
create policy "Admin can update players"
  on public.players for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "Admin can delete players"
  on public.players for delete to authenticated using (public.is_admin());
