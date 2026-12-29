// Reads fixtures, live scores and results from API-Tennis (api-tennis.com).
//
// Checked against all 127 men's matches of the 2026 US Open: it uses "Finished",
// "Retired" and "Cancelled". No walkover came up, so how one is labelled is
// still a guess. A result is only accepted on a status we recognise; anything
// else with a winner is handed to a person.

export interface FeedMatch {
  id: string
  first: string
  second: string
  /** UTC, or null when no time has been published. */
  start: string | null
  status: string
  live: boolean
  /** Never played: usually a withdrawal, with a second fixture for the replacement. */
  cancelled: boolean
  winner: 'first' | 'second' | null
  outcome: 'none' | 'finished' | 'retired' | 'walkover' | 'unclear'
  /** Sets as [first, second, loser's tiebreak points]. */
  sets: [number, number, number | null][]
}

export interface FeedTournament { key: string; name: string; type: string }

export const feedConfigured = () => !!process.env.API_TENNIS_KEY?.trim()

/** What the feed said went wrong, with the key taken out in case it repeats it. */
function refusal(data: { error?: unknown; result?: unknown } | null): string {
  const first = (Array.isArray(data?.result) ? data.result[0] : null) as { msg?: unknown; param?: unknown } | null
  const said = [first?.msg, first?.param ? `(${first.param})` : ''].filter(Boolean).join(' ')
    .replaceAll(process.env.API_TENNIS_KEY!, '[key]').replaceAll(process.env.API_TENNIS_KEY!.trim(), '[key]').slice(0, 200)
  return `The results feed refused the request${said ? `: ${said}` : '. Check the API key and plan'}.`
}

async function call(method: string, params: Record<string, string> = {}): Promise<unknown[]> {
  const base = process.env.API_TENNIS_URL ?? 'https://api.api-tennis.com/tennis/'
  let res: Response
  try {
    res = await fetch(`${base}?${new URLSearchParams({ method, APIkey: process.env.API_TENNIS_KEY!.trim(), ...params })}`,
      { cache: 'no-store', signal: AbortSignal.timeout(25_000) })
  } catch {
    // Never pass the original error on: it can contain the address, key and all.
    throw new Error('The results feed did not answer.')
  }
  if (!res.ok) throw new Error(`The results feed returned an error (${res.status}).`)
  const data = await res.json().catch(() => null) as { success?: number | string; error?: unknown; result?: unknown } | null
  // An error can arrive with a list as its result, so the list alone proves nothing.
  if (!data || data.error || Number(data.success) !== 1) throw new Error(refusal(data))
  // A day with no matches can come back without a list.
  return Array.isArray(data.result) ? data.result : []
}

export async function findTournaments(search: string): Promise<FeedTournament[]> {
  const words = search.toLowerCase().replace(/\b\d{4}\b/g, '').split(/\s+/).filter(Boolean)
  const rows = await call('get_tournaments') as Record<string, unknown>[]
  const all = rows
    .map(r => ({ key: String(r.tournament_key), name: String(r.tournament_name ?? ''), type: String(r.event_type_type ?? '') }))
  const types = [...new Set(all.map(t => t.type))]
  if (!types.some(t => t.toLowerCase() === 'atp singles')) {
    throw new Error(`The feed lists ${all.length} tournaments but none as “Atp Singles”. It has: ${types.slice(0, 12).join(', ') || 'nothing'}.`)
  }
  return all
    .filter(t => t.type.toLowerCase() === 'atp singles' && words.every(w => t.name.toLowerCase().split(/[^a-z0-9]+/).some(n => n.startsWith(w))))
    .slice(0, 20)
}

/** A set can come as "6" or, with tiebreak points, as "6.5". */
function side(raw: unknown): { games: number; points: number | null } | null {
  const m = String(raw ?? '').trim().match(/^(\d{1,2})(?:\.(\d{1,2}))?$/)
  return m ? { games: Number(m[1]), points: m[2] === undefined ? null : Number(m[2]) } : null
}

