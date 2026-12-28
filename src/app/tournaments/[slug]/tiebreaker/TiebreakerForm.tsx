'use client'

import { useActionState, useState, useTransition, useEffect } from 'react'
import { saveTiebreaker } from './actions'
import { AEST_TZ, AEST_LABEL, aestDayKey } from '@/lib/time'
import type { TiebreakerState } from '@/lib/tiebreaker-lock'

interface Averages {
  mensAvg: number
  mensMin: number
  mensMax: number
}

interface Props {
  tournamentId: string
  slug: string
  existing: { mens: number | null; updatedAt: string | null }
  averages: Averages | null
  state: TiebreakerState
  /** First serve of the men's final; null until the finalists are known. */
  lockAt: string | null
  finalists: [string, string] | null
}

const DEFAULT_MENS = 34
const MENS_MIN = 18
const MENS_MAX = 80

export default function TiebreakerForm({ tournamentId, slug, existing, averages, state: status, lockAt, finalists }: Props) {
  const waiting = status === 'waiting'
  const locked = status !== 'open'
  const [mens, setMens] = useState<number>(existing.mens ?? averages?.mensAvg ?? DEFAULT_MENS)
  const [savedAt, setSavedAt] = useState<string | null>(existing.updatedAt)
  const [state, action] = useActionState(saveTiebreaker, null)
  const [pending, startTransition] = useTransition()

  useEffect(() => {
    if (state?.ok) {
      setSavedAt(new Date().toISOString())
    }
  }, [state])

  function submit() {
    const fd = new FormData()
    fd.set('tournament_id', tournamentId)
    fd.set('slug', slug)
    fd.set('mens_final_total_games', String(mens))
    startTransition(() => action(fd))
  }

  // Locked before anything was filed: the numbers on screen are defaults, not
  // a prediction, so don't report them back as "your call".
  const missedIt = status === 'locked' && !savedAt

  const filedLabel = savedAt
    ? `Filed at ${new Date(savedAt).toLocaleTimeString('en-AU', { timeZone: AEST_TZ, hour: 'numeric', minute: '2-digit', hour12: false })} ${AEST_LABEL} ${dayLabel(savedAt)}.`
    : 'Not filed yet.'

  const lockNote = waiting
    ? 'Opens once both finalists are known.'
    : status === 'locked'
      ? 'The final has started — predictions are locked.'
      : lockAt ? `Locks at first serve, ${fmtLock(lockAt)}.` : ''

  return (
    <>
      {/* Scrubbers */}
      <section className="relative z-10 mx-auto w-full max-w-[560px] px-4 pt-6 md:px-8 md:pt-7">
        {waiting && (
          <div role="status" className="mb-4 rounded-[14px] px-5 py-4 text-[14px] leading-[1.5] text-[var(--ink-2)]" style={{ background: 'var(--paper-3)', border: '1px solid var(--rule)' }}>
            <b className="font-semibold text-[var(--ink)]">Not open yet.</b>{' '}Come back when the semi-finals are done and we know who&apos;s playing.
          </div>
        )}
        {finalists && (
          <div className="mb-4 text-center font-serif text-[20px] font-bold">{finalists[0]} <span className="font-normal text-[var(--ink-3)]">v</span> {finalists[1]}</div>
        )}
        <div className={waiting ? 'pointer-events-none select-none opacity-40 grayscale' : undefined} aria-disabled={waiting || undefined}>
        <Scrubber
          label="Men's final · total games"
          sublabel="Breaks a dead heat. A 6–4, 6–3, 6–2 final = 27 games."
          value={mens}
          onChange={setMens}
          min={MENS_MIN}
          max={MENS_MAX}
          locked={locked}
          hint={averages ? `Range typically ${averages.mensMin} to ${averages.mensMax}. Last 10 finals: avg ${averages.mensAvg} games.` : 'Five-set max is roughly 60 games.'}
        />
        </div>
      </section>

      {/* Your call + Save */}
      <section className="flex flex-col gap-4 border-t border-[var(--rule)] px-5 py-5 md:flex-row md:items-center md:justify-between md:gap-9 md:px-8 md:py-6">
        <div className="md:flex-1 md:pr-6">
          <div className="tp-eyebrow mb-1.5">Your call</div>
          {waiting ? (
            <div className="font-serif text-[20px] font-semibold leading-[1.25] text-[var(--ink-3)] md:text-[26px]">Nothing to call yet.</div>
          ) : missedIt ? (
            <div className="font-serif text-[20px] font-semibold leading-[1.25] md:text-[26px]">
              No call filed.{' '}
              <span className="text-[15px] font-normal text-[var(--ink-3)]">
                You&apos;re out of the tiebreaker for this one.
              </span>
            </div>
          ) : (
            <div className="font-serif text-[20px] font-semibold leading-[1.25] md:text-[26px]">
              <span className="tabular-nums text-[var(--blue)]">{mens}</span> games in the final.{' '}
              <span className="text-[15px] font-normal text-[var(--ink-3)]">{filedLabel}</span>
            </div>
          )}
          {state?.error && (
            <p className="mt-2 text-[12px] text-[var(--down)]">{state.error}</p>
          )}
        </div>
        <div className="md:text-right">
          <button
            type="button"
            onClick={submit}
            disabled={pending || locked}
            className="tp-cta disabled:cursor-not-allowed disabled:opacity-50"
          >
            {waiting ? 'Not open yet' : locked ? 'Locked' : pending ? 'Saving…' : 'Save tiebreaker →'}
          </button>
          <div className="mt-2 font-serif text-[12px] text-[var(--ink-3)] md:mt-2">
            {lockNote}
          </div>
        </div>
      </section>
    </>
  )
}

