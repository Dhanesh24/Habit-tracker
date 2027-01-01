alter table public.habits
  add column if not exists sleep_role text;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.habits'::regclass
      and conname = 'habits_sleep_role_check'
  ) then
    alter table public.habits
      add constraint habits_sleep_role_check
      check (sleep_role is null or (sleep_role in ('bed', 'wake') and type = 'time'));
  end if;
end
$$;

create unique index if not exists habits_user_sleep_role_idx
  on public.habits (user_id, sleep_role)
  where sleep_role is not null;

create table if not exists public.sleep_logs (
  user_id uuid not null references auth.users (id) on delete cascade,
  sleep_date date not null,
  minutes integer not null check (minutes between 0 and 1439),
  primary key (user_id, sleep_date)
);

alter table public.sleep_logs enable row level security;

drop policy if exists own_sleep_logs on public.sleep_logs;
create policy own_sleep_logs
  on public.sleep_logs
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

revoke all on public.sleep_logs from public, anon, authenticated;
grant select on public.sleep_logs to authenticated;

create or replace function public.refresh_sleep_log(p_user_id uuid, p_sleep_date date)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_bedtime integer;
  v_wakeup integer;
begin
  select l.value
  into v_bedtime
  from public.habits h
  join public.habit_logs l
    on l.habit_id = h.id
   and l.user_id = h.user_id
  where h.user_id = p_user_id
    and h.sleep_role = 'bed'
    and h.type = 'time'
    and l.log_date = p_sleep_date - 1;

  select l.value
  into v_wakeup
  from public.habits h
  join public.habit_logs l
    on l.habit_id = h.id
   and l.user_id = h.user_id
  where h.user_id = p_user_id
    and h.sleep_role = 'wake'
    and h.type = 'time'
    and l.log_date = p_sleep_date;

  if v_bedtime is not null and v_wakeup is not null then
    insert into public.sleep_logs (user_id, sleep_date, minutes)
    values (p_user_id, p_sleep_date, (v_wakeup - v_bedtime + 1440) % 1440)
    on conflict (user_id, sleep_date)
    do update set minutes = excluded.minutes;
  else
    delete from public.sleep_logs
    where user_id = p_user_id
      and sleep_date = p_sleep_date;
  end if;
end;
$function$;

create or replace function public.sync_sleep_log_from_habit_log()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if tg_op <> 'INSERT' then
    perform public.refresh_sleep_log(old.user_id, old.log_date);
    perform public.refresh_sleep_log(old.user_id, old.log_date + 1);
  end if;
  if tg_op <> 'DELETE' then
    perform public.refresh_sleep_log(new.user_id, new.log_date);
    perform public.refresh_sleep_log(new.user_id, new.log_date + 1);
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$function$;

create or replace function public.sync_sleep_log_from_habit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_log_date date;
begin
  if tg_op <> 'INSERT' then
    for v_log_date in
      select l.log_date
      from public.habit_logs l
      where l.habit_id = old.id
        and l.user_id = old.user_id
    loop
      perform public.refresh_sleep_log(old.user_id, v_log_date);
      perform public.refresh_sleep_log(old.user_id, v_log_date + 1);
    end loop;
  end if;

  if tg_op <> 'DELETE' then
    for v_log_date in
      select l.log_date
      from public.habit_logs l
      where l.habit_id = new.id
        and l.user_id = new.user_id
    loop
      perform public.refresh_sleep_log(new.user_id, v_log_date);
      perform public.refresh_sleep_log(new.user_id, v_log_date + 1);
    end loop;
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$function$;

revoke execute on function public.refresh_sleep_log(uuid, date) from public, anon, authenticated;
revoke execute on function public.sync_sleep_log_from_habit_log() from public, anon, authenticated;
revoke execute on function public.sync_sleep_log_from_habit() from public, anon, authenticated;

drop trigger if exists habit_logs_sync_sleep_log on public.habit_logs;
create trigger habit_logs_sync_sleep_log
  after insert or update or delete on public.habit_logs
  for each row
  execute function public.sync_sleep_log_from_habit_log();

drop trigger if exists habits_sync_sleep_log on public.habits;
create trigger habits_sync_sleep_log
  after insert or delete or update of sleep_role, type, user_id on public.habits
  for each row
  execute function public.sync_sleep_log_from_habit();

do $$
declare
  v_row record;
begin
  for v_row in
    select distinct h.user_id,
      case when h.sleep_role = 'bed' then l.log_date + 1 else l.log_date end as sleep_date
    from public.habits h
    join public.habit_logs l
      on l.habit_id = h.id
     and l.user_id = h.user_id
    where h.sleep_role in ('bed', 'wake')
      and h.type = 'time'
  loop
    perform public.refresh_sleep_log(v_row.user_id, v_row.sleep_date);
  end loop;
end;
$$;
