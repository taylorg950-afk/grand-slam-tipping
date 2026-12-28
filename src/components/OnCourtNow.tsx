import Link from 'next/link'
import { PlayerFace } from '@/components/PlayerFace'
import { playerKey, type PlayerMap } from '@/lib/players'

export interface CourtMatch {
  id: string; round: string; player1_name: string; player2_name: string; live_score: string
  /** Who this person picked, if anyone. */
  pick: 'player1' | 'player2' | null
}

const strip = (n: string) => n.replace(/\s*\[.*?\]/g, '').trim()

/** Sets as columns: "6-7(5) 1-2" → [["6","7"],["1","2"]]. Empty before the first game. */
export function setColumns(score: string): [string, string][] {
  return [...score.matchAll(/(\d{1,2})-(\d{1,2})(?:\(\d+\))?/g)].map(m => [m[1], m[2]])
}

export function OnCourtNow({ matches, players, slug }: { matches: CourtMatch[]; players: PlayerMap; slug: string }) {
  if (matches.length === 0) return null
  return (
    <section className="tp-wrap px-5 pt-6 md:px-8">
      <div className="tp-card p-5 md:px-6">
        <div className="mb-3 flex items-center justify-between gap-3 border-b border-[var(--rule)] pb-3">
          <h2 className="m-0 font-serif text-[20px] font-bold uppercase tracking-[0.04em]">On court now</h2>
          <Link href={`/tournaments/${slug}/picks`} className="shrink-0 text-[13px] font-semibold text-[var(--blue)]">All picks →</Link>
        </div>
        <ul className="m-0 grid list-none gap-x-8 p-0 md:grid-cols-2">
          {matches.map(m => {
            const sets = setColumns(m.live_score)
            return (
              <li key={m.id} className="border-b border-[var(--rule)] py-3">
                <div className="mb-1.5 flex justify-between text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--ink-3)]">
                  <span>{m.round}</span>
                  <span>{m.pick ? '' : 'No pick'}</span>
                </div>
                {(['player1', 'player2'] as const).map((side, i) => {
                  const name = strip(m[`${side}_name`])
                  const mine = m.pick === side
                  return (
                    <div key={side} className="flex min-h-[40px] items-center gap-3">
                      <PlayerFace name={name} player={players[playerKey(name)]} size={30} tint={i === 0 ? '#1B4DD8' : '#6C5CE7'} />
                      <span className="min-w-0 flex-1 text-[15px] leading-[1.25]" style={{ fontWeight: mine ? 700 : 500, overflowWrap: 'anywhere' }}>
                        {name}
                        {mine && <span className="ml-2 whitespace-nowrap text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--brick)]">Your pick</span>}
                      </span>
                      {sets.length === 0
                        ? i === 0 && <span className="text-[13px] text-[var(--ink-3)]">Starting</span>
                        : sets.map((s, n) => (
                            <span key={n} className="w-5 shrink-0 text-center text-[16px] tabular-nums" style={{ fontWeight: Number(s[i]) > Number(s[1 - i]) ? 700 : 400 }}>{s[i]}</span>
                          ))}
                    </div>
                  )
                })}
              </li>
            )
          })}
        </ul>
      </div>
    </section>
  )
}