function fmtLock(iso: string): string {
  const d = new Date(iso)
  const day = d.toLocaleDateString('en-AU', { timeZone: AEST_TZ, weekday: 'short', day: 'numeric', month: 'short' })
  const time = d.toLocaleTimeString('en-AU', { timeZone: AEST_TZ, hour: 'numeric', minute: '2-digit', hour12: false })
  return `${day} ${time} ${AEST_LABEL}`
}

function dayLabel(iso: string): string {
  const d = new Date(iso)
  const now = new Date()
  const key = aestDayKey(d)
  if (key === aestDayKey(now)) return 'today'
  const yesterday = new Date(now)
  yesterday.setDate(now.getDate() - 1)
  if (key === aestDayKey(yesterday)) return 'yesterday'
  return d.toLocaleDateString('en-AU', { timeZone: AEST_TZ, weekday: 'short', day: 'numeric', month: 'short' })
}

interface ScrubberProps {
  label: string
  sublabel: string
  value: number
  onChange: (v: number) => void
  min: number
  max: number
  hint: string
  locked: boolean
}

function Scrubber({ label, sublabel, value, onChange, min, max, hint, locked }: ScrubberProps) {
  const clamp = (v: number) => Math.max(min, Math.min(max, v))
  return (
    <div className="tp-card px-6 py-6 md:px-7 md:py-7">
      <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--blue)]">
        {label}
      </div>
      <div className="mt-1.5 mb-5 max-w-[380px] text-[14px] leading-[1.4] text-[var(--ink-2)]">
        {sublabel}
      </div>

      <div className="flex items-center justify-between border-b-2 border-[var(--ink)] py-2 md:py-3">
        <ScrubberButton
          aria-label="Decrease"
          onClick={() => onChange(clamp(value - 1))}
          disabled={locked || value <= min}
        >
          −
        </ScrubberButton>

        <input
          type="number"
          value={value}
          min={min}
          max={max}
          onChange={(e) => {
            const v = parseInt(e.target.value, 10)
            if (!Number.isNaN(v)) onChange(clamp(v))
          }}
          disabled={locked}
          inputMode="numeric"
          className="tp-no-spinner w-[120px] bg-transparent text-center font-serif leading-none tabular-nums text-[72px] md:w-[160px] md:text-[110px]"
          style={{
            color: 'var(--ink)',
            letterSpacing: '-0.025em',
            outline: 'none',
            border: 'none',
          }}
          aria-label={label}
        />

        <ScrubberButton
          aria-label="Increase"
          onClick={() => onChange(clamp(value + 1))}
          disabled={locked || value >= max}
        >
          +
        </ScrubberButton>
      </div>

      <div className="mt-3 text-[12px] leading-[1.5] text-[var(--ink-3)] md:text-[13px]">
        {hint}
      </div>
    </div>
  )
}

function ScrubberButton({
  onClick, disabled, children, ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="tp-tap flex size-[48px] items-center justify-center rounded-[12px] text-[26px] leading-none text-[var(--ink-2)] disabled:cursor-not-allowed disabled:opacity-40 md:size-[52px]"
      style={{ background: 'var(--paper-3)', border: '1px solid #D6DEF0' }}
      {...rest}
    >
      {children}
    </button>
  )
}
