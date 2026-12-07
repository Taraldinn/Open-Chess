-- Swiss-Manager / FIDE Arbiter Parity:
-- 1. Half-point and zero-point byes in game_result enum
-- 2. FIDE player metadata (FIDE ID, title, federation, birth year)

alter type public.game_result add value if not exists 'half_point_bye';
alter type public.game_result add value if not exists 'zero_point_bye';

alter table public.players
  add column if not exists fide_id text,
  add column if not exists title text,
  add column if not exists federation text,
  add column if not exists birth_year int;
