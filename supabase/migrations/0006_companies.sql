-- ============================================================
-- 0006 — Companies
--
-- Turns the single-room comp into many rooms. Each company (organisation)
-- runs its own comp with its own name, join code, entry fee, prize split and
-- admins. The draw itself stays shared: tournaments, rounds, matches and tips
-- are global, so the platform admin loads each Slam once and every company
-- tips the same matches. A tip belongs to a person, not to a company.
--
-- What changes for members:
--   * You only see people (and, once a match locks, picks) from your own
--     company. Leaderboards scope themselves automatically through RLS.
--   * The Company Cup compares companies through security-definer functions
--     that return aggregates only — never another company's individual picks.
--
-- Safe to apply while the current main branch is live: every existing member
-- is moved into Scyne, so they see exactly the room they saw before.
-- ============================================================

-- ------------------------------------------------------------
-- 1. Organisations
-- ------------------------------------------------------------

-- Prize splits are whole percentages, 1–5 places, adding to exactly 100.
create or replace function public.valid_prize_split(split int[])
returns boolean
language sql
immutable
as $$
  select coalesce(array_length(split, 1), 0) between 1 and 5
     and coalesce((select bool_and(x >= 0) from unnest(split) x), false)
     and coalesce((select sum(x) from unnest(split) x), 0) = 100
$$;

create table public.organisations (
  id           uuid        primary key default gen_random_uuid(),
  name         text        not null check (char_length(btrim(name)) between 2 and 60),
  comp_name    text        not null check (char_length(btrim(comp_name)) between 2 and 60),
  slug         text        not null unique,
  join_code    text        not null unique check (join_code ~ '^[A-Z0-9]{6}$'),
  entry_fee    int         not null default 0 check (entry_fee between 0 and 10000), -- whole dollars
  prize_split  int[]       not null default '{50,30,20}' check (public.valid_prize_split(prize_split)),
  joining_open boolean     not null default true,
  created_by   uuid        references public.users(id) on delete set null,
  created_at   timestamptz not null default now()
);

alter table public.users
  add column if not exists org_id   uuid references public.organisations(id) on delete set null,
  add column if not exists org_role text not null default 'member' check (org_role in ('member', 'admin'));

create index if not exists users_org_id_idx on public.users (org_id);

-- Six characters from an alphabet with no lookalikes (no 0/O, 1/I/L).
create or replace function public.gen_join_code()
returns text
language plpgsql
volatile
set search_path = public
as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  code text;
begin
  loop
    code := '';
    for i in 1..6 loop
      code := code || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
    end loop;
    exit when not exists (select 1 from public.organisations where join_code = code);
  end loop;
  return code;
end;
$$;

create or replace function public.gen_org_slug(p_name text)
returns text
language plpgsql
volatile
set search_path = public
as $$
declare
  base text;
  candidate text;
  n int := 1;
begin
  base := trim(both '-' from regexp_replace(lower(p_name), '[^a-z0-9]+', '-', 'g'));
  if base = '' then base := 'company'; end if;
  base := left(base, 40);
  candidate := base;
  while exists (select 1 from public.organisations where slug = candidate) loop
    n := n + 1;
    candidate := base || '-' || n;
  end loop;
  return candidate;
end;
$$;

-- ------------------------------------------------------------
-- 2. Entry payments — who has paid their entry for which Slam
-- ------------------------------------------------------------
create table public.entry_payments (
  org_id        uuid        not null references public.organisations(id) on delete cascade,
  user_id       uuid        not null references public.users(id) on delete cascade,
  tournament_id uuid        not null references public.tournaments(id) on delete cascade,
  marked_by     uuid        references public.users(id) on delete set null,
  paid_at       timestamptz not null default now(),
  primary key (org_id, user_id, tournament_id)
);

-- ------------------------------------------------------------
-- 3. Helpers
-- ------------------------------------------------------------
create or replace function public.my_org_id()
returns uuid
language sql
stable
security definer set search_path = public
as $$
  select org_id from public.users where id = auth.uid()
$$;

create or replace function public.is_org_admin(p_org uuid)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select exists (
    select 1 from public.users
    where id = auth.uid() and org_id = p_org and org_role = 'admin'
  )
$$;

-- ------------------------------------------------------------
-- 4. Backfill — everyone already here is in The Scyne Open
-- ------------------------------------------------------------
do $$
declare
  scyne uuid;
  founder uuid;
begin
  if exists (select 1 from public.users where org_id is null) then
    select id into founder from public.users where is_admin order by created_at limit 1;

    insert into public.organisations (name, comp_name, slug, join_code, entry_fee, created_by)
    values ('Scyne Advisory', 'The Scyne Open', 'scyne', public.gen_join_code(), 30, founder)
    returning id into scyne;

    update public.users set org_id = scyne where org_id is null;
    update public.users set org_role = 'admin' where org_id = scyne and is_admin;
  end if;
