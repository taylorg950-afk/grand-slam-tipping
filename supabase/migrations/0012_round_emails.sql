-- "Tips are open" emails: who wants them, and who has had one.
--
-- round_emails is written with the service role only. One row per person per
-- round means pressing send twice never emails anyone twice.

alter table public.users
  add column if not exists email_reminders boolean not null default true;
grant update (email_reminders) on public.users to authenticated;

create table public.round_emails (
  round_id uuid        not null references public.rounds(id) on delete cascade,
  user_id  uuid        not null references public.users(id) on delete cascade,
  sent_at  timestamptz not null default now(),
  primary key (round_id, user_id)
);
alter table public.round_emails enable row level security;
revoke all on public.round_emails from anon, authenticated;
grant select on public.round_emails to authenticated;
create policy "Admin can read round emails"
  on public.round_emails for select to authenticated using (public.is_admin());
