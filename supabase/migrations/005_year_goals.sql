-- MainQuest Migration 005: Jahresziele mit Zähler
-- Einmal komplett im Supabase SQL Editor ausführen.

create table if not exists public.year_goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  year smallint not null,
  title text not null,
  emoji text not null default '🎯',
  unit text not null default 'Mal',
  color text not null default '#f5b942',
  target numeric not null check (target > 0),
  -- even = gleichmäßig, ramp = sanfter Start, none = kein Soll-Tempo
  pace text not null default 'even' check (pace in ('even', 'ramp', 'none')),
  starts_on date not null,
  ends_on date not null,
  reward text,
  created_at timestamptz not null default now(),
  check (ends_on > starts_on)
);

create table if not exists public.year_goal_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  goal_id uuid not null references public.year_goals on delete cascade,
  logged_on date not null default current_date,
  amount numeric not null check (amount > 0),
  created_at timestamptz not null default now()
);

create index if not exists year_goals_user_idx on public.year_goals (user_id, year);
create index if not exists year_goal_logs_goal_idx on public.year_goal_logs (goal_id, logged_on);

alter table public.year_goals enable row level security;
alter table public.year_goal_logs enable row level security;
drop policy if exists "own rows" on public.year_goals;
create policy "own rows" on public.year_goals for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "own rows" on public.year_goal_logs;
create policy "own rows" on public.year_goal_logs for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
grant select, insert, update, delete on public.year_goals, public.year_goal_logs to authenticated;

-- API-Schema neu laden, damit die App die Tabellen sofort sieht
notify pgrst, 'reload schema';
