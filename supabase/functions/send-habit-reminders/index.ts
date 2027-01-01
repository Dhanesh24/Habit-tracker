import { createClient } from 'npm:@supabase/supabase-js@2'
import webpush from 'npm:web-push@3.6.7'

type Habit = {
  id: string
  user_id: string
  name: string
  type: 'check' | 'duration' | 'time' | 'count'
  goal_rule: 'min' | 'max'
  goal_value: number
  repeat_days: number[]
  start_date: string
  reminder_time: string
}

type ReminderSubscription = {
  endpoint: string
  user_id: string
  p256dh: string
  auth: string
  timezone: string
}

const requiredSecret = (key: string) => {
  const value = Deno.env.get(key)
  if (!value) throw new Error(`Missing required function secret: ${key}`)
  return value
}

const getLocalSchedule = (timezone: string) => {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date())
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find(item => item.type === type)?.value
  const year = part('year')
  const month = part('month')
  const day = part('day')
  const weekday = part('weekday')
  const hour = part('hour')
  const minute = part('minute')
  const weekdayIndex: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }
  if (!year || !month || !day || !weekday || !hour || !minute || weekdayIndex[weekday] === undefined) {
    throw new Error(`Could not calculate the local reminder time for timezone "${timezone}".`)
  }
  return {
    date: `${year}-${month}-${day}`,
    weekday: weekdayIndex[weekday],
    time: `${hour}:${minute}`,
  }
}

const habitIsMet = (habit: Habit, value: number | undefined) => {
  if (value === undefined) return false
  if (habit.type === 'check') return value === 1
  return habit.goal_rule === 'max' ? value <= habit.goal_value : value >= habit.goal_value
}

Deno.serve(async request => {
  if (request.method !== 'POST') return new Response('Method not allowed', { status: 405 })

  try {
    const cronSecret = requiredSecret('REMINDER_CRON_SECRET')
    if (request.headers.get('x-reminder-cron-secret') !== cronSecret) {
      return new Response('Unauthorized', { status: 401 })
    }

    const supabaseUrl = requiredSecret('SUPABASE_URL')
    const serviceRoleKey = requiredSecret('SUPABASE_SERVICE_ROLE_KEY')
    webpush.setVapidDetails(
      requiredSecret('VAPID_SUBJECT'),
      requiredSecret('VAPID_PUBLIC_KEY'),
      requiredSecret('VAPID_PRIVATE_KEY'),
    )
    const supabase = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } })
    const { data: subscriptions, error: subscriptionsError } = await supabase
      .from('habit_reminder_subscriptions')
      .select('endpoint, user_id, p256dh, auth, timezone')
    if (subscriptionsError) throw subscriptionsError

    let sent = 0
    let failures = 0
    for (const subscription of (subscriptions ?? []) as ReminderSubscription[]) {
      let schedule: ReturnType<typeof getLocalSchedule>
      try {
        schedule = getLocalSchedule(subscription.timezone)
      } catch (error) {
        console.error(`Invalid timezone for reminder subscription ${subscription.endpoint}:`, error)
        failures += 1
        continue
      }

      const { data: habits, error: habitsError } = await supabase
        .from('habits')
        .select('id, user_id, name, type, goal_rule, goal_value, repeat_days, start_date, reminder_time')
        .eq('user_id', subscription.user_id)
        .eq('archived', false)
        .not('reminder_time', 'is', null)
        .eq('reminder_time', `${schedule.time}:00`)
        .lte('start_date', schedule.date)
      if (habitsError) throw habitsError

      const dueHabits = ((habits ?? []) as Habit[]).filter(habit => habit.repeat_days.includes(schedule.weekday))
      if (!dueHabits.length) continue

      const { data: logs, error: logsError } = await supabase
        .from('habit_logs')
        .select('habit_id, value')
        .eq('user_id', subscription.user_id)
        .eq('log_date', schedule.date)
        .in('habit_id', dueHabits.map(habit => habit.id))
      if (logsError) throw logsError
      const values = new Map((logs ?? []).map(log => [log.habit_id, log.value]))

      for (const habit of dueHabits) {
        if (habitIsMet(habit, values.get(habit.id))) continue

        const { data: claim, error: claimError } = await supabase
          .from('habit_reminder_deliveries')
          .upsert({
            user_id: subscription.user_id,
            habit_id: habit.id,
            reminder_date: schedule.date,
            endpoint: subscription.endpoint,
          }, {
            onConflict: 'user_id,habit_id,reminder_date,endpoint',
            ignoreDuplicates: true,
          })
          .select('endpoint')
          .maybeSingle()
        if (claimError) throw claimError
        if (!claim) continue

        try {
          await webpush.sendNotification({
            endpoint: subscription.endpoint,
            keys: { p256dh: subscription.p256dh, auth: subscription.auth },
          }, JSON.stringify({
            title: 'Habit reminder',
            body: `Time for ${habit.name}.`,
            tag: `habit-${habit.id}-${schedule.date}`,
            url: '/',
          }))
          sent += 1
        } catch (error) {
          failures += 1
          const statusCode = (error as { statusCode?: number }).statusCode
          if (statusCode === 404 || statusCode === 410) {
            const { error: deleteError } = await supabase
              .from('habit_reminder_subscriptions')
              .delete()
              .eq('user_id', subscription.user_id)
              .eq('endpoint', subscription.endpoint)
            if (deleteError) console.error('Could not remove expired push subscription:', deleteError)
          }
          const { error: claimDeleteError } = await supabase
            .from('habit_reminder_deliveries')
            .delete()
            .eq('user_id', subscription.user_id)
            .eq('habit_id', habit.id)
            .eq('reminder_date', schedule.date)
            .eq('endpoint', subscription.endpoint)
          if (claimDeleteError) console.error('Could not release reminder delivery claim:', claimDeleteError)
          console.error(`Could not send reminder for habit ${habit.id}:`, error)
        }
      }
    }

    console.info('Habit reminder run completed', { sent, failures })
    return Response.json({ sent, failures })
  } catch (error) {
    console.error('Habit reminder job failed:', error)
    return Response.json({ error: error instanceof Error ? error.message : String(error) }, { status: 500 })
  }
})
