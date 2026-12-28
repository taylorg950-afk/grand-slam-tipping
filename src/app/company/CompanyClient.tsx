'use client'

import { useActionState, useState, useTransition } from 'react'
import {
  updateSettings, setJoiningOpen, regenerateCode, setRole, removeMember, setPaid, setTeam,
  type ActionResult,
} from './actions'
import { PLACE_LABELS } from '@/lib/prize'
import { TeamField } from '@/components/company/TeamField'

/* ─── Invite ─────────────────────────────────────────────────────────── */

export function InviteBox({
  url, code, compName, isAdmin, joiningOpen,
}: { url: string; code: string; compName: string; isAdmin: boolean; joiningOpen: boolean }) {
  const [copied, setCopied] = useState<'link' | 'message' | null>(null)
  const [pending, start] = useTransition()
  const [error, setError] = useState('')

  const message =
    `🎾 You're invited to ${compName} — our grand slam tipping comp.\n` +
    `Tip every match, climb the leaderboard, and help us win the Company Cup.\n\n` +
    `Join here: ${url}\n(or use code ${code} at sign-up)`

  async function copy(text: string, what: 'link' | 'message') {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(what)
      setTimeout(() => setCopied(null), 1800)
    } catch {
      setError('Couldn’t reach the clipboard — select and copy it by hand.')
    }
  }

  function run(fn: () => Promise<ActionResult>, confirmText?: string) {
    if (confirmText && !window.confirm(confirmText)) return
    setError('')
    start(async () => {
      const res = await fn()
      if (res?.error) setError(res.error)
    })
  }

  return (
    <div>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          readOnly value={url} aria-label="Join link" onFocus={e => e.currentTarget.select()}
          className="block min-h-[48px] w-full min-w-0 rounded-[12px] px-3.5 font-mono text-[13px] text-[var(--ink)]"
          style={{ background: 'var(--paper-3)', border: '1px solid var(--rule)' }}
        />
        <button type="button" onClick={() => copy(url, 'link')} className="tp-cta min-h-[48px] shrink-0">
          {copied === 'link' ? 'Copied ✓' : 'Copy link'}
        </button>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-3">
        <div>
          <div className="tp-eyebrow">Join code</div>
          <div className="mt-1 font-mono text-[26px] font-semibold tracking-[0.3em] text-[var(--ink)]">{code}</div>
        </div>
        <button type="button" onClick={() => copy(message, 'message')} className="tp-cta-outline min-h-[44px]">
          {copied === 'message' ? 'Copied ✓' : 'Copy invite message'}
        </button>
        <a
          className="tp-cta-outline min-h-[44px]" style={{ display: 'inline-flex', alignItems: 'center' }}
          href={`mailto:?subject=${encodeURIComponent(`Join ${compName}`)}&body=${encodeURIComponent(message)}`}
        >
          Email it
        </a>
      </div>

      {isAdmin && (
        <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-[var(--rule)] pt-4">
          <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5 text-[14px] text-[var(--ink-2)]">
            <input
              type="checkbox" className="size-5 accent-[var(--brick)]" checked={joiningOpen} disabled={pending}
              onChange={e => run(() => setJoiningOpen(e.target.checked))}
            />
            Joining is open
          </label>
          <button
            type="button" disabled={pending}
            onClick={() => run(regenerateCode, 'Make a new code? The old link and code will stop working straight away.')}
            className="min-h-[44px] text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--blue)] hover:text-[var(--brick)] disabled:opacity-50"
          >
            New code
          </button>
          {!joiningOpen && <span className="text-[12px] text-[var(--down)]">The link is switched off. Nobody new can join.</span>}
        </div>
      )}
      {error && <p role="alert" className="mt-2 text-[13px] text-[var(--down)]">{error}</p>}
    </div>
  )
}

/* ─── Settings ───────────────────────────────────────────────────────── */

