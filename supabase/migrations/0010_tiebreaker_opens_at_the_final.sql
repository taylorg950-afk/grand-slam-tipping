-- The tiebreaker opens once both men's finalists are known and closes at the
-- first serve of the men's final. Before then there is no final to call.
--
-- 0005 locked it at whichever final came first. The number being called is
-- games in the men's final, so the women's final no longer has a say; with the
-- later opening that would have left barely a day to file.

create or replace function public.tiebreaker_open(t_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.matches m
    join public.rounds r on r.id = m.round_id
    where r.tournament_id = t_id
      and r.name = 'F'
      and m.draw = 'mens'
      and m.winner is null
      and m.scheduled_start > now()
      and upper(btrim(m.player1_name)) not in ('', 'TBD')
      and upper(btrim(m.player2_name)) not in ('', 'TBD')
  );
$$;

-- Once the final starts everyone in the company can see the calls: the
-- standings need them to split a tie, and they can't be changed any more.
create or replace function public.mens_final_started(t_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.matches m
    join public.rounds r on r.id = m.round_id
    where r.tournament_id = t_id and r.name = 'F' and m.draw = 'mens'
      and (m.scheduled_start <= now() or m.winner is not null)
  );
$$;

create policy "Users can read company tiebreakers once the final starts"
  on public.tiebreakers for select
  to authenticated
  using (
    public.mens_final_started(tournament_id)
    and exists (
      select 1 from public.users u
      where u.id = tiebreakers.user_id and u.org_id = public.my_org_id()
    )
  );

revoke execute on function public.mens_final_started(uuid) from public, anon;
grant  execute on function public.mens_final_started(uuid) to authenticated;
