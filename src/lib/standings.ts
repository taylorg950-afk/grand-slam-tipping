// Who finishes where when points are level.
//
// Points come first. If two people are level once the men's final is over,
// whoever called its total number of games most closely goes ahead. If they
// were equally close they share the place — nothing else separates them.

/** Total games in a scoreline like "6-3 7-6(2) 5-7 6-2" (42). Null if there isn't one. */
export function totalGames(score: string | null | undefined): number | null {
  if (!score) return null
  let games = 0
  let sets = 0
  for (const token of score.trim().split(/[\s,]+/)) {
    const m = token.match(/^(\d{1,2})[-–](\d{1,2})(?:\(\d+\))?$/)
    if (!m) continue
    games += Number(m[1]) + Number(m[2])
    sets++
  }
  return sets > 0 ? games : null
}

export interface FinalMatch {
  round_id: string
  winner: string | null
  score?: string | null
  no_points?: boolean
  draw?: string | null
}

/** How far off each person's call was, once the final has a score. */
export type Gaps = Map<string, number>

export const NO_GAPS: Gaps = new Map()

export function tiebreakGaps(
  rounds: { id: string; name: string }[],
  matches: FinalMatch[],
  calls: { user_id: string; mens_final_total_games: number | null }[],
): { gaps: Gaps; actual: number | null } {
  const finalRound = rounds.find(r => r.name === 'F')
  const final = finalRound
    ? matches.find(m => m.round_id === finalRound.id && (m.draw ?? 'mens') === 'mens')
    : undefined
  const actual = final?.winner && !final.no_points ? totalGames(final.score) : null
  if (actual === null) return { gaps: NO_GAPS, actual: null }
  const gaps: Gaps = new Map()
  for (const c of calls) {
    if (c.mens_final_total_games !== null) gaps.set(c.user_id, Math.abs(c.mens_final_total_games - actual))
  }
  return { gaps, actual }
}

/** Negative when a is ahead, 0 when nothing separates them. No call filed counts as furthest away. */
export function compareStanding(
  a: { id: string; points: number },
  b: { id: string; points: number },
  gaps: Gaps = NO_GAPS,
): number {
  if (a.points !== b.points) return b.points - a.points
  const ga = gaps.get(a.id) ?? Infinity
  const gb = gaps.get(b.id) ?? Infinity
  return ga === gb ? 0 : ga - gb
}

export interface Place { position: number; shared: boolean }

/** Sorts people into finishing order and gives level people the same place. */
export function placings<T extends { id: string; name: string; points: number }>(
  people: T[],
  gaps: Gaps = NO_GAPS,
): (T & Place)[] {
  const sorted = [...people].sort((a, b) => compareStanding(a, b, gaps) || a.name.localeCompare(b.name))
  const out: (T & Place)[] = []
  sorted.forEach((p, i) => {
    const prev = out[i - 1]
    const levelWithPrev = !!prev && compareStanding(prev, p, gaps) === 0
    out.push({ ...p, position: levelWithPrev ? prev.position : i + 1, shared: levelWithPrev })
    if (levelWithPrev) prev.shared = true
  })
  return out
}

/** "3" or "=3" when the place is shared. */
export const placeLabel = (p: Place) => `${p.shared ? '=' : ''}${p.position}`

/** A shared place splits the prizes it covers: two people level on 1st share 1st and 2nd. */
export function prizeFor(place: Place, sharing: number, payouts: number[]): number | null {
  const covered = payouts.slice(place.position - 1, place.position - 1 + sharing)
  if (covered.length === 0) return null
  return Math.floor(covered.reduce((a, b) => a + b, 0) / sharing)
}
