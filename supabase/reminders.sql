alter table public.habits
  add column if not exists reminder_time time;

create index if not exists habits_reminder_schedule_idx
  on public.habits (user_id, reminder_time)
  where reminder_time is not null and archived = false;

create table if not exists public.habit_reminder_subscriptions (
  endpoint text not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  p256dh text not null,
  auth text not null,
  timezone text not null default 'UTC',
  created_at timestamptz not null default now(),
  primary key (user_id, endpoint)
);

alter table public.habit_reminder_subscriptions enable row level security;

drop policy if exists own_habit_reminder_subscriptions on public.habit_reminder_subscriptions;
create policy own_habit_reminder_subscriptions
  on public.habit_reminder_subscriptions
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

grant select, insert, update, delete
  on public.habit_reminder_subscriptions
  to authenticated;

grant select, insert, update, delete
  on public.habit_reminder_subscriptions
  to service_role;

grant select
  on public.habits, public.habit_logs
  to service_role;

create table if not exists public.habit_reminder_deliveries (
  user_id uuid not null references auth.users (id) on delete cascade,
  habit_id uuid not null references public.habits (id) on delete cascade,
  reminder_date date not null,
  endpoint text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, habit_id, reminder_date, endpoint),
  foreign key (user_id, endpoint)
    references public.habit_reminder_subscriptions (user_id, endpoint)
    on delete cascade
);

alter table public.habit_reminder_deliveries enable row level security;
revoke all on public.habit_reminder_deliveries from public, anon, authenticated;
grant select, insert, update, delete
  on public.habit_reminder_deliveries
  to service_role;
