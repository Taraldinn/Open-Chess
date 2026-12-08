-- Email delivery for notices and private links.
-- 1. Private participant contacts (never readable by anon).
-- 2. Notice email rule + sent count.
-- 3. Public-read bucket for notice images, admin-only writes.

create table if not exists public.participant_contacts (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  registration_id uuid null references public.tournament_registrations(id) on delete set null,
  player_id uuid null unique references public.players(id) on delete cascade,
  email text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_participant_contacts_tid
  on public.participant_contacts (tournament_id);
create index if not exists idx_participant_contacts_registration
  on public.participant_contacts (registration_id);

alter table public.participant_contacts enable row level security;

-- Public registration flow inserts the contact; nobody but admins can read it back.
drop policy if exists "Anyone can submit participant contact" on public.participant_contacts;
create policy "Anyone can submit participant contact" on public.participant_contacts
  for insert with check (true);

drop policy if exists "Admins read participant contacts" on public.participant_contacts;
create policy "Admins read participant contacts" on public.participant_contacts
  for select using (public.is_tournament_admin(tournament_id));

drop policy if exists "Admins update participant contacts" on public.participant_contacts;
create policy "Admins update participant contacts" on public.participant_contacts
  for update using (public.is_tournament_admin(tournament_id));

drop policy if exists "Admins delete participant contacts" on public.participant_contacts;
create policy "Admins delete participant contacts" on public.participant_contacts
  for delete using (public.is_tournament_admin(tournament_id));

-- Backfill: move existing registration emails out of the public table.
insert into public.participant_contacts (tournament_id, registration_id, player_id, email)
select
  r.tournament_id,
  r.id,
  (
    select p.id
    from public.players p
    where p.tournament_id = r.tournament_id
      and p.name = r.name
      and not exists (select 1 from public.participant_contacts c where c.player_id = p.id)
    group by p.id
    having (
      select count(*) from public.players p2
      where p2.tournament_id = r.tournament_id and p2.name = r.name
    ) = 1
  ),
  r.email
from public.tournament_registrations r
where r.email is not null and btrim(r.email) <> ''
  and not exists (select 1 from public.participant_contacts c where c.registration_id = r.id);

update public.tournament_registrations set email = null where email is not null;

-- Notices: how the email was addressed and how many were delivered.
alter table public.tournament_notices
  add column if not exists email_rule text not null default 'off',
  add column if not exists email_sent_count integer not null default 0;

alter table public.tournament_notices
  drop constraint if exists tournament_notices_email_rule_check;
alter table public.tournament_notices
  add constraint tournament_notices_email_rule_check
  check (email_rule in ('off', 'fallback', 'all'));

-- Notice images: public read, tournament admins write (folder = tournament id).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'notice-images',
  'notice-images',
  true,
  5242880,
  array['image/png', 'image/jpeg', 'image/webp', 'image/gif']
)
on conflict (id) do nothing;

drop policy if exists "Admins upload notice images" on storage.objects;
create policy "Admins upload notice images" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'notice-images'
    and public.is_tournament_admin(((storage.foldername(name))[1])::uuid)
  );

drop policy if exists "Admins delete notice images" on storage.objects;
create policy "Admins delete notice images" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'notice-images'
    and public.is_tournament_admin(((storage.foldername(name))[1])::uuid)
  );
