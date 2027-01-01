import { useState } from 'react'
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { PageProps } from '../App'
import { dateKey, isDue, isMet, logKey, toClock, type Habit } from '../lib/habits'

const formatDuration = (minutes: number) => `${Math.floor(minutes / 60)}h ${minutes % 60}m`

export default function Analysis({ habits, logs }: PageProps) {
  const [selectedHabitId, setSelectedHabitId] = useState('all')
  const [view, setView] = useState<'Month' | 'Range'>('Month')
  const [selectedMonth, setSelectedMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1))
  const [selectedDate, setSelectedDate] = useState(() => dateKey(new Date()))
  const today = dateKey(new Date())
  const [rangeStart, setRangeStart] = useState(() => dateKey(new Date(new Date().getFullYear(), new Date().getMonth(), 1)))
  const [rangeEnd, setRangeEnd] = useState(today)
  const displayedHabits = habits.filter(habit => selectedHabitId === 'all' ? !habit.archived : habit.id === selectedHabitId)
  const selectedHabit = selectedHabitId === 'all' ? undefined : habits.find(habit => habit.id === selectedHabitId)
  const getDaysInMonth = (monthIndex: number) => Array.from(
    { length: new Date(selectedMonth.getFullYear(), monthIndex + 1, 0).getDate() },
    (_, dayIndex) => dateKey(new Date(selectedMonth.getFullYear(), monthIndex, dayIndex + 1))
  )
  const getDatesInRange = (startDate: string, endDate: string) => {
    const datesInRange: string[] = []
    const currentDate = new Date(startDate + 'T00:00')
    const lastDate = new Date(endDate + 'T00:00')
    while (currentDate <= lastDate) {
      datesInRange.push(dateKey(currentDate))
      currentDate.setDate(currentDate.getDate() + 1)
    }
    return datesInRange
  }

  const createDailyChartData = (dates: string[]) => dates.map((date, dayIndex) => {
    const dueHabits = date <= today ? displayedHabits.filter(habit => isDue(habit, date)) : []
    const loggedValue = selectedHabit && date <= today && isDue(selectedHabit, date) ? logs[logKey(selectedHabit, date)] : undefined
    const chartValue = loggedValue === undefined
      ? null
      : selectedHabit?.type === 'duration' || selectedHabit?.type === 'time'
        ? loggedValue / 60
        : loggedValue
    return {
      date,
      day: dayIndex + 1,
      label: new Date(date + 'T00:00').toLocaleDateString('en', { month: 'short', day: 'numeric' }),
      progress: dueHabits.length ? Math.round((dueHabits.filter(habit => isMet(habit, logs, date)).length * 100) / dueHabits.length) : null,
      value: chartValue,
    }
  })
  const monthChartData = createDailyChartData(getDaysInMonth(selectedMonth.getMonth()))
  const rangeChartData = createDailyChartData(getDatesInRange(rangeStart, rangeEnd))
  const changeMonth = (monthOffset: number) => {
    const nextMonth = new Date(selectedMonth.getFullYear(), selectedMonth.getMonth() + monthOffset, 1)
    setSelectedMonth(nextMonth)
    setSelectedDate(dateKey(nextMonth))
  }
  const durationHabit = selectedHabit?.type === 'duration' ? selectedHabit : undefined
  const durationEntries = durationHabit
    ? monthChartData.flatMap(({ date }) => {
        if (date > today || !isDue(durationHabit, date)) return []
        const durationMinutes = logs[logKey(durationHabit, date)]
        return durationMinutes === undefined ? [] : [{ date, minutes: durationMinutes }]
      })
    : []
  const totalDurationMinutes = durationEntries.reduce((totalMinutes, entry) => totalMinutes + entry.minutes, 0)
  const averageDurationMinutes = durationEntries.length ? Math.round(totalDurationMinutes / durationEntries.length) : 0
  const highestDurationEntry = durationEntries.reduce<{ date: string; minutes: number } | undefined>(
    (highestEntry, entry) => !highestEntry || entry.minutes > highestEntry.minutes ? entry : highestEntry,
    undefined
  )
  const selectedDateEntry = durationEntries.find(entry => entry.date === selectedDate)
  const selectedDateLabel = new Date(selectedDate + 'T00:00').toLocaleDateString('en', { day: 'numeric', month: 'long' })
  const monthLabel = selectedMonth.toLocaleString('en', { month: 'long', year: 'numeric' })
  const formatHabitValue = (metricValue: number, habit: Habit) => {
    if (habit.type === 'duration') {
      const minutes = Math.round(metricValue * 60)
      return `${Math.floor(minutes / 60)} hr ${minutes % 60} min`
    }
    if (habit.type === 'time') return toClock(Math.round(metricValue * 60))
    if (habit.type === 'check') return metricValue === 1 ? 'Done' : 'Not done'
    return String(metricValue)
  }

  return (
    <>
      <header><h1>Analysis</h1>
        <label>Habit <select value={selectedHabitId} onChange={event => setSelectedHabitId(event.target.value)}><option value="all">All habits</option>{habits.map(habit => <option key={habit.id} value={habit.id}>{habit.name}</option>)}</select></label>
      </header>
      <div className="toolbar">
        <button className={view === 'Month' ? 'primary' : ''} onClick={() => setView('Month')}>Month</button>
        <button className={view === 'Range' ? 'primary' : ''} onClick={() => setView('Range')}>Custom range</button>
        {view === 'Month'
          ? <>
              <button aria-label="Previous" onClick={() => changeMonth(-1)}>‹</button>
              <b>{selectedMonth.toLocaleString('en', { month: 'long' })} {selectedMonth.getFullYear()}</b>
              <button aria-label="Next" onClick={() => changeMonth(1)}>›</button>
            </>
          : <>
              <label>From <input type="date" value={rangeStart} max={today} onChange={event => {
                if (!event.target.value) return
                setRangeStart(event.target.value)
                if (event.target.value > rangeEnd) setRangeEnd(event.target.value)
              }} /></label>
              <label>To <input type="date" value={rangeEnd} min={rangeStart} max={today} onChange={event => event.target.value && setRangeEnd(event.target.value)} /></label>
            </>}
      </div>
      {view === 'Month' && durationHabit && (
        <section className="duration-summary" aria-label="Monthly duration summary">
          <div className="row g-0">
            <div className="col-12 col-sm-6 col-md-4 duration-stat duration-stat-total">
              <span>Total hours, {monthLabel}</span>
              <strong>{formatDuration(totalDurationMinutes)}</strong>
            </div>
            <div className="col-12 col-sm-6 col-md duration-stat">
              <span>Daily average</span>
              <strong>{durationEntries.length ? formatDuration(averageDurationMinutes) : '—'}</strong>
              <small>Over {durationEntries.length} logged {durationEntries.length === 1 ? 'day' : 'days'}</small>
            </div>
            <div className="col-12 col-sm-6 col-md duration-stat">
              <span>Highest day</span>
              <strong>{highestDurationEntry ? formatDuration(highestDurationEntry.minutes) : '—'}</strong>
              <small>{highestDurationEntry ? new Date(highestDurationEntry.date + 'T00:00').toLocaleDateString('en', { day: 'numeric', month: 'long' }) : 'No logged days'}</small>
            </div>
            <div className="col-12 col-sm-6 col-md duration-stat">
              <span>{selectedDateLabel}</span>
              <strong>{selectedDateEntry ? formatDuration(selectedDateEntry.minutes) : '—'}</strong>
              <small>Selected date</small>
            </div>
          </div>
        </section>
      )}
      {view === 'Month' ? (
        <div className="split row g-3">
          <div className="col-12 col-md-6">
            <div className="card"><h2>{selectedHabit ? `Daily ${selectedHabit.type === 'duration' ? 'duration' : selectedHabit.type === 'time' ? 'time' : selectedHabit.type === 'count' ? 'count' : 'completion'}${selectedHabit.type === 'duration' ? ' (hours)' : selectedHabit.type === 'count' ? '' : selectedHabit.type === 'check' ? '' : ' (24-hour clock)'}` : 'Daily progress (%)'}</h2>
              <ResponsiveContainer width="100%" height={280}>
                <BarChart data={monthChartData}>
                  <CartesianGrid vertical={false} /><XAxis dataKey="day" />
                  <YAxis domain={selectedHabit ? [0, 'auto'] : [0, 100]} allowDecimals={!!selectedHabit && selectedHabit.type === 'duration'} width={48}
                    tickFormatter={selectedHabit?.type === 'time' ? axisValue => toClock(Math.round(Number(axisValue) * 60)) : undefined} />
                  <Tooltip formatter={metricValue => selectedHabit ? formatHabitValue(Number(metricValue), selectedHabit) : `${metricValue}%`} />
                  <Bar dataKey={selectedHabit ? 'value' : 'progress'} fill="#1D4ED8" radius={3} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
          <div className="col-12 col-md-6">
            <div className="card calendar">
              {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((weekday, weekdayIndex) => <b key={weekdayIndex}>{weekday}</b>)}
              {Array.from({ length: selectedMonth.getDay() }, (_, leadingBlankIndex) => <span key={`blank-${leadingBlankIndex}`} />)}
              {monthChartData.map(({ day, date, progress }) => (
                <button
                  type="button"
                  key={day}
                  disabled={date > today}
                  aria-pressed={selectedDate === date}
                  aria-label={`${new Date(date + 'T00:00').toLocaleDateString('en', { day: 'numeric', month: 'long' })}${progress === null ? '' : `, ${progress}% complete`}`}
                  onClick={() => setSelectedDate(date)}
                  className={`${progress === null ? '' : progress >= 80 ? 'high' : progress > 0 ? 'mid' : 'low'}${selectedDate === date ? ' is-selected' : ''}`}
                >
                  {day}<small>{progress === null ? '' : progress + '%'}</small>
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <div className="card"><h2>{selectedHabit ? `Daily ${selectedHabit.type === 'duration' ? 'duration' : selectedHabit.type === 'time' ? 'time' : selectedHabit.type === 'count' ? 'count' : 'completion'}${selectedHabit.type === 'duration' ? ' (hours)' : selectedHabit.type === 'count' ? '' : selectedHabit.type === 'check' ? '' : ' (24-hour clock)'}` : 'Daily progress (%)'}</h2>
          <ResponsiveContainer width="100%" height={340}>
            <LineChart data={rangeChartData}>
              <CartesianGrid vertical={false} /><XAxis dataKey="label" interval="preserveStartEnd" />
              <YAxis domain={selectedHabit ? [0, 'auto'] : [0, 100]} allowDecimals={!!selectedHabit && selectedHabit.type === 'duration'} width={48}
                tickFormatter={selectedHabit?.type === 'time' ? axisValue => toClock(Math.round(Number(axisValue) * 60)) : undefined} />
              <Tooltip formatter={metricValue => selectedHabit ? formatHabitValue(Number(metricValue), selectedHabit) : `${metricValue}%`} />
              <Line dataKey={selectedHabit ? 'value' : 'progress'} name={selectedHabit?.name ?? 'Progress'} stroke="#1D4ED8" strokeWidth={2} dot={false} activeDot />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </>
  )
}
