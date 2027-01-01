export type Habit = { id: string; name: string; type: 'check' | 'duration' | 'time' | 'count'; sleep_role?: 'bed' | 'wake' | null; goal_rule: 'min' | 'max'; goal_value: number; repeat_days: number[]; start_date: string; archived: boolean; sort_order: number; reminder_time?: string | null }
export type Logs = Record<string, number>
export const dateKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
export const logKey = (habit: Habit, date: string) => `${habit.id}|${date}`
export const isDue = (habit: Habit, date: string) => date >= habit.start_date && habit.repeat_days.includes(new Date(date + 'T00:00').getDay())
export const isMet = (habit: Habit, logs: Logs, date: string) => {
  const logValue = logs[logKey(habit, date)]
  if (logValue === undefined) return false
  if (habit.type === 'check') return logValue === 1
  return habit.goal_rule === 'max' ? logValue <= habit.goal_value : logValue >= habit.goal_value
}
export const toClock = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
export const fromClock = (clockValue: string) => {
  const [hours, minutes] = clockValue.split(':').map(Number)
  return hours * 60 + minutes
}
