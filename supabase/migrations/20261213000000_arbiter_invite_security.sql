-- Arbiter invites: close self-enrolment and token exposure.

-- 1. Only tournament admins may write members (users could previously add themselves).
drop policy if exists "Tournament owners can manage members" on public.tournament_members;
drop policy if exists "Admins can manage tournament members" on public.tournament_members;
create policy "Admins can manage tournament members" on public.tournament_members
  for all using (public.is_tournament_admin(tournament_id))
  with check (public.is_tournament_admin(tournament_id));

-- 2. Invite tokens are readable by tournament admins only.
drop policy if exists "Arbiter invites viewable by token or admin" on public.tournament_arbiter_invites;
drop policy if exists "Admins can manage arbiter invites" on public.tournament_arbiter_invites;
create policy "Admins can manage arbiter invites" on public.tournament_arbiter_invites
  for all using (public.is_tournament_admin(tournament_id))
  with check (public.is_tournament_admin(tournament_id));

-- 3. Existing tokens were publicly readable: revoke them and strip them from settings.
update public.tournament_arbiter_invites set status = 'revoked' where status = 'pending';
update public.tournaments
  set settings = settings - 'arbiterInviteToken' - 'coArbiters'
  where settings ?| array['arbiterInviteToken', 'coArbiters'];

-- 4. Invitees look up and accept an invite only by presenting its token.
create or replace function public.get_arbiter_invite(p_slug text, p_token text)
returns table (
  tournament_id uuid,
  name text,
  slug text,
  format text,
  status text,
  role text,
  email text
)
language sql
security definer
set search_path = public
stable
as $$
  select t.id, t.name::text, t.slug::text, t.format::text, t.status::text, i.role, i.email
  from public.tournament_arbiter_invites i
  join public.tournaments t on t.id = i.tournament_id
  where t.slug = p_slug and i.token = p_token and i.status = 'pending';
$$;

create or replace function public.accept_arbiter_invite(p_slug text, p_token text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  invite public.tournament_arbiter_invites%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Please sign in to accept the arbiter invitation.';
  end if;

  select i.* into invite
  from public.tournament_arbiter_invites i
  join public.tournaments t on t.id = i.tournament_id
  where t.slug = p_slug and i.token = p_token and i.status = 'pending'
  for update of i;

  if not found then
    raise exception 'Invalid or expired arbiter invitation link.';
  end if;

  insert into public.tournament_members (tournament_id, user_id, role)
  values (invite.tournament_id, auth.uid(), invite.role)
  on conflict do nothing;

  -- A personal (email) invite works once; the shared link stays open until regenerated.
  if invite.email is not null then
    update public.tournament_arbiter_invites set status = 'accepted' where id = invite.id;
  end if;

  return invite.role;
end;
$$;

revoke all on function public.get_arbiter_invite(text, text) from public;
grant execute on function public.get_arbiter_invite(text, text) to anon, authenticated;
revoke all on function public.accept_arbiter_invite(text, text) from public, anon;
grant execute on function public.accept_arbiter_invite(text, text) to authenticated;
