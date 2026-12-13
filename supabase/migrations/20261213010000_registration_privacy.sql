-- Applicant phone numbers, emails and notes were publicly readable.

-- 1. Move entries that only live in the public settings JSON into the table.
insert into public.tournament_registrations (tournament_id, name, rating, club, phone, notes, status, created_at)
select t.id, e->>'name', (e->>'rating')::int, e->>'club', e->>'phone', e->>'notes',
       coalesce(e->>'status', 'pending'), coalesce((e->>'created_at')::timestamptz, now())
from public.tournaments t
cross join lateral jsonb_array_elements(
  case when jsonb_typeof(t.settings->'pendingRegistrations') = 'array'
       then t.settings->'pendingRegistrations' else '[]'::jsonb end) e
where e->>'name' is not null
  and not exists (select 1 from public.tournament_registrations r
                  where r.tournament_id = t.id and (r.id::text = e->>'id' or r.name = e->>'name'));

insert into public.tournament_registrations (tournament_id, name, club, email, phone, notes, status, created_at)
select t.id, e->>'team_name', e->>'flag', e->>'captain_email', e->>'captain_phone',
       jsonb_build_object('type', 'team_registration', 'flag', e->'flag',
                          'notes', e->'notes', 'players', e->'players')::text,
       coalesce(e->>'status', 'pending'), coalesce((e->>'created_at')::timestamptz, now())
from public.tournaments t
cross join lateral jsonb_array_elements(
  case when jsonb_typeof(t.settings->'pendingTeamRegistrations') = 'array'
       then t.settings->'pendingTeamRegistrations' else '[]'::jsonb end) e
where e->>'team_name' is not null
  and not exists (select 1 from public.tournament_registrations r
                  where r.tournament_id = t.id and (r.id::text = e->>'id' or r.name = e->>'team_name'));

update public.tournaments
  set settings = settings - 'pendingRegistrations' - 'pendingTeamRegistrations'
  where settings ?| array['pendingRegistrations', 'pendingTeamRegistrations'];

-- 2. Helpers for anonymous visitors, who can no longer read registrations.
create or replace function public.registration_open(t_id uuid)
returns boolean language sql security definer set search_path = public stable as $$
  select exists (select 1 from public.tournaments
                 where id = t_id and coalesce(settings->>'registrationOpen', 'true') <> 'false');
$$;

create or replace function public.registration_is_pending(r_id uuid, t_id uuid)
returns boolean language sql security definer set search_path = public stable as $$
  select exists (select 1 from public.tournament_registrations
                 where id = r_id and tournament_id = t_id and status = 'pending');
$$;

create or replace function public.pending_registration_name_exists(t_id uuid, p_name text)
returns boolean language sql security definer set search_path = public stable as $$
  select exists (
    select 1 from public.tournament_registrations
    where tournament_id = t_id and status = 'pending'
      and lower(regexp_replace(btrim(name), '\s+', ' ', 'g'))
        = lower(regexp_replace(btrim(p_name), '\s+', ' ', 'g')));
$$;

-- 3. Policies.
drop policy if exists "Registrations viewable by everyone" on public.tournament_registrations;
drop policy if exists "Admins can view registrations" on public.tournament_registrations;
create policy "Admins can view registrations" on public.tournament_registrations
  for select using (public.is_tournament_admin(tournament_id));

drop policy if exists "Anyone can submit registration" on public.tournament_registrations;
create policy "Anyone can submit registration" on public.tournament_registrations
  for insert with check (status = 'pending' and public.registration_open(tournament_id));

drop policy if exists "Anyone can submit participant contact" on public.participant_contacts;
create policy "Anyone can submit participant contact" on public.participant_contacts
  for insert with check (
    player_id is null
    and registration_id is not null
    and public.registration_is_pending(registration_id, tournament_id)
  );
