-- Teams inside a company, and no switching between companies.
--
-- A team is a group inside one company ("Transport", "Taylor's team"). It is
-- optional, picked at sign-up or on the Company page, and can be changed: it
-- only affects how the room is grouped, never the Company Cup.
--
-- A company is different. The Cup counts a person's whole tournament towards
-- the company they are in, so moving would carry points across. People can no
-- longer leave a company themselves, and once someone has filed a pick they
-- are tied to that company for good, even if an admin removes them.

-- ------------------------------------------------------------
-- 1. Teams
-- ------------------------------------------------------------
create table public.teams (
  id         uuid        primary key default gen_random_uuid(),
  org_id     uuid        not null references public.organisations(id) on delete cascade,
  name       text        not null check (char_length(btrim(name)) between 2 and 40),
  created_at timestamptz not null default now()
);
create unique index teams_org_name_key on public.teams (org_id, lower(name));

alter table public.users
  add column if not exists team_id uuid references public.teams(id) on delete set null,
  add column if not exists locked_org_id uuid references public.organisations(id) on delete set null;
create index if not exists users_team_id_idx on public.users (team_id);

alter table public.teams enable row level security;
revoke all on public.teams from anon, authenticated;
grant select on public.teams to authenticated;
create policy "Members can read own company teams"
  on public.teams for select
  to authenticated
  using (org_id = public.my_org_id());

-- Finds a team by name within a company, or creates it. Internal only.
create or replace function public.find_or_create_team(p_org uuid, p_name text)
returns uuid
language plpgsql
security definer set search_path = public
as $$
declare
  v_name text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  v_id uuid;
begin
  if char_length(v_name) not between 2 and 40 then return null; end if;
  select id into v_id from public.teams where org_id = p_org and lower(name) = lower(v_name);
  if v_id is not null then return v_id; end if;
  if (select count(*) from public.teams where org_id = p_org) >= 100 then return null; end if;
  insert into public.teams (org_id, name) values (p_org, v_name)
  on conflict (org_id, lower(name)) do nothing
  returning id into v_id;
  if v_id is null then
    select id into v_id from public.teams where org_id = p_org and lower(name) = lower(v_name);
  end if;
  return v_id;
end;
$$;

-- Set someone's team by name: your own, or anyone's if you're a company admin.
-- An empty name clears it. Teams with nobody left in them are tidied away.
create or replace function public.set_team(p_user uuid, p_name text)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  v_org uuid := public.my_org_id();
  v_team uuid;
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  if v_org is null
     or not exists (select 1 from public.users where id = p_user and org_id = v_org) then
    raise exception 'not_in_company';
  end if;
  if p_user <> auth.uid() and not public.is_org_admin(v_org) then
    raise exception 'not_authorised';
  end if;
  if btrim(coalesce(p_name, '')) <> '' then
    v_team := public.find_or_create_team(v_org, p_name);
    if v_team is null then raise exception 'bad_team'; end if;
  end if;
  update public.users set team_id = v_team where id = p_user;
  delete from public.teams t
  where t.org_id = v_org and not exists (select 1 from public.users u where u.team_id = t.id);
end;
$$;

-- The team list behind a join code, so the sign-up form can offer it.
create or replace function public.org_teams(p_code text)
returns table (name text)
language sql
stable
security definer set search_path = public
as $$
  select t.name
  from public.teams t
  join public.organisations o on o.id = t.org_id
  where o.join_code = upper(btrim(p_code)) and o.joining_open
  order by lower(t.name)
$$;

-- ------------------------------------------------------------
-- 2. Sign-up picks up a team name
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
    update public.users
    set org_id = v_org, org_role = v_role,
        team_id = public.find_or_create_team(v_org, meta->>'team_name')
    where id = new.id;
  end if;

  return new;
end;
$$;

-- ------------------------------------------------------------
-- 3. One company per person
-- ------------------------------------------------------------
drop function if exists public.leave_organisation();

create or replace function public.join_organisation(p_code text)
returns uuid
language plpgsql
security definer set search_path = public
as $$
declare
  v_org uuid;
  me public.users;
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  select * into me from public.users where id = auth.uid();
  if me.org_id is not null then raise exception 'already_in_company'; end if;

  select id into v_org from public.organisations
  where join_code = upper(btrim(p_code)) and joining_open;
  if v_org is null then raise exception 'bad_code'; end if;
  if me.locked_org_id is not null and me.locked_org_id <> v_org then
    raise exception 'locked_to_company';
  end if;

  update public.users set org_id = v_org, org_role = 'member', team_id = null where id = auth.uid();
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
  me public.users;
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  select * into me from public.users where id = auth.uid();
  if me.org_id is not null then raise exception 'already_in_company'; end if;
  if me.locked_org_id is not null then raise exception 'locked_to_company'; end if;
  if char_length(v_name) not between 2 and 60 then raise exception 'bad_name'; end if;
  if char_length(v_comp) not between 2 and 60 then
    v_comp := left('The ' || v_name || ' Open', 60);
  end if;

  insert into public.organisations (name, comp_name, slug, join_code, created_by)
  values (v_name, v_comp, public.gen_org_slug(v_name), public.gen_join_code(), auth.uid())
  returning id into v_org;

  update public.users set org_id = v_org, org_role = 'admin', team_id = null where id = auth.uid();
  return v_org;
end;
$$;

-- An admin can still take someone out, which is how a wrong turn at sign-up
-- gets fixed. If they have filed any pick they can only come back here.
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
  update public.users
  set org_id = null, org_role = 'member', team_id = null,
      locked_org_id = case
        when exists (select 1 from public.tips where user_id = p_user) then v_org
        else locked_org_id end
  where id = p_user;
end;
$$;

revoke execute on function public.find_or_create_team(uuid, text) from public, anon, authenticated;
revoke execute on function public.set_team(uuid, text)            from public, anon;
revoke execute on function public.org_teams(text)                 from public;
grant  execute on function public.set_team(uuid, text)            to authenticated;
grant  execute on function public.org_teams(text)                 to anon, authenticated;
