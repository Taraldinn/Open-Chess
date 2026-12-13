-- Institute -> many clubs -> many teams, per tournament.
create table if not exists public.institutes (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  name text not null check (char_length(name) between 2 and 80),
  created_at timestamptz not null default now(),
  unique (id, tournament_id)
);
create unique index if not exists idx_institutes_name
  on public.institutes (tournament_id, lower(name));

create table if not exists public.clubs (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  institute_id uuid null,
  name text not null check (char_length(name) between 2 and 80),
  created_at timestamptz not null default now(),
  unique (id, tournament_id),
  -- Same tournament on both sides; a deleted institute leaves its clubs independent.
  foreign key (institute_id, tournament_id)
    references public.institutes(id, tournament_id) on delete set null (institute_id)
);
create unique index if not exists idx_clubs_name
  on public.clubs (tournament_id, coalesce(institute_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(name));
create index if not exists idx_clubs_institute on public.clubs (institute_id);

alter table public.teams add column if not exists club_id uuid null;
alter table public.teams drop constraint if exists teams_club_fkey;
alter table public.teams
  add constraint teams_club_fkey foreign key (club_id, tournament_id)
  references public.clubs(id, tournament_id) on delete set null (club_id);
create index if not exists idx_teams_club on public.teams (club_id);

alter table public.institutes enable row level security;
alter table public.clubs enable row level security;

drop policy if exists "Institutes are viewable" on public.institutes;
create policy "Institutes are viewable" on public.institutes for select using (true);
drop policy if exists "Admins manage institutes" on public.institutes;
create policy "Admins manage institutes" on public.institutes
  for all using (public.is_tournament_admin(tournament_id))
  with check (public.is_tournament_admin(tournament_id));

drop policy if exists "Clubs are viewable" on public.clubs;
create policy "Clubs are viewable" on public.clubs for select using (true);
drop policy if exists "Admins manage clubs" on public.clubs;
create policy "Admins manage clubs" on public.clubs
  for all using (public.is_tournament_admin(tournament_id))
  with check (public.is_tournament_admin(tournament_id));
