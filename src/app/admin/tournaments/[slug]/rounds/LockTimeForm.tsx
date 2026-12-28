'use client'

import { useState, useTransition } from 'react'
import { setLockTime } from './time-actions'

/** UTC ISO string → the AEST value a datetime-local input wants. */
const toAest = (iso: string) => new Date(new Date(iso).getTime() + 10 * 3_600_000).toISOString().slice(0, 16)

export default function LockTimeForm({ target, slug, current, label, count }: {
  target: { matchId: string } | { roundId: string }
  slug: string
  current: string
  label: string
  /** Set for a whole round, so the confirmation can say how many matches it covers. */
  count?: number
}) {
  const [value, setValue] = useState(toAest(current))
  const [pending, start] = useTransition()
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null)
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--ink-3)]">
      <label className="flex items-center gap-2">
        {label}
        <input
          type="datetime-local" value={value} onChange={e => { setValue(e.target.value); setNote(null) }}
          className="rounded-md border border-[var(--rule)] px-2 py-1 text-xs text-[var(--ink-2)]"
        />
      </label>
      <span>AEST</span>
      <button
        type="button" disabled={pending || (count === undefined && value === toAest(current))}
        className="rounded-md border border-[var(--rule)] px-2.5 py-1 font-medium text-[var(--ink-2)] hover:border-[var(--ink-3)] disabled:opacity-40"
        onClick={() => {
          if (new Date(`${value}:00+10:00`) <= new Date() && !window.confirm('That time has passed, so picks will lock straight away. Go ahead?')) return
          start(async () => {
            const res = await setLockTime(target, value, slug)
            setNote(res.error ? { ok: false, text: res.error } : { ok: true, text: `Saved for ${res.updated} ${res.updated === 1 ? 'match' : 'matches'}.` })
          })
        }}
      >
        {pending ? 'Saving…' : count === undefined ? 'Save time' : `Set for all ${count}`}
      </button>
      {note && <span role={note.ok ? 'status' : 'alert'} style={{ color: note.ok ? 'var(--olive)' : 'var(--down)' }}>{note.text}</span>}
    </div>
  )
}
