create table if not exists public.habits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid()
    references auth.users (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 80),
  type text not null check (type in ('check', 'duration', 'time', 'count')),
  goal_rule text not null check (goal_rule in ('min', 'max')),
  goal_value integer not null check (goal_value >= 0),
  repeat_days integer[] not null,
  start_date date not null,
  archived boolean not null default false,
  sort_order integer not null default 0
);

-- Add and backfill sort_order only when upgrading an older table.
do $$
declare
  needs_sort_order_backfill boolean;
begin
  select not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'habits'
      and column_name = 'sort_order'
  )
  into needs_sort_order_backfill;

  alter table public.habits
    add column if not exists sort_order integer not null default 0;

  if needs_sort_order_backfill then
    with ranked as (
      select
        id,
        row_number() over (partition by user_id order by name, id) - 1 as new_sort_order
      from public.habits
    )
    update public.habits h
    set sort_order = ranked.new_sort_order
    from ranked
    where h.id = ranked.id;
  end if;
end
$$;

create table if not exists public.habit_logs (
  habit_id uuid not null
    references public.habits (id) on delete cascade,
  user_id uuid not null default auth.uid()
    references auth.users (id) on delete cascade,
  log_date date not null,
  value integer not null check (value >= 0),
  primary key (habit_id, log_date)
);

alter table public.habits enable row level security;
alter table public.habit_logs enable row level security;

drop policy if exists own_habits on public.habits;
create policy own_habits
  on public.habits
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists own_logs on public.habit_logs;
create policy own_logs
  on public.habit_logs
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1
      from public.habits h
      where h.id = habit_id
        and h.user_id = (select auth.uid())
    )
  );

grant select, insert, update, delete
  on public.habits, public.habit_logs
  to authenticated;

-- Helps the RLS ownership filters as these tables grow.
create index if not exists habits_user_id_idx
  on public.habits (user_id);

create index if not exists habit_logs_user_id_idx
  on public.habit_logs (user_id);

create or replace function public.lock_habit_type()
returns trigger
language plpgsql
as $$
begin
  if new.type is distinct from old.type
     and exists (
       select 1
       from public.habit_logs
       where habit_id = old.id
     ) then
    raise exception 'Value type cannot change once the habit has entries';
  end if;

  return new;
end;
$$;

drop trigger if exists habits_lock_type on public.habits;
create trigger habits_lock_type
  before update on public.habits
  for each row
  execute function public.lock_habit_type();

-- Publicly readable profile photos, writable only in the user's own folder.
insert into storage.buckets (id, name, public)
values ('avatars', 'avatars', true)
on conflict (id) do update set public = true;

drop policy if exists avatar_public_read on storage.objects;
create policy avatar_public_read
  on storage.objects
  for select
  using (bucket_id = 'avatars');

drop policy if exists avatar_owner_insert on storage.objects;
create policy avatar_owner_insert
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists avatar_owner_update on storage.objects;
create policy avatar_owner_update
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists avatar_owner_delete on storage.objects;
create policy avatar_owner_delete
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );