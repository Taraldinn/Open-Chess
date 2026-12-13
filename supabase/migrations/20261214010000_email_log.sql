-- Sent-email history shown on the Emails page. Counts only, never addresses.
create table if not exists public.email_log (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  subject text not null check (char_length(subject) <= 300),
  sent integer not null default 0 check (sent >= 0),
  failed integer not null default 0 check (failed >= 0),
  skipped integer not null default 0 check (skipped >= 0),
  created_at timestamptz not null default now()
);

create index if not exists idx_email_log_tournament
  on public.email_log (tournament_id, created_at desc);

alter table public.email_log enable row level security;

drop policy if exists "Admins read email log" on public.email_log;
create policy "Admins read email log" on public.email_log
  for select using (public.is_tournament_admin(tournament_id));

drop policy if exists "Admins add email log" on public.email_log;
create policy "Admins add email log" on public.email_log
  for insert with check (public.is_tournament_admin(tournament_id));
