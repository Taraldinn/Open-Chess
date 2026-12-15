-- Accepting an arbiter invite failed: tournament_members.user_id references profiles,
-- but no user had a profile because the signup trigger was never created.

-- 1. Create a profile for every new account (the function already exists).
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 2. Give existing accounts the profile they never got.
insert into public.profiles (id, display_name, avatar_url)
select u.id, u.raw_user_meta_data->>'full_name', u.raw_user_meta_data->>'avatar_url'
from auth.users u
on conflict (id) do nothing;

-- 3. Accepting an invite also makes sure the profile exists.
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

  insert into public.profiles (id)
  values (auth.uid())
  on conflict (id) do nothing;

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

revoke all on function public.accept_arbiter_invite(text, text) from public, anon;
grant execute on function public.accept_arbiter_invite(text, text) to authenticated;