end;
$$;

-- ------------------------------------------------------------
-- 5. Sign-up: join a company by code, or start one
--
-- The sign-up form passes either `join_code` or `create_company` (+
-- `comp_name`) in the user metadata. Doing it here, rather than in the app
-- after sign-up, means it works whether or not email confirmation is on: the
-- profile row and company link are created the moment the auth user exists.
-- ------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_code text := upper(btrim(coalesce(meta->>'join_code', '')));
  v_company text := btrim(coalesce(meta->>'create_company', ''));
  v_comp text := btrim(coalesce(meta->>'comp_name', ''));
  v_org uuid;
  v_role text := 'member';
begin
  insert into public.users (id, display_name)
  values (
    new.id,
    left(coalesce(nullif(btrim(meta->>'display_name'), ''), split_part(new.email, '@', 1)), 30)
  );

  if v_code <> '' then
    select id into v_org from public.organisations
    where join_code = v_code and joining_open;
  elsif char_length(v_company) between 2 and 60 then
    if char_length(v_comp) not between 2 and 60 then
      v_comp := left('The ' || v_company || ' Open', 60);
    end if;
    insert into public.organisations (name, comp_name, slug, join_code, created_by)
    values (v_company, v_comp, public.gen_org_slug(v_company), public.gen_join_code(), new.id)
    returning id into v_org;
    v_role := 'admin';
  end if;

  if v_org is not null then
    update public.users set org_id = v_org, org_role = v_role where id = new.id;
  end if;

  return new;
end;
$$;

-- ------------------------------------------------------------
-- 6. Company actions for signed-in members (RPC)
-- ------------------------------------------------------------

-- Public: what a join link points at. Anonymous visitors need this to see
-- which comp they are about to join. Returns nothing for a closed or bad code.
create or replace function public.org_preview(p_code text)
returns table (name text, comp_name text, members int)
language sql
stable
security definer set search_path = public
as $$
  select o.name, o.comp_name,
         (select count(*)::int from public.users u where u.org_id = o.id)
  from public.organisations o
  where o.join_code = upper(btrim(p_code)) and o.joining_open
$$;

create or replace function public.join_organisation(p_code text)
returns uuid
language plpgsql
security definer set search_path = public
as $$
declare
  v_org uuid;
  v_current uuid;
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;

  select org_id into v_current from public.users where id = auth.uid();
  if v_current is not null then raise exception 'already_in_company'; end if;

  select id into v_org from public.organisations
  where join_code = upper(btrim(p_code)) and joining_open;
  if v_org is null then raise exception 'bad_code'; end if;

  update public.users set org_id = v_org, org_role = 'member' where id = auth.uid();
  return v_org;
end;
$$;

create or replace function public.create_organisation(p_name text, p_comp_name text)
returns uuid
language plpgsql
security definer set search_path = public
as $$
declare
  v_org uuid;
  v_name text := btrim(coalesce(p_name, ''));
  v_comp text := btrim(coalesce(p_comp_name, ''));
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  if exists (select 1 from public.users where id = auth.uid() and org_id is not null) then
    raise exception 'already_in_company';
  end if;
  if char_length(v_name) not between 2 and 60 then raise exception 'bad_name'; end if;
  if char_length(v_comp) not between 2 and 60 then
    v_comp := left('The ' || v_name || ' Open', 60);
  end if;

  insert into public.organisations (name, comp_name, slug, join_code, created_by)
  values (v_name, v_comp, public.gen_org_slug(v_name), public.gen_join_code(), auth.uid())
  returning id into v_org;

  update public.users set org_id = v_org, org_role = 'admin' where id = auth.uid();
  return v_org;
end;
$$;

-- Leave your company. The last admin can't walk out on a room that still has
-- people in it — they need to hand the keys to someone first.
create or replace function public.leave_organisation()
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  me public.users;
begin
  select * into me from public.users where id = auth.uid();
  if me.id is null then raise exception 'not_signed_in'; end if;
  if me.org_id is null then return; end if;

  if me.org_role = 'admin'
     and (select count(*) from public.users where org_id = me.org_id and org_role = 'admin') = 1
     and (select count(*) from public.users where org_id = me.org_id) > 1 then
    raise exception 'last_admin';
  end if;

  update public.users set org_id = null, org_role = 'member' where id = me.id;
end;
$$;

create or replace function public.set_member_role(p_user uuid, p_role text)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  v_org uuid := public.my_org_id();
  target public.users;
