import { useEffect, useRef, useState } from 'react'
import type { PageProps } from '../App'
import { supabase } from '../lib/supabase'
import { enableReminderNotifications } from '../lib/reminders'
import DurationInput from '../../DurationInput'
import { dateKey, fromClock, toClock, type Habit } from '../lib/habits'

const createBlankHabit = (): Omit<Habit, 'id'> => ({ name: '', type: 'check', sleep_role: null, goal_rule: 'min', goal_value: 1, repeat_days: [0, 1, 2, 3, 4, 5, 6], start_date: dateKey(new Date()), archived: false, sort_order: 0, reminder_time: null })

export default function Habits({ habits, logs, reload, setError }: PageProps) {
  const [form, setForm] = useState<Omit<Habit, 'id'> & { id?: string }>(createBlankHabit())
  const [reordering, setReordering] = useState(false)
  const [displayHabits, setDisplayHabits] = useState<Habit[]>(habits)
  const [draggingId, setDraggingId] = useState<string | null>(null)
  const dragOrderRef = useRef<Habit[]>(habits)
  const isTypeLocked = !!form.id && Object.keys(logs).some(logKey => logKey.startsWith(form.id + '|'))
  const isTimeHabit = form.type === 'time'

  useEffect(() => {
    if (!draggingId) {
      setDisplayHabits(habits)
      dragOrderRef.current = habits
    }
  }, [habits, draggingId])

  const writeHabitRequest = async (request: PromiseLike<{ error: { message: string } | null }>) => {
    const { error } = await request
    if (error) { setError(error.message); return false }
    await reload(); return true
  }
  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!form.name.trim() || !form.repeat_days.length) return setError('Enter a name and choose at least one day.')
    const { id, ...habitValues } = form
    const habitRecord = { ...habitValues, name: form.name.trim(), goal_value: form.type === 'check' ? 1 : form.goal_value, sort_order: id ? form.sort_order : habits.length }
    if (await writeHabitRequest(id ? supabase.from('habits').update(habitRecord).eq('id', id) : supabase.from('habits').insert(habitRecord))) setForm(createBlankHabit())
  }

  const persistHabitOrder = async (orderedHabits: Habit[]) => {
    setReordering(true)
    try {
      const updateResults = await Promise.all(orderedHabits.map((habit, sortOrder) =>
        supabase.from('habits').update({ sort_order: sortOrder }).eq('id', habit.id)
      ))
      const failedUpdate = updateResults.find(updateResult => updateResult.error)
      if (failedUpdate?.error) setError(failedUpdate.error.message)
      await reload()
    } catch (error) {
      setError(error instanceof Error ? error.message : String(error))
    } finally {
      setReordering(false)
    }
  }

  const startDrag = (event: React.PointerEvent<HTMLButtonElement>, habitId: string) => {
    if (reordering) return
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    const currentHabits = [...displayHabits]
    dragOrderRef.current = currentHabits
    setDraggingId(habitId)
  }

  const dragOver = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (!draggingId) return
    const targetRow = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('[data-habit-id]')
    const targetId = targetRow?.dataset.habitId
    if (!targetId || targetId === draggingId) return

    const fromIndex = dragOrderRef.current.findIndex(habit => habit.id === draggingId)
    const toIndex = dragOrderRef.current.findIndex(habit => habit.id === targetId)
    if (fromIndex < 0 || toIndex < 0) return

    const reordered = [...dragOrderRef.current]
    const [movedHabit] = reordered.splice(fromIndex, 1)
    reordered.splice(toIndex, 0, movedHabit)
    dragOrderRef.current = reordered
    setDisplayHabits(reordered)
  }

  const endDrag = async (event: React.PointerEvent<HTMLButtonElement>) => {
    if (!draggingId) return
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
    setDraggingId(null)
    await persistHabitOrder(dragOrderRef.current)
  }

  const cancelDrag = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (!draggingId) return
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
    setDraggingId(null)
    setDisplayHabits(habits)
    dragOrderRef.current = habits
  }

  return (
    <>
      <header><h1>Habits</h1><button className="primary" onClick={() => setForm(createBlankHabit())}>+ Add habit</button></header>
      <div className="split row g-3">
        <div className="habit-list-column col-12 col-md-6">
          <div className="card">
            {displayHabits.map(habit => (
              <div className={`habit-row${draggingId === habit.id ? ' is-dragging' : ''}`} data-habit-id={habit.id} key={habit.id}>
                <button
                  type="button"
                  className="drag-handle"
                  disabled={reordering}
                  aria-label={`Drag ${habit.name} to reorder`}
                  onPointerDown={event => startDrag(event, habit.id)}
                  onPointerMove={dragOver}
                  onPointerUp={endDrag}
                  onPointerCancel={cancelDrag}
                >⠿</button>
                <b className="grow">{habit.name}{habit.archived && ' (archived)'}</b>
                <button onClick={() => setForm(habit)}>Edit</button>
                <button onClick={() => writeHabitRequest(supabase.from('habits').update({ archived: !habit.archived }).eq('id', habit.id))}>{habit.archived ? 'Restore' : 'Archive'}</button>
              </div>
            ))}
            {!habits.length && <p>No habits yet.</p>}
          </div>
        </div>
        <div className="habit-form-column col-12 col-md-6">
          <form className="card" onSubmit={submit}>
            <h2>{form.id ? 'Edit habit' : 'New habit'}</h2>
          <label>Name<input required maxLength={80} value={form.name} onChange={event => setForm({ ...form, name: event.target.value })} /></label>
          <label>Value type
            <select disabled={isTypeLocked} value={form.type} onChange={event => { const selectedType = event.target.value as Habit['type']; setForm({ ...form, type: selectedType, sleep_role: selectedType === 'time' ? form.sleep_role : null, goal_value: selectedType === 'duration' ? 60 : selectedType === 'time' ? 390 : 1 }) }}>
              <option value="check">Checkbox</option><option value="duration">Duration (hours:minutes)</option><option value="time">Time of day</option><option value="count">Count</option>
            </select>
          </label>
          {isTimeHabit && <label>Sleep role
            <select value={form.sleep_role ?? ''} onChange={event => setForm({ ...form, sleep_role: event.target.value ? event.target.value as 'bed' | 'wake' : null })}>
              <option value="">Not used for sleep</option><option value="bed">Going to bed</option><option value="wake">Wake-up time</option>
            </select>
          </label>}
          {form.type !== 'check' && <>
            <label>Goal rule<select value={form.goal_rule} onChange={event => setForm({ ...form, goal_rule: event.target.value as Habit['goal_rule'] })}><option value="min">At least</option><option value="max">At most / before</option></select></label>
            {form.type === 'duration' ? <div className="field">Goal<DurationInput label="Goal" minutes={form.goal_value} onSave={durationMinutes => setForm(currentForm => ({ ...currentForm, goal_value: durationMinutes ?? 0 }))} /></div> : <label>Goal<input required type={isTimeHabit ? 'time' : 'number'} min={0} value={isTimeHabit ? toClock(form.goal_value) : form.goal_value}
              onChange={event => event.target.value && setForm({ ...form, goal_value: isTimeHabit ? fromClock(event.target.value) : Math.round(Number(event.target.value)) })} /></label>}
          </>}
          <fieldset><legend>Repeat on</legend>
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((weekday, weekdayIndex) => (
              <button type="button" key={weekday} aria-pressed={form.repeat_days.includes(weekdayIndex)} className={form.repeat_days.includes(weekdayIndex) ? 'primary' : ''}
                onClick={() => setForm({ ...form, repeat_days: form.repeat_days.includes(weekdayIndex) ? form.repeat_days.filter(dayIndex => dayIndex !== weekdayIndex) : [...form.repeat_days, weekdayIndex] })}>{weekday}</button>
            ))}
          </fieldset>
          <label>Start date<input type="date" required value={form.start_date} onChange={event => setForm({ ...form, start_date: event.target.value })} /></label>
          <label className="reminder-toggle">
            <input type="checkbox" checked={!!form.reminder_time} onChange={event => {
              if (!event.target.checked) {
                setForm({ ...form, reminder_time: null })
                return
              }
              void enableReminderNotifications()
                .then(() => setForm(currentForm => ({ ...currentForm, reminder_time: currentForm.reminder_time ?? '09:00' })))
                .catch(error => setError(error instanceof Error ? error.message : String(error)))
            }} />
            Remind me on repeat days
          </label>
          {form.reminder_time && <label>Reminder time<input type="time" required value={form.reminder_time} onChange={event => setForm({ ...form, reminder_time: event.target.value })} /></label>}
            <button className="primary">{form.id ? 'Save changes' : 'Add habit'}</button>
          </form>
        </div>
      </div>
    </>
  )
}
