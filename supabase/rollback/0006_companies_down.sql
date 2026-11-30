-- Rollback for 0006_companies.sql. NOT a migration — run by hand only if the
-- companies change has to be backed out. Restores the single-room policies.
-- Company data (organisations, entry_payments, users.org_id/org_role) is lost.

drop policy if exists "Users can read company tips for locked matches" on public.tips;
create policy "Users can read tips for locked matches"
  on public.tips for select
  to authenticated
  using (exists (select 1 from public.matches m where m.id = match_id and m.scheduled_start <= now()));

drop policy if exists "Users can read own company profiles" on public.users;
create policy "Authenticated users can read profiles"
  on public.users for select
  to authenticated
  using (true);

grant update on public.users to authenticated;

drop function if exists public.company_cup_rounds(uuid);
drop function if exists public.company_cup(uuid);
drop function if exists public.regenerate_join_code();
drop function if exists public.remove_member(uuid);
drop function if exists public.set_member_role(uuid, text);
drop function if exists public.leave_organisation();
drop function if exists public.create_organisation(text, text);
drop function if exists public.join_organisation(text);
drop function if exists public.org_preview(text);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.users (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email, '@', 1)));
  return new;
end;
$$;

drop table if exists public.entry_payments;
alter table public.users drop column if exists org_role, drop column if exists org_id;
drop table if exists public.organisations;
drop function if exists public.is_org_admin(uuid);
drop function if exists public.my_org_id();
drop function if exists public.gen_org_slug(text);
drop function if exists public.gen_join_code();
drop function if exists public.valid_prize_split(int[]);
