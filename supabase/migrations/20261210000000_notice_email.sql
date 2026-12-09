-- DEPLOY ORDER: apply this migration, then deploy the matching app code right away.
-- New code without it: notices fail (unknown email_rule column), registration emails are
-- dropped, image upload fails. Old code with it: emails are written back to the public
-- tournament_registrations.email column.
--
-- Email delivery for notices and private links.
-- 1. Private participant contacts (never readable by anon).
-- 2. Notice email rule + sent count.
-- 3. Public-read bucket for notice images, admin-only writes.

create table if not exists public.participant_contacts (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  registration_id uuid null references public.tournament_registrations(id) on delete set null,
  player_id uuid null unique references public.players(id) on delete cascade,
  email text not null
    constraint participant_contacts_email_format
    check (email !~ '[[:space:],;<>]' and email ~ '^[^@]+@[^@]+\.[^@]+$' and char_length(email) <= 254),
  created_at timestamptz not null default now()
);

create index if not exists idx_participant_contacts_tid
  on public.participant_contacts (tournament_id);
-- One contact per registration: a second (hostile) row cannot shadow the real one.
create unique index if not exists idx_participant_contacts_registration_unique
  on public.participant_contacts (registration_id);

alter table public.participant_contacts enable row level security;

-- Public registration flow inserts the contact for a pending registration of the same
-- tournament; it can never set player_id, and only admins can read rows back.
drop policy if exists "Anyone can submit participant contact" on public.participant_contacts;
create policy "Anyone can submit participant contact" on public.participant_contacts
  for insert with check (
    player_id is null
    and registration_id is not null
    and exists (
      select 1
      from public.tournament_registrations r
      where r.id = participant_contacts.registration_id
        and r.tournament_id = participant_contacts.tournament_id
        and r.status = 'pending'
    )
  );

drop policy if exists "Admins read participant contacts" on public.participant_contacts;
create policy "Admins read participant contacts" on public.participant_contacts
  for select using (public.is_tournament_admin(tournament_id));

drop policy if exists "Admins update participant contacts" on public.participant_contacts;
create policy "Admins update participant contacts" on public.participant_contacts
  for update using (public.is_tournament_admin(tournament_id));

drop policy if exists "Admins delete participant contacts" on public.participant_contacts;
create policy "Admins delete participant contacts" on public.participant_contacts
  for delete using (public.is_tournament_admin(tournament_id));

-- Backfill step 1: copy valid registration emails, unlinked. Rows with an unusable
-- address are not copied (and are cleared below).
insert into public.participant_contacts (tournament_id, registration_id, email)
select r.tournament_id, r.id, btrim(r.email)
from public.tournament_registrations r
where r.email is not null
  and btrim(r.email) ~ '^[^@[:space:],;<>]+@[^@[:space:],;<>]+\.[^@[:space:],;<>]+$'
  and char_length(btrim(r.email)) <= 254
  and not exists (select 1 from public.participant_contacts c where c.registration_id = r.id);

-- Backfill step 2: link exactly one contact per player (latest registration wins), and only
-- where the name identifies a single player in that tournament.
with candidates as (
  select
    c.id as contact_id,
    p.id as player_id,
    row_number() over (partition by p.id order by r.created_at desc, c.id) as rn
  from public.participant_contacts c
  join public.tournament_registrations r on r.id = c.registration_id
  join public.players p on p.tournament_id = r.tournament_id and p.name = r.name
  where c.player_id is null
    and (
      select count(*) from public.players p2
      where p2.tournament_id = r.tournament_id and p2.name = r.name
    ) = 1
    and not exists (select 1 from public.participant_contacts c2 where c2.player_id = p.id)
)
update public.participant_contacts c
set player_id = cand.player_id
from candidates cand
where cand.rn = 1 and c.id = cand.contact_id;

update public.tournament_registrations set email = null where email is not null;

-- Older registrations saved through the settings fallback kept the email inside the
-- (publicly readable) tournament settings JSON. Strip it.
update public.tournaments t
set settings = jsonb_set(
  t.settings,
  '{pendingRegistrations}',
  coalesce(
    (
      select jsonb_agg(case when jsonb_typeof(e) = 'object' then e - 'email' else e end)
      from jsonb_array_elements(t.settings -> 'pendingRegistrations') e
    ),
    '[]'::jsonb
  )
)
where jsonb_typeof(t.settings -> 'pendingRegistrations') = 'array'
  and exists (
    select 1
    from jsonb_array_elements(t.settings -> 'pendingRegistrations') e
    where jsonb_typeof(e) = 'object' and e ? 'email'
  );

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
