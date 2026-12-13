-- Tournament admins add player emails (team import, add player, accepting a team registration).
-- Until now only the public registration flow could insert a contact row.
drop policy if exists "Admins insert participant contacts" on public.participant_contacts;
create policy "Admins insert participant contacts" on public.participant_contacts
  for insert with check (
    public.is_tournament_admin(tournament_id)
    and (
      player_id is null
      or exists (
        select 1 from public.players p
        where p.id = participant_contacts.player_id
          and p.tournament_id = participant_contacts.tournament_id
      )
    )
  );