export function SettingsForm({
  name, compName, entryFee, split, players,
}: { name: string; compName: string; entryFee: number; split: number[]; players: number }) {
  const [state, action, pending] = useActionState<ActionResult, FormData>(updateSettings, null)
  const [fee, setFee] = useState(String(entryFee))
  const [shares, setShares] = useState<string[]>(split.map(String))

  const total = shares.reduce((a, s) => a + (Number(s) || 0), 0)
  const pool = (Number(fee) || 0) * players

  return (
    <form action={action} className="space-y-5">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <TextField id="name" label="Company name" defaultValue={name} />
        <TextField id="comp_name" label="Comp name" defaultValue={compName} />
      </div>

      <div className="grid grid-cols-1 gap-5 md:grid-cols-[200px_1fr]">
        <div className="space-y-1.5">
          <label htmlFor="entry_fee" className="tp-eyebrow block">Entry fee (per slam)</label>
          <div className="relative">
            <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[15px] text-[var(--ink-3)]">$</span>
            <input
              id="entry_fee" name="entry_fee" inputMode="numeric" value={fee}
              onChange={e => setFee(e.target.value.replace(/[^0-9]/g, '').slice(0, 5))}
              className="block min-h-[46px] w-full rounded-[12px] pl-7 pr-3.5 text-[15px] tabular-nums text-[var(--ink)] focus:border-[var(--brick)] focus:outline-none"
              style={{ background: 'var(--paper-2)', border: '1px solid #D6DEF0' }}
            />
          </div>
          <p className="m-0 text-[12px] text-[var(--ink-3)]">
            {Number(fee) > 0 ? `${players} in → $${pool.toLocaleString('en-AU')} pool` : 'Set to 0 to play for bragging rights only.'}
          </p>
        </div>

        <div className="space-y-1.5">
          <div className="tp-eyebrow">Prize split (%)</div>
          <div className="flex flex-wrap items-end gap-2">
            {shares.map((s, i) => (
              <div key={i} className="w-[72px]">
                <label htmlFor={`split-${i}`} className="mb-1 block text-[11px] text-[var(--ink-3)]">{PLACE_LABELS[i]}</label>
                <input
                  id={`split-${i}`} name="split" inputMode="numeric" value={s}
                  onChange={e => setShares(prev => prev.map((p, j) => j === i ? e.target.value.replace(/[^0-9]/g, '').slice(0, 3) : p))}
                  className="block min-h-[46px] w-full rounded-[12px] px-3 text-center text-[15px] tabular-nums text-[var(--ink)] focus:border-[var(--brick)] focus:outline-none"
                  style={{ background: 'var(--paper-2)', border: '1px solid #D6DEF0' }}
                />
              </div>
            ))}
            <div className="flex gap-1 pb-1">
              {shares.length < 5 && (
                <button type="button" onClick={() => setShares(p => [...p, '0'])} aria-label="Pay another place"
                        className="size-10 rounded-full text-[18px] text-[var(--blue)] hover:bg-[var(--brick-surface)]">+</button>
              )}
              {shares.length > 1 && (
                <button type="button" onClick={() => setShares(p => p.slice(0, -1))} aria-label="Pay one fewer place"
                        className="size-10 rounded-full text-[18px] text-[var(--ink-3)] hover:bg-[var(--brick-surface)]">−</button>
              )}
            </div>
          </div>
          <p className="m-0 text-[12px]" style={{ color: total === 100 ? 'var(--ink-3)' : 'var(--down)' }}>
            {total === 100 ? 'Adds to 100% ✓' : `Adds to ${total}% — needs to be 100%.`}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" disabled={pending || total !== 100} className="tp-cta min-h-[46px] disabled:cursor-not-allowed disabled:opacity-50">
          {pending ? 'Saving…' : 'Save settings'}
        </button>
        {state?.ok && !pending && <span className="text-[13px] text-[var(--olive)]">Saved.</span>}
        {state?.error && <span role="alert" className="text-[13px] text-[var(--down)]">{state.error}</span>}
      </div>
    </form>
  )
}

function TextField({ id, label, defaultValue }: { id: string; label: string; defaultValue: string }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="tp-eyebrow block">{label}</label>
      <input
        id={id} name={id} defaultValue={defaultValue} required minLength={2} maxLength={60}
        className="block min-h-[46px] w-full rounded-[12px] px-3.5 text-[15px] text-[var(--ink)] focus:border-[var(--brick)] focus:outline-none"
        style={{ background: 'var(--paper-2)', border: '1px solid #D6DEF0' }}
      />
    </div>
  )
}

