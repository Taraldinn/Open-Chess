-- Targeted tournament notices: null recipient_player_ids = all participants,
-- otherwise only the listed players see the notice and get the push.

alter table public.tournament_notices
  add column if not exists recipient_player_ids uuid[] null;

-- Targeted notices must not be readable by anon/public clients; only admins and
-- untargeted notices on non-private tournaments remain publicly selectable.
drop policy if exists "Tournament notices viewable by everyone" on public.tournament_notices;
create policy "Tournament notices viewable by everyone" on public.tournament_notices
  for select using (
    public.is_tournament_admin(tournament_id)
    or (
      recipient_player_ids is null
      and exists (
        select 1
        from public.tournaments t
        where t.id = tournament_id
          and t.visibility <> 'private'
      )
    )
  );

create or replace function public.get_portal_notices(p_slug text, p_token text)
returns setof public.tournament_notices
language sql
security definer
set search_path = public
stable
as $$
  select tn.*
  from public.tournament_notices tn
  join public.player_portal_tokens ppt on ppt.tournament_id = tn.tournament_id
  join public.tournaments t on t.id = ppt.tournament_id
  where t.slug = p_slug
    and ppt.token = p_token
    and (tn.recipient_player_ids is null or ppt.player_id = any (tn.recipient_player_ids))
  order by tn.created_at desc;
$$;

revoke all on function public.get_portal_notices(text, text) from public;
grant execute on function public.get_portal_notices(text, text) to anon, authenticated;
