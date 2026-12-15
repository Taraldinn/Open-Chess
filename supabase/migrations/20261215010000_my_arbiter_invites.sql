-- Signed-in users see the arbiter invitations addressed to their own email on the dashboard.
create or replace function public.my_arbiter_invites()
returns table (
  tournament_name text,
  slug text,
  role text,
  token text
)
language sql
security definer
set search_path = public
stable
as $$
  select t.name::text, t.slug::text, i.role, i.token
  from public.tournament_arbiter_invites i
  join public.tournaments t on t.id = i.tournament_id
  where i.status = 'pending'
    and i.email is not null
    and lower(i.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    and not exists (
      select 1 from public.tournament_members m
      where m.tournament_id = i.tournament_id and m.user_id = auth.uid()
    )
    and t.owner_id <> auth.uid()
  order by i.created_at desc;
$$;

revoke all on function public.my_arbiter_invites() from public, anon;
grant execute on function public.my_arbiter_invites() to authenticated;
