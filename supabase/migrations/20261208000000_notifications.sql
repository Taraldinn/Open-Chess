-- Notifications, Private Player Portal Tokens, and Web Push Subscriptions
-- Timestamp: 2026-12-08

-- 1. Dedicated private portal tokens table (kept out of `players`, which is publicly selectable)
create table if not exists public.player_portal_tokens (
  player_id uuid primary key references public.players(id) on delete cascade,
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  token text unique not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_player_portal_tokens_tournament
  on public.player_portal_tokens (tournament_id);

alter table public.player_portal_tokens enable row level security;

drop policy if exists "Admins manage player portal tokens" on public.player_portal_tokens;
create policy "Admins manage player portal tokens" on public.player_portal_tokens
  for all
  using (public.is_tournament_admin(tournament_id))
  with check (public.is_tournament_admin(tournament_id));

-- Resolve a (slug, portal_token) pair to its player/tournament without exposing the tokens table
create or replace function public.resolve_player_portal(p_slug text, p_token text)
returns table (player_id uuid, tournament_id uuid)
language sql
security definer
set search_path = public
stable
as $$
  select ppt.player_id, ppt.tournament_id
  from public.player_portal_tokens ppt
  join public.tournaments t on t.id = ppt.tournament_id
  where t.slug = p_slug
    and ppt.token = p_token
  limit 1;
$$;

revoke all on function public.resolve_player_portal(text, text) from public;
grant execute on function public.resolve_player_portal(text, text) to anon, authenticated;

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
  for select using (
    exists (
      select 1
      from public.tournaments t
      where t.id = tournament_id
        and (
          t.visibility <> 'private'
          or public.is_tournament_admin(t.id)
        )
    )
  );

create or replace function public.get_portal_notices(p_slug text, p_token text)
returns setof public.tournament_notices
language sql
security definer
set search_path = public
stable
as $$
  select tn.*
  from public.tournament_notices tn
  join public.player_portal_tokens ppt on ppt.tournament_id = tn.tournament_id
  join public.tournaments t on t.id = ppt.tournament_id
  where t.slug = p_slug
    and ppt.token = p_token
  order by tn.created_at desc;
$$;

revoke all on function public.get_portal_notices(text, text) from public;
grant execute on function public.get_portal_notices(text, text) to anon, authenticated;

drop policy if exists "Admins can insert tournament notices" on public.tournament_notices;
create policy "Admins can insert tournament notices" on public.tournament_notices
  for insert with check (public.is_tournament_admin(tournament_id));

drop policy if exists "Admins can delete tournament notices" on public.tournament_notices;
create policy "Admins can delete tournament notices" on public.tournament_notices
  for delete using (public.is_tournament_admin(tournament_id));

-- 3. Web Push subscriptions linked to a tournament player (admin-only RLS; player mutations via RPC)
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
drop policy if exists "Anyone can insert push subscriptions" on public.push_subscriptions;
drop policy if exists "Anyone can update push subscriptions" on public.push_subscriptions;
drop policy if exists "Anyone can delete push subscriptions" on public.push_subscriptions;

drop policy if exists "Admins can view push subscriptions" on public.push_subscriptions;
create policy "Admins can view push subscriptions" on public.push_subscriptions
  for select using (public.is_tournament_admin(tournament_id));

drop policy if exists "Admins can delete push subscriptions" on public.push_subscriptions;
create policy "Admins can delete push subscriptions" on public.push_subscriptions
  for delete using (public.is_tournament_admin(tournament_id));

-- Security-definer RPCs for token-authenticated push subscription upsert & deletion
create or replace function public.upsert_push_subscription(
  p_portal_token text,
  p_endpoint text,
  p_p256dh text,
  p_auth text,
  p_user_agent text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_player_id uuid;
  v_tournament_id uuid;
begin
  if p_portal_token is null or btrim(p_portal_token) = '' then
    raise exception 'Invalid portal token';
  end if;

  select ppt.player_id, ppt.tournament_id
  into v_player_id, v_tournament_id
  from public.player_portal_tokens ppt
  where ppt.token = p_portal_token
  limit 1;

  if v_player_id is null then
    raise exception 'Portal token not found';
  end if;

  insert into public.push_subscriptions (
    tournament_id,
    player_id,
    endpoint,
    p256dh,
    auth,
    user_agent
  )
  values (
    v_tournament_id,
    v_player_id,
    p_endpoint,
    p_p256dh,
    p_auth,
    p_user_agent
  )
  on conflict (player_id, endpoint) do update set
    p256dh = excluded.p256dh,
    auth = excluded.auth,
    user_agent = coalesce(excluded.user_agent, public.push_subscriptions.user_agent);
end;
$$;

revoke all on function public.upsert_push_subscription(text, text, text, text, text) from public;
grant execute on function public.upsert_push_subscription(text, text, text, text, text) to anon, authenticated;

create or replace function public.delete_push_subscription(
  p_portal_token text,
  p_endpoint text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_player_id uuid;
begin
  if p_portal_token is null or btrim(p_portal_token) = '' then
    raise exception 'Invalid portal token';
  end if;

  select ppt.player_id
  into v_player_id
  from public.player_portal_tokens ppt
  where ppt.token = p_portal_token
  limit 1;

  if v_player_id is null then
    raise exception 'Portal token not found';
  end if;

  delete from public.push_subscriptions
  where player_id = v_player_id
    and endpoint = p_endpoint;
end;
$$;

revoke all on function public.delete_push_subscription(text, text) from public;
grant execute on function public.delete_push_subscription(text, text) to anon, authenticated;

do $$ begin alter publication supabase_realtime add table public.tournament_notices; exception when duplicate_object then null; end $$;
