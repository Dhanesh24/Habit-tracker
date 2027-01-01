import { useCallback, useEffect, useState } from 'react'
import type { PageProps } from '../App'
import { supabase } from '../lib/supabase'
import DurationInput from '../../DurationInput'
import { dateKey, fromClock, isDue, isMet, logKey, toClock, type Habit } from '../lib/habits'

const offsetDate = (selectedDate: string, dayOffset: number) => {
  const shiftedDate = new Date(selectedDate + 'T00:00')
  shiftedDate.setDate(shiftedDate.getDate() + dayOffset)
  return dateKey(shiftedDate)
}

const toClock12Hour = (minutes: number) => {
  const hour = Math.floor(minutes / 60)
  const period = hour < 12 ? 'AM' : 'PM'
  return `${hour % 12 || 12}:${String(minutes % 60).padStart(2, '0')} ${period}`
}

export default function Today({ habits, logs, setLogs, setError }: PageProps) {
  const [date, setDate] = useState(dateKey(new Date()))
  const [savingKeys, setSavingKeys] = useState<Set<string>>(() => new Set())
  const [sleepLog, setSleepLog] = useState<{ date: string; minutes: number } | null>(null)
  const [sleepLoadError, setSleepLoadError] = useState(false)
  const [sleepRefresh, setSleepRefresh] = useState(0)
  const activeHabits = habits.filter(habit => !habit.archived)
  const dueHabits = activeHabits.filter(habit => isDue(habit, date))
  const completedHabitCount = dueHabits.filter(habit => isMet(habit, logs, date)).length
  const progressPercent = dueHabits.length
    ? Math.round((completedHabitCount * 100) / dueHabits.length)
    : 0
  const remainingHabitCount = dueHabits.length - completedHabitCount
  const completedProgressSegments = Math.ceil(progressPercent / 10)
  const formattedDate = new Date(date + 'T00:00').toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  })
  const compactDate = new Date(date + 'T00:00').toLocaleDateString('en-GB', {
    weekday: 'long',
    month: 'short',
  })
  const weekStart = offsetDate(date, -((new Date(date + 'T00:00').getDay() + 6) % 7))
  const weekDates = Array.from({ length: 7 }, (_, index) => offsetDate(weekStart, index))
  const todayDate = dateKey(new Date())
  const bedtimeHabit = habits.find(habit => habit.sleep_role === 'bed')
  const wakeUpHabit = habits.find(habit => habit.sleep_role === 'wake')
  const bedtimeMinutes = bedtimeHabit ? logs[logKey(bedtimeHabit, offsetDate(date, -1))] : undefined
  const wakeUpMinutes = wakeUpHabit ? logs[logKey(wakeUpHabit, date)] : undefined
  const lastSevenDays = Array.from({ length: 7 }, (_, dayOffsetFromStart) => {
    const day = new Date(date + 'T00:00')
    day.setDate(day.getDate() - 6 + dayOffsetFromStart)
    return dateKey(day)
  })

  useEffect(() => {
    let isCancelled = false
    setSleepLog(null)
    setSleepLoadError(false)
    const loadSleepLog = async () => {
      try {
        const { data: sleepLogData, error } = await supabase.from('sleep_logs').select('minutes').eq('sleep_date', date).maybeSingle()
        if (isCancelled) return
        if (error) {
          setSleepLoadError(true)
          return
        }
        setSleepLog(sleepLogData ? { date, minutes: sleepLogData.minutes } : null)
      } catch {
        if (!isCancelled) setSleepLoadError(true)
      }
    }
    void loadSleepLog()
    return () => { isCancelled = true }
  }, [date, sleepRefresh])
  const persistHabitLog = useCallback(async (habit: Habit, logDate: string, logValue: number | null) => {
    const habitLogKey = logKey(habit, logDate)
    const previousLogValue = logs[habitLogKey]
    setSavingKeys(currentSavingKeys => new Set(currentSavingKeys).add(habitLogKey))
    setLogs(currentLogs => {
      const updatedLogs = { ...currentLogs }
      if (logValue === null) delete updatedLogs[habitLogKey]
      else updatedLogs[habitLogKey] = logValue
      return updatedLogs
    })
    try {
      const logRequest = logValue === null
        ? supabase.from('habit_logs').delete().match({ habit_id: habit.id, log_date: logDate })
        : supabase.from('habit_logs').upsert({ habit_id: habit.id, log_date: logDate, value: logValue })
      const { error } = await logRequest
      if (error) {
        setError(error.message)
        setLogs(currentLogs => {
          const restoredLogs = { ...currentLogs }
          if (previousLogValue === undefined) delete restoredLogs[habitLogKey]
          else restoredLogs[habitLogKey] = previousLogValue
          return restoredLogs
        })
        return false
      }
      return true
    } catch (error) {
      setError(error instanceof Error ? error.message : String(error))
      setLogs(currentLogs => {
        const restoredLogs = { ...currentLogs }
        if (previousLogValue === undefined) delete restoredLogs[habitLogKey]
        else restoredLogs[habitLogKey] = previousLogValue
        return restoredLogs
      })
      return false
    } finally {
      setSavingKeys(currentSavingKeys => {
        const updatedSavingKeys = new Set(currentSavingKeys)
        updatedSavingKeys.delete(habitLogKey)
        return updatedSavingKeys
      })
    }
  }, [logs, setError, setLogs])

  const saveHabitValue = async (habit: Habit, logValue: number | null) => {
    if (await persistHabitLog(habit, date, logValue) && habit.sleep_role) {
      setSleepRefresh(previousRefreshCount => previousRefreshCount + 1)
    }
  }

  return (
    <>
      <header className="today-header">
        <h1><span className="today-date-desktop">{formattedDate}</span><span className="today-date-mobile">{compactDate}</span></h1>
        <input className="today-date-input" type="date" aria-label="Date" value={date} max={todayDate} onChange={event => event.target.value && setDate(event.target.value)} />
        <label className="today-mobile-date-picker" aria-label="Choose date">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="3.5" y="5" width="17" height="16" rx="2" />
            <path d="M7.5 3v4M16.5 3v4M3.5 9.5h17" />
          </svg>
          <input type="date" aria-label="Choose date" value={date} max={todayDate} onChange={event => event.target.value && setDate(event.target.value)} />
        </label>
      </header>
      <div className="today-week-picker" role="group" aria-label="Choose a day">
        {weekDates.map(day => {
          const dayDate = new Date(day + 'T00:00')
          return (
            <button
              type="button"
              key={day}
              className={`today-week-day${day === date ? ' is-selected' : ''}`}
              aria-pressed={day === date}
              disabled={day > todayDate}
              onClick={() => setDate(day)}
            >
              <strong>{dayDate.getDate()}</strong>
              <span>{dayDate.toLocaleDateString('en-GB', { weekday: 'short' })}</span>
            </button>
          )
        })}
      </div>
      <div className="today-stats stats row row-cols-1 row-cols-md-3 g-3">
        <div className="col">
          <section className="stat-card">
            <div className="stat-card-heading">Completed today</div>
            <div className="stat-card-value">
              <strong>{completedHabitCount}</strong>
              <span>of {dueHabits.length} habits</span>
            </div>
            <div className="stat-card-footer">
              <span>{dueHabits.length ? 'Remaining' : 'Status'}</span>
              <strong>{dueHabits.length ? `${remainingHabitCount} habits` : 'No habits due'}</strong>
            </div>
          </section>
        </div>
        <div className="col">
          <section className="stat-card">
            <div className="stat-card-heading">Daily progress</div>
            <div className="stat-card-value">
              <strong>{progressPercent}%</strong>
              <span>complete</span>
            </div>
            <div className="stat-progress-segments" role="progressbar" aria-label="Daily progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progressPercent}>
              {Array.from({ length: 10 }, (_, segmentIndex) => (
                <span key={segmentIndex} className={segmentIndex < completedProgressSegments ? 'is-complete' : ''} />
              ))}
            </div>
          </section>
        </div>
        <div className="col">
          <section className="sleep-card">
            <div className="sleep-title">Sleep</div>
            <div className="sleep-duration">
              <strong>{sleepLoadError ? 'Unavailable' : sleepLog?.date === date ? `${Math.floor(sleepLog.minutes / 60)}h ${sleepLog.minutes % 60}m` : '—'}</strong>
              <span>last night</span>
            </div>
            <div className="sleep-times">
              <span>Bedtime <b>{bedtimeMinutes === undefined ? '—' : toClock12Hour(bedtimeMinutes)}</b></span>
              <span>Wake-up <b>{wakeUpMinutes === undefined ? '—' : toClock12Hour(wakeUpMinutes)}</b></span>
            </div>
            {sleepLoadError
              ? <small className="sleep-note">Sleep data could not be loaded.</small>
              : <small className="sleep-note">{!bedtimeHabit ? 'Assign a bedtime role in Habits.' : bedtimeMinutes === undefined ? 'Bedtime needed from the previous day.' : !wakeUpHabit ? 'Assign a wake-up role in Habits.' : wakeUpMinutes === undefined ? 'Wake-up time needed for this day.' : sleepLog?.date === date ? '' : 'Sleep summary is not available yet.'}</small>}
          </section>
        </div>
      </div>
      <div className="today-habit-list card mt-4">
        {dueHabits.length === 0 && <p>No habits for this day. Add one on the Habits page.</p>}
        {dueHabits.map(habit => {
          const logValue = logs[logKey(habit, date)]
          const isSaving = savingKeys.has(logKey(habit, date))
          return (
            <div className={`habit-log-row${isSaving ? ' is-saving' : ''}`} key={habit.id}>
              <div className="grow"><b>{habit.name}</b><small>{habit.type === 'check' ? 'Checkbox' : `${habit.goal_rule === 'min' ? 'At least' : 'At most'} ${habit.type === 'count' ? habit.goal_value : habit.type === 'duration' ? `${Math.floor(habit.goal_value / 60)}hr ${habit.goal_value % 60}min` : toClock(habit.goal_value)}`}</small></div>
              <div className="week" aria-label="Last 7 days">{lastSevenDays.map(day => <i key={day} title={day} className={isMet(habit, logs, day) ? 'on' : ''} />)}</div>
              {habit.type === 'check'
                ? <button className={logValue ? 'primary' : ''} disabled={isSaving} aria-busy={isSaving} onClick={() => saveHabitValue(habit, logValue ? null : 1)}>{logValue ? 'Done' : 'Mark done'}</button>
                : habit.type === 'duration' ? <DurationInput key={date} label={habit.name} minutes={logValue ?? null} disabled={isSaving} onSave={minutes => saveHabitValue(habit, minutes)} />
                : <input key={`${date}-${logValue}`} aria-label={habit.name} type={habit.type === 'count' ? 'number' : 'time'} min={0} disabled={isSaving} aria-busy={isSaving} defaultValue={logValue === undefined ? '' : habit.type === 'count' ? logValue : toClock(logValue)}
                    onBlur={event => {
                      const enteredValue = event.target.value
                      const parsedValue = enteredValue === ''
                        ? null
                        : habit.type === 'count'
                          ? Math.max(0, Math.round(Number(enteredValue)))
                          : fromClock(enteredValue)
                      if (parsedValue !== (logValue ?? null)) saveHabitValue(habit, parsedValue)
                    }} />}
              {isSaving && <span className="save-indicator" role="status"><span className="save-spinner" aria-hidden="true" />Saving</span>}
            </div>
          )
        })}
      </div>
    </>
  )
}
