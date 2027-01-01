type Props = { minutes: number | null; onSave: (minutes: number | null) => void; label: string; disabled?: boolean }

export default function DurationInput({ minutes, onSave, label, disabled = false }: Props) {
  const commit = (box: HTMLElement) => {
    const [h, m] = Array.from(box.querySelectorAll('input'), i => i.value)
    const total = h === '' && m === '' ? null : Math.max(0, Math.round(Number(h) * 60 + Number(m)))
    if (total !== minutes) onSave(total)
  }
  return (
    <span className="duration" key={String(minutes)} onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) commit(e.currentTarget) }}
      onKeyDown={e => { if (e.key === 'Enter') commit(e.currentTarget) }}>
      <input type="number" min={0} max={24} aria-label={`${label} hours`} disabled={disabled} defaultValue={minutes === null ? '' : Math.floor(minutes / 60)} /> hr
      <input type="number" min={0} max={59} aria-label={`${label} minutes`} disabled={disabled} defaultValue={minutes === null ? '' : minutes % 60} /> min
    </span>
  )
}
