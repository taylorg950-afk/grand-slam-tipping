'use client'

import { useState, useTransition } from 'react'
import { setReminders } from './actions'

export default function ReminderToggle({ on: initial }: { on: boolean }) {
  const [on, setOn] = useState(initial)
  const [pending, start] = useTransition()
  const [error, setError] = useState('')
  return (
    <div className="mt-8 border-t border-[var(--rule)] pt-6">
      <label className="flex min-h-[44px] cursor-pointer items-center gap-3 text-[15px]">
        <input
          type="checkbox" className="size-5 accent-[var(--brick)]" checked={on} disabled={pending}
          onChange={e => {
            const next = e.target.checked
            setOn(next); setError('')
            start(async () => {
              const res = await setReminders(next)
              if (res.error) { setOn(!next); setError(res.error) }
            })
          }}
        />
        Email me when a round opens for tips
      </label>
      {error && <p role="alert" className="m-0 text-[13px] text-[var(--down)]">{error}</p>}
    </div>
  )
}