export function normalise(r: Record<string, unknown>): FeedMatch {
  const status = String(r.event_status ?? '').trim()
  const winner = r.event_winner === 'First Player' ? 'first' : r.event_winner === 'Second Player' ? 'second' : null
  const live = String(r.event_live ?? '0') === '1' || /^set \d/i.test(status)

  const sets: FeedMatch['sets'] = []
  const rows = (Array.isArray(r.scores) ? r.scores : []) as Record<string, unknown>[]
  for (const s of [...rows].sort((a, b) => Number(a.score_set) - Number(b.score_set))) {
    const a = side(s.score_first); const b = side(s.score_second)
    if (!a || !b) continue
    const loser = a.games > b.games ? b : a
    sets.push([a.games, b.games, a.games !== b.games ? loser.points : null])
  }

  let outcome: FeedMatch['outcome'] = 'none'
  if (winner && !live) {
    if (/walk\s*-?over|^w\/?o\.?$/i.test(status)) outcome = 'walkover'
    else if (/retire|^ret\.?$/i.test(status)) outcome = 'retired'
    else if (/^finished$/i.test(status)) outcome = sets.length ? 'finished' : 'unclear'
    else outcome = 'unclear'
  }

  const date = String(r.event_date ?? ''); const time = String(r.event_time ?? '')
  const start = /^\d{4}-\d{2}-\d{2}$/.test(date) && /^\d{2}:\d{2}$/.test(time) ? `${date}T${time}:00.000Z` : null
  return {
    id: String(r.event_key), first: String(r.event_first_player ?? ''), second: String(r.event_second_player ?? ''),
    start, status, live, cancelled: /cancel/i.test(status), winner, outcome, sets,
  }
}

/** Every singles match in the tournament between two dates. Times are asked for in UTC. */
export async function fetchFeed(tournamentKey: string, from: string, to: string): Promise<FeedMatch[]> {
  const rows = await call('get_fixtures', { tournament_key: tournamentKey, date_start: from, date_stop: to, timezone: 'UTC' })
  return (rows as Record<string, unknown>[]).map(normalise)
}

/** The scoreline from one player's side: "6-3 7-6(2) 5-7 6-2". */
export function scoreline(m: FeedMatch, from: 'first' | 'second'): string {
  return m.sets.map(([a, b, tb]) => `${from === 'first' ? `${a}-${b}` : `${b}-${a}`}${tb === null ? '' : `(${tb})`}`).join(' ')
}

const tokens = (name: string) => name
  .replace(/\s*\[.*?\]/g, '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().replace(/[đłøæß]/g, c => ({ đ: 'dj', ł: 'l', ø: 'o', æ: 'ae', ß: 'ss' })[c]!).match(/[a-z]+\.?/g) ?? []

/**
 * Whether the feed's "A. Davidovich Fokina" is our "Alejandro Davidovich
 * Fokina [22]". Every full word must be in our name, and anything shortened
 * ("A.", or "Dar." where two players share an initial) must start one of the
 * words left over. The feed can also carry a surname we leave out: its
 * "D. Merida Aguilar" is our "Daniel Mérida".
 */
export function sameName(feed: string, ours: string): boolean {
  const f = tokens(feed); const mine = tokens(ours).map(t => t.replace('.', ''))
  const short = f.filter(t => t.length === 1 || t.endsWith('.')).map(t => t.replace('.', ''))
  const words = f.filter(t => t.length > 1 && !t.endsWith('.'))
  const left = mine.filter(w => !words.includes(w))
  if (words.length === 0 || left.length === mine.length) return false
  if (!short.every(t => left.some(w => w.startsWith(t)))) return false
  return words.every(w => mine.includes(w)) || (words.includes(mine[mine.length - 1]) && short.length > 0 && left.every(w => short.some(t => w.startsWith(t))))
}