begin
  if p_role not in ('member', 'admin') then raise exception 'bad_role'; end if;
  if v_org is null or not public.is_org_admin(v_org) then raise exception 'not_authorised'; end if;

  select * into target from public.users where id = p_user;
  if target.id is null or target.org_id is distinct from v_org then raise exception 'not_in_company'; end if;

  if p_role = 'member' and target.org_role = 'admin'
     and (select count(*) from public.users where org_id = v_org and org_role = 'admin') = 1 then
    raise exception 'last_admin';
  end if;

  update public.users set org_role = p_role where id = p_user;
end;
$$;

-- Removing someone takes them out of the room. Their tips stay (a tip belongs
-- to the person), so if they rejoin, their history comes back with them.
create or replace function public.remove_member(p_user uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  v_org uuid := public.my_org_id();
begin
  if v_org is null or not public.is_org_admin(v_org) then raise exception 'not_authorised'; end if;
  if p_user = auth.uid() then raise exception 'cannot_remove_self'; end if;
  if not exists (select 1 from public.users where id = p_user and org_id = v_org) then
    raise exception 'not_in_company';
  end if;

  delete from public.entry_payments where org_id = v_org and user_id = p_user;
  update public.users set org_id = null, org_role = 'member' where id = p_user;
end;
$$;

create or replace function public.regenerate_join_code()
returns text
language plpgsql
security definer set search_path = public
as $$
declare
  v_org uuid := public.my_org_id();
  v_code text;
begin
  if v_org is null or not public.is_org_admin(v_org) then raise exception 'not_authorised'; end if;
  v_code := public.gen_join_code();
  update public.organisations set join_code = v_code where id = v_org;
  return v_code;
end;
$$;

-- ------------------------------------------------------------
-- 7. The Company Cup — aggregates only
--
-- Companies are ranked on average points per tipper, where a tipper is a
-- member who has filed at least one tip in the tournament. Averages keep a
-- 30-person firm from beating a 5-person one on headcount alone. Only totals
-- cross company lines; individual picks never do.
-- ------------------------------------------------------------
create or replace function public.company_cup(p_tournament uuid)
returns table (
  org_id      uuid,
  company     text,
  comp_name   text,
  members     int,
  tippers     int,
  total_points int,
  avg_points  numeric,
  top_points  int,
  top_tipper  text,
  correct     int,
  judged      int,
  is_mine     boolean
)
language sql
stable
security definer set search_path = public
as $$
  with scored as (
    select t.user_id,
           count(*) filter (where m.winner is not null and not m.no_points)::int as judged,
           count(*) filter (where m.winner is not null and not m.no_points and t.predicted_winner = m.winner)::int as correct,
           coalesce(sum(r.points_per_correct_tip) filter (
             where m.winner is not null and not m.no_points and t.predicted_winner = m.winner
           ), 0)::int as points
    from public.tips t
    join public.matches m on m.id = t.match_id
    join public.rounds r on r.id = m.round_id
    where r.tournament_id = p_tournament
      and r.points_per_correct_tip > 0
    group by t.user_id
  ),
  per_user as (
    select u.org_id, u.display_name, s.*
    from scored s
    join public.users u on u.id = s.user_id
    where u.org_id is not null
  ),
  best as (
    select distinct on (org_id) org_id, display_name, points
    from per_user
    order by org_id, points desc, display_name
  )
  select o.id,
         o.name,
         o.comp_name,
         (select count(*)::int from public.users u where u.org_id = o.id),
         count(p.user_id)::int,
         coalesce(sum(p.points), 0)::int,
         case when count(p.user_id) = 0 then 0
              else round(sum(p.points)::numeric / count(p.user_id), 1) end,
         coalesce(max(b.points), 0)::int,
         -- First name only: enough for the banter, not a staff directory.
         max(split_part(b.display_name, ' ', 1)),
         coalesce(sum(p.correct), 0)::int,
         coalesce(sum(p.judged), 0)::int,
         o.id = public.my_org_id()
  from public.organisations o
  left join per_user p on p.org_id = o.id
  left join best b on b.org_id = o.id
  group by o.id, o.name, o.comp_name
$$;

-- Average points per tipper, round by round — feeds the race chart.
create or replace function public.company_cup_rounds(p_tournament uuid)
returns table (
  org_id     uuid,
  round_name text,
  sort_order int,
  avg_points numeric
)
language sql
stable
security definer set search_path = public
as $$
  with tippers as (
    select u.org_id, count(distinct t.user_id) as n
    from public.tips t
    join public.matches m on m.id = t.match_id
    join public.rounds r on r.id = m.round_id
    join public.users u on u.id = t.user_id
    where r.tournament_id = p_tournament and r.points_per_correct_tip > 0 and u.org_id is not null
    group by u.org_id
  ),
  pts as (
    select u.org_id, r.id as round_id,
           coalesce(sum(r.points_per_correct_tip) filter (
             where m.winner is not null and not m.no_points and t.predicted_winner = m.winner
           ), 0) as points
    from public.tips t
    join public.matches m on m.id = t.match_id
    join public.rounds r on r.id = m.round_id
    join public.users u on u.id = t.user_id
    where r.tournament_id = p_tournament and r.points_per_correct_tip > 0 and u.org_id is not null
    group by u.org_id, r.id
  )
  select tp.org_id, r.name, r.sort_order,
         round(coalesce(p.points, 0)::numeric / tp.n, 1)
  from tippers tp
  cross join public.rounds r
  left join pts p on p.org_id = tp.org_id and p.round_id = r.id
  where r.tournament_id = p_tournament
    and r.points_per_correct_tip > 0
    and exists (select 1 from public.matches m where m.round_id = r.id and m.winner is not null)
  order by tp.org_id, r.sort_order
$$;

-- ------------------------------------------------------------
-- 8. Row Level Security
-- ------------------------------------------------------------
alter table public.organisations  enable row level security;
alter table public.entry_payments enable row level security;

-- organisations: read your own; admins edit a fixed set of columns.
revoke all on public.organisations from anon, authenticated;
grant select on public.organisations to authenticated;
grant update (name, comp_name, entry_fee, prize_split, joining_open) on public.organisations to authenticated;

create policy "Members can read own organisation"
  on public.organisations for select
  to authenticated
  using (id = public.my_org_id());

create policy "Company admins can update own organisation"
  on public.organisations for update
  to authenticated
  using (public.is_org_admin(id))
  with check (public.is_org_admin(id));

-- users: you see yourself and your own company — nobody else.
drop policy if exists "Authenticated users can read profiles" on public.users;
create policy "Users can read own company profiles"
  on public.users for select
  to authenticated
  using (id = auth.uid() or (org_id is not null and org_id = public.my_org_id()));

-- Members may only edit their own display fields. Previously the update
-- policy let anyone set any column on their own row — including is_admin.
-- Company membership and roles now change only through the functions above.
revoke update on public.users from anon, authenticated;
grant update (display_name, avatar_url, catchphrase) on public.users to authenticated;

-- tips: locked picks are visible inside your own company only.
drop policy if exists "Users can read tips for locked matches" on public.tips;
create policy "Users can read company tips for locked matches"
  on public.tips for select
  to authenticated
  using (
    exists (
      select 1 from public.matches m
      where m.id = match_id
        and m.scheduled_start <= now()
    )
    and exists (
      select 1 from public.users u
      where u.id = tips.user_id
        and u.org_id = public.my_org_id()
    )
  );

-- entry_payments: company admins manage; members can see their own.
revoke all on public.entry_payments from anon, authenticated;
grant select, insert, delete on public.entry_payments to authenticated;

create policy "Company admins and self can read payments"
  on public.entry_payments for select
  to authenticated
  using (user_id = auth.uid() or public.is_org_admin(org_id));

create policy "Company admins can mark payments"
  on public.entry_payments for insert
  to authenticated
  with check (
    public.is_org_admin(org_id)
    and exists (select 1 from public.users u where u.id = user_id and u.org_id = entry_payments.org_id)
  );

create policy "Company admins can unmark payments"
  on public.entry_payments for delete
  to authenticated
  using (public.is_org_admin(org_id));

-- ------------------------------------------------------------
-- 9. Function grants
-- Supabase grants execute to anon and authenticated directly, so revoking
-- from public alone isn't enough. Only org_preview is open to signed-out
-- visitors (the join page needs it).
-- ------------------------------------------------------------
revoke execute on function public.org_preview(text)            from public;
revoke execute on function public.join_organisation(text)      from public, anon;
revoke execute on function public.create_organisation(text, text) from public, anon;
revoke execute on function public.leave_organisation()         from public, anon;
revoke execute on function public.set_member_role(uuid, text)  from public, anon;
revoke execute on function public.remove_member(uuid)          from public, anon;
revoke execute on function public.regenerate_join_code()       from public, anon;
revoke execute on function public.company_cup(uuid)            from public, anon;
revoke execute on function public.company_cup_rounds(uuid)     from public, anon;
revoke execute on function public.gen_join_code()              from public, anon;
revoke execute on function public.gen_org_slug(text)           from public, anon;

grant execute on function public.org_preview(text)             to anon, authenticated;
grant execute on function public.join_organisation(text)       to authenticated;
grant execute on function public.create_organisation(text, text) to authenticated;
grant execute on function public.leave_organisation()          to authenticated;
grant execute on function public.set_member_role(uuid, text)   to authenticated;
grant execute on function public.remove_member(uuid)           to authenticated;
grant execute on function public.regenerate_join_code()        to authenticated;
grant execute on function public.company_cup(uuid)             to authenticated;
grant execute on function public.company_cup_rounds(uuid)      to authenticated;
