-- 0007 — tidy-ups from the Supabase security advisor after 0006.
-- The signed-in RPCs (join/create/leave/roles/cup) stay callable on purpose:
-- each checks auth.uid() and the caller's role itself.

-- Trigger function: never meant to be called over the API.
revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- Policy helpers: only ever evaluated for signed-in users (every policy that
-- uses them is `to authenticated`), so signed-out visitors don't need them.
revoke execute on function public.my_org_id()        from public, anon;
revoke execute on function public.is_org_admin(uuid) from public, anon;
revoke execute on function public.is_admin()         from public, anon;
grant  execute on function public.my_org_id()        to authenticated;
grant  execute on function public.is_org_admin(uuid) to authenticated;
grant  execute on function public.is_admin()         to authenticated;

alter function public.valid_prize_split(int[]) set search_path = public;
alter function public.handle_updated_at()      set search_path = public;
