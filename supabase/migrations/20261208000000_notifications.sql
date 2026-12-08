-- Notifications, Private Player Portal Tokens, and Web Push Subscriptions
-- Timestamp: 2026-12-08

-- 1. Private portal token per player
alter table public.players
  add column if not exists portal_token text unique;

-- 2. Custom organizer tournament notices
create table if not exists public.tournament_notices (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  title text not null,
  body text not null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_tournament_notices_tid_created
  on public.tournament_notices (tournament_id, created_at desc);

alter table public.tournament_notices enable row level security;

drop policy if exists "Tournament notices viewable by everyone" on public.tournament_notices;
create policy "Tournament notices viewable by everyone" on public.tournament_notices
  for select using (true);

drop policy if exists "Admins can insert tournament notices" on public.tournament_notices;
create policy "Admins can insert tournament notices" on public.tournament_notices
  for insert with check (public.is_tournament_admin(tournament_id));

drop policy if exists "Admins can delete tournament notices" on public.tournament_notices;
create policy "Admins can delete tournament notices" on public.tournament_notices
  for delete using (public.is_tournament_admin(tournament_id));

-- 3. Web Push subscriptions linked to a tournament player
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  player_id uuid not null references public.players(id) on delete cascade,
  endpoint text not null,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now(),
  unique (player_id, endpoint)
);

create index if not exists idx_push_subscriptions_tournament
  on public.push_subscriptions (tournament_id);

create index if not exists idx_push_subscriptions_player
  on public.push_subscriptions (player_id);

alter table public.push_subscriptions enable row level security;

drop policy if exists "Push subscriptions viewable for delivery and portal" on public.push_subscriptions;
create policy "Push subscriptions viewable for delivery and portal" on public.push_subscriptions
  for select using (true);

drop policy if exists "Anyone can insert push subscriptions" on public.push_subscriptions;
create policy "Anyone can insert push subscriptions" on public.push_subscriptions
  for insert with check (true);

drop policy if exists "Anyone can update push subscriptions" on public.push_subscriptions;
create policy "Anyone can update push subscriptions" on public.push_subscriptions
  for update using (true) with check (true);

drop policy if exists "Anyone can delete push subscriptions" on public.push_subscriptions;
create policy "Anyone can delete push subscriptions" on public.push_subscriptions
  for delete using (true);