/* ─── Members ────────────────────────────────────────────────────────── */

export interface MemberView {
  id: string
  name: string
  role: 'member' | 'admin'
  isMe: boolean
  filed: number | null
  paid: boolean
  team: string | null
}

export function MemberControls({
  member, isAdmin, tournamentId, showPaid, teams,
}: { member: MemberView; isAdmin: boolean; tournamentId: string | null; showPaid: boolean; teams: string[] }) {
  const [pending, start] = useTransition()
  const [error, setError] = useState('')

  function run(fn: () => Promise<ActionResult>, confirmText?: string) {
    if (confirmText && !window.confirm(confirmText)) return
    setError('')
    start(async () => {
      const res = await fn()
      if (res?.error) setError(res.error)
    })
  }

  return (
    <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-1">
      {showPaid && tournamentId && (
        isAdmin ? (
          <label className="flex min-h-[44px] cursor-pointer items-center gap-2 text-[12px] font-semibold uppercase tracking-[0.1em]"
                 style={{ color: member.paid ? 'var(--olive)' : 'var(--ink-3)' }}>
            <input
              type="checkbox" className="size-5 accent-[var(--olive)]" checked={member.paid} disabled={pending}
              onChange={e => run(() => setPaid(member.id, tournamentId, e.target.checked))}
            />
            Paid
          </label>
        ) : member.isMe ? (
          <span className="text-[12px] font-semibold uppercase tracking-[0.1em]" style={{ color: member.paid ? 'var(--olive)' : 'var(--ink-3)' }}>
            {member.paid ? 'Paid ✓' : 'Not paid yet'}
          </span>
        ) : null
      )}
      {isAdmin && !member.isMe && (
        <>
          {teams.length > 0 && (
            <select
              aria-label={`Team for ${member.name}`} value={member.team ?? ''} disabled={pending}
              onChange={e => run(() => setTeam(member.id, e.target.value))}
              className="min-h-[40px] max-w-[140px] rounded-[10px] px-2 text-[13px] text-[var(--ink-2)]"
              style={{ background: 'var(--paper-2)', border: '1px solid #D6DEF0' }}
            >
              <option value="">No team</option>
              {teams.map(t => <option key={t} value={t}>{t}</option>)}
            </select>
          )}
          <button
            type="button" disabled={pending}
            onClick={() => run(() => setRole(member.id, member.role === 'admin' ? 'member' : 'admin'))}
            className="min-h-[44px] text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--blue)] hover:text-[var(--brick)] disabled:opacity-50"
          >
            {member.role === 'admin' ? 'Make member' : 'Make admin'}
          </button>
          <button
            type="button" disabled={pending}
            onClick={() => run(() => removeMember(member.id), `Remove ${member.name} from the comp? Their picks are kept. If they've filed any, they can only rejoin this comp.`)}
            className="min-h-[44px] text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--down)] hover:opacity-80 disabled:opacity-50"
          >
            Remove
          </button>
        </>
      )}
      {error && <span role="alert" className="w-full text-right text-[12px] text-[var(--down)]">{error}</span>}
    </div>
  )
}

/* ─── Team ───────────────────────────────────────────────────────────── */

export function TeamPicker({ userId, teams, current }: { userId: string; teams: string[]; current: string | null }) {
  const [team, setTeamName] = useState(current ?? '')
  const [pending, start] = useTransition()
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null)
  return (
    <div className="space-y-3">
      <TeamField teams={teams} value={team} onChange={v => { setTeamName(v); setNote(null) }} label="Team" />
      <div className="flex items-center gap-4">
        <button
          type="button" disabled={pending || team.trim() === (current ?? '')} className="tp-cta-outline min-h-[44px] disabled:opacity-50"
          onClick={() => start(async () => {
            const res = await setTeam(userId, team)
            setNote(res?.error ? { ok: false, text: res.error } : { ok: true, text: 'Saved.' })
          })}
        >
          {pending ? 'Saving…' : 'Save team'}
        </button>
        {note && <span role={note.ok ? 'status' : 'alert'} className="text-[13px]" style={{ color: note.ok ? 'var(--olive)' : 'var(--down)' }}>{note.text}</span>}
      </div>
    </div>
  )
}
