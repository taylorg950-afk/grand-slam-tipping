-- Tips close when a result is in, not only at the scheduled start.
--
-- The lock compared scheduled_start with now() and nothing else. The draw
-- importer stamps every match with a placeholder start a week out, so a match
-- could be played and resulted while the database still accepted tips on it.

drop policy if exists "Users can insert tips before lock" on public.tips;
drop policy if exists "Users can update tips before lock" on public.tips;

create policy "Users can insert tips before lock"
  on public.tips for insert
  to authenticated
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.matches m
      where m.id = match_id
        and m.scheduled_start > now()
        and m.winner is null
    )
  );

create policy "Users can update tips before lock"
  on public.tips for update
  to authenticated
  using (
    user_id = auth.uid()
    and exists (
      select 1 from public.matches m
      where m.id = match_id
        and m.scheduled_start > now()
        and m.winner is null
    )
  );
