-- Team tournament foundation (PRD phase 1): team metadata, roster roles, captain invites.
-- Timestamp: 2026-12-06

-- 1. Team metadata
alter table public.teams
  add column if not exists seed int,
  add column if not exists status text not null default 'active',
  add column if not exists captain_player_id uuid references public.players(id) on delete set null;

alter table public.teams
  drop constraint if exists teams_status_check;
alter table public.teams
  add constraint teams_status_check check (status in ('active', 'withdrawn'));

create unique index if not exists uq_teams_tournament_name
  on public.teams (tournament_id, lower(name));

create index if not exists idx_teams_tournament on public.teams (tournament_id);
create index if not exists idx_players_team on public.players (team_id);

-- 2. Roster role on players (a player belongs to at most one team: players.team_id)
alter table public.players
  add column if not exists team_role text;

alter table public.players
  drop constraint if exists players_team_role_check;
alter table public.players
  add constraint players_team_role_check check (team_role in ('regular', 'substitute'));

alter table public.players
  drop constraint if exists players_team_role_requires_team;
alter table public.players
  add constraint players_team_role_requires_team
  check ((team_id is null and team_role is null) or (team_id is not null and team_role is not null));

-- 3. Roster limits: 4 regular + up to 2 substitutes, same tournament only
create or replace function public.enforce_team_roster_limits()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  team_tournament uuid;
  regular_count int;
  substitute_count int;
begin
  if new.team_id is null then
    return new;
  end if;

  select tournament_id into team_tournament from public.teams where id = new.team_id;
  if team_tournament is null or team_tournament <> new.tournament_id then
    raise exception 'Player and team must belong to the same tournament';
  end if;

  select
    count(*) filter (where team_role = 'regular'),
    count(*) filter (where team_role = 'substitute')
  into regular_count, substitute_count
  from public.players
  where team_id = new.team_id and id <> new.id;

  if new.team_role = 'regular' and regular_count >= 4 then
    raise exception 'A team can have at most 4 regular players';
  end if;
  if new.team_role = 'substitute' and substitute_count >= 2 then
    raise exception 'A team can have at most 2 substitutes';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_enforce_team_roster_limits on public.players;
create trigger trg_enforce_team_roster_limits
  before insert or update of team_id, team_role on public.players
  for each row execute function public.enforce_team_roster_limits();

-- 4. Captain invite tokens. Kept out of `teams`, which is publicly readable.
create table if not exists public.team_captain_invites (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  team_id uuid not null references public.teams(id) on delete cascade,
  token text not null unique default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  revoked_at timestamptz
);

create index if not exists idx_team_captain_invites_team
  on public.team_captain_invites (team_id) where revoked_at is null;

alter table public.team_captain_invites enable row level security;

drop policy if exists "Admins manage captain invites" on public.team_captain_invites;
create policy "Admins manage captain invites" on public.team_captain_invites
  for all
  using (public.is_tournament_admin(tournament_id))
  with check (public.is_tournament_admin(tournament_id));

-- 5. Resolve an invite token to its team without exposing the invites table.
create or replace function public.resolve_captain_token(p_token text)
returns table (team_id uuid, tournament_id uuid)
language sql
security definer
set search_path = public
stable
as $$
  select i.team_id, i.tournament_id
  from public.team_captain_invites i
  where i.token = p_token and i.revoked_at is null
  limit 1;
$$;

revoke all on function public.resolve_captain_token(text) from public;
grant execute on function public.resolve_captain_token(text) to anon, authenticated;
