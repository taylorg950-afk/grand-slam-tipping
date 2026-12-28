'use client'

import { useState } from 'react'
import { PlayerFace, PlayerCountry } from '@/components/PlayerFace'
import type { PlayerInfo } from '@/lib/players'
import { submitTip } from './actions'

type Tip = { predicted_winner: 'player1' | 'player2' } | null

interface Match {
  id: string
  player1_name: string
  player2_name: string
  scheduled_start: string
  winner: 'player1' | 'player2' | null
  score: string | null
  no_points: boolean
  live_score: string | null
}

export default function MatchCard({
  match,
  tip,
  faces,
  slug,
  roundName,
  pointsIfCorrect,
}: {
  match: Match
  tip: Tip
  faces: { player1?: PlayerInfo; player2?: PlayerInfo }
  slug: string
  roundName: string
  pointsIfCorrect: number
}) {
  // The card owns its pick once tapped, rather than waiting for the page to
  // re-render with it: that refresh can stall, which left a saved pick looking
  // unsaved and the card stuck on its spinner.
  const [override, setOverride] = useState<'player1' | 'player2' | null>(null)
  const [pendingPick, setPendingPick] = useState<'player1' | 'player2' | null>(null)
  const [error, setError] = useState('')
  const pending = pendingPick !== null
  const current = override ?? tip?.predicted_winner ?? null
  const locked = match.winner !== null || new Date(match.scheduled_start) <= new Date()

  async function pick(p: 'player1' | 'player2') {
    if (locked || pending || current === p) return
    const previous = override
    setError('')
    setPendingPick(p)
    setOverride(p)
    try {
      const result = await submitTip(slug, roundName, match.id, p)
      if (result?.error) {
        setOverride(previous)
        setError(result.error)
      }
    } catch {
      setOverride(previous)
      setError('That pick didn’t save. Check your connection and try again.')
    } finally {
      setPendingPick(null)
    }
  }

  return (
    <div className="relative mb-1.5 overflow-hidden rounded-[14px] border" style={{ background: 'var(--paper-2)', borderColor: '#D6DEF0' }}>
      {(['player1', 'player2'] as const).map((key, i) => {
        const name = i === 0 ? match.player1_name : match.player2_name
        const picked = current === key
        const won = locked && match.winner === key
        const lost = locked && match.winner !== null && match.winner !== key
        const tint = i === 0 ? '#1B4DD8' : '#6C5CE7'
        const isLoading = pendingPick === key

        return (
          <button
            key={key}
            type="button"
            onClick={() => pick(key)}
            disabled={locked || pending}
            aria-pressed={picked}
            aria-label={locked ? undefined : `Pick ${name}`}
            className={`relative flex min-h-[64px] w-full items-center gap-3 px-4 py-3.5 text-left
                       ${i === 1 ? 'border-t border-[var(--rule)]' : ''}
                       ${lost ? 'opacity-50' : ''}
                       ${!locked ? 'pick-btn cursor-pointer' : 'cursor-default'}
                       disabled:cursor-default`}
            style={{ background: won ? '#E7F3EC' : picked && !locked ? 'var(--brick-surface)' : 'transparent' }}
          >
            {picked && (
              <span aria-hidden className="absolute bottom-0 left-0 top-0 w-[4px]"
                    style={{ background: locked ? (won ? 'var(--olive)' : 'var(--ink-3)') : 'var(--brick)' }} />
            )}

            <PlayerFace name={name} player={faces[key]} tint={won ? 'var(--olive)' : tint} />

            <div className="min-w-0 flex-1">
              <div className="line-clamp-2 break-words text-[17px] leading-[1.15]" style={{ fontWeight: picked || won ? 700 : 500, color: won ? 'var(--olive)' : 'var(--ink)' }}>
                {name}
                <PlayerCountry player={faces[key]} />
              </div>
              <div className="mt-0.5 text-[10px] uppercase tracking-[0.12em] text-[var(--ink-3)]">
                {picked && !locked && <span className="font-semibold text-[var(--brick)]">your call</span>}
                {picked && won && (
                  match.no_points
                    ? <span className="font-semibold text-[var(--ink-3)]">no points · walkover</span>
                    : <span className="font-semibold text-[var(--olive)]">+{pointsIfCorrect} pts</span>
                )}
                {picked && lost && (
                  <span className="font-semibold text-[var(--down)]">
                    {match.no_points ? 'no points · walkover' : 'no points'}
                  </span>
                )}
                {!picked && won && <span className="text-[var(--olive)]">won</span>}
                {won && match.score && (
                  <span className="ml-1.5 tabular-nums normal-case tracking-normal text-[11px] text-[var(--ink-3)]">
                    {match.score}
                  </span>
                )}
              </div>
            </div>

            {!locked && (
              <span aria-hidden className="flex size-[28px] shrink-0 items-center justify-center rounded-full border-2 text-[14px] font-bold leading-none"
                    style={{
                      background: picked && !isLoading ? 'var(--brick)' : 'var(--paper-2)',
                      borderColor: picked || isLoading ? 'var(--brick)' : 'var(--ink-4)',
                      color: '#fff',
                    }}>
                {isLoading ? (
                  <svg className="size-3.5 animate-spin" viewBox="0 0 24 24" fill="none">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="var(--brick)" strokeWidth="3" />
                    <path className="opacity-75" fill="var(--brick)" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z" />
                  </svg>
                ) : picked ? '✓' : null}
              </span>
            )}
            {locked && won && (
              <span className="shrink-0 text-[9px] font-bold uppercase tracking-[0.14em] text-[var(--olive)]">Won</span>
            )}
          </button>
        )
      })}
      {match.live_score && !match.winner && (
        <p className="m-0 flex items-center gap-2 border-t border-[var(--rule)] px-4 py-2 text-[13px] tabular-nums text-[var(--ink-2)]">
          <span className="rounded-full bg-[var(--spark)] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--spark-ink)]">Live</span>
          {match.live_score}
        </p>
      )}
      {error && (
        <p role="alert" className="m-0 border-t border-[var(--rule)] px-4 py-2 text-[13px] text-[var(--down)]">{error}</p>
      )}
    </div>
  )
}
