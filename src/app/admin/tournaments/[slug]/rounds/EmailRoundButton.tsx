'use client'

import { useState, useTransition } from 'react'
import { AEST_TZ } from '@/lib/time'
import { sendRoundEmail } from './email-actions'

export default function EmailRoundButton({ roundId, roundName, locksAt, ready }: {
  roundId: string; roundName: string; locksAt: string; ready: boolean
}) {
  const [pending, start] = useTransition()
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null)
  const lock = new Date(locksAt).toLocaleString('en-AU', { timeZone: AEST_TZ, weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
  return (
    <span className="flex items-center gap-2">
      {note && <span role={note.ok ? 'status' : 'alert'} className="text-xs" style={{ color: note.ok ? 'var(--olive)' : 'var(--down)' }}>{note.text}</span>}
      <button
        type="button" disabled={pending || !ready} title={ready ? undefined : 'Email isn’t set up yet'}
        className="font-medium text-[var(--blue)] disabled:opacity-40"
        onClick={() => {
          if (!window.confirm(`Email everyone, in every company, that ${roundName} is open? It will say picks lock ${lock} AEST. Anyone already emailed about this round is skipped.`)) return
          start(async () => {
            const r = await sendRoundEmail(roundId)
            setNote(r.error
              ? { ok: false, text: `${r.sent ? `${r.sent} sent, then: ` : ''}${r.error}` }
              : { ok: true, text: r.sent ? `Sent to ${r.sent}.` : 'Everyone has already had this one.' })
          })
        }}
      >
        {pending ? 'Sending…' : 'Email: tips open'}
      </button>
    </span>
  )
}
