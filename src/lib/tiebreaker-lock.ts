import type { createClient } from '@/lib/supabase/server'

type Client = Awaited<ReturnType<typeof createClient>>

export type TiebreakerState = 'waiting' | 'open' | 'locked'

export interface TiebreakerStatus {
  /** waiting: finalists not known yet. open: they are, and it hasn't started. locked: under way or done. */
  state: TiebreakerState
  /** First serve of the men's final, once the finalists are known. */
  lockAt: string | null
  finalists: [string, string] | null
}

const known = (n: string | null) => !!n && !['', 'TBD'].includes(n.trim().toUpperCase())
const strip = (n: string) => n.replace(/\s*\[.*?\]/, '').trim()

interface FinalRow {
  player1_name: string; player2_name: string; scheduled_start: string; winner: string | null
}

export function tiebreakerStatus(final: FinalRow | null | undefined, now: Date = new Date()): TiebreakerStatus {
  if (!final) return { state: 'waiting', lockAt: null, finalists: null }
  const ready = known(final.player1_name) && known(final.player2_name)
  const finalists: [string, string] | null = ready ? [strip(final.player1_name), strip(final.player2_name)] : null
  if (final.winner || (ready && new Date(final.scheduled_start) <= now)) {
    return { state: 'locked', lockAt: final.scheduled_start, finalists }
  }
  return ready
    ? { state: 'open', lockAt: final.scheduled_start, finalists }
    : { state: 'waiting', lockAt: null, finalists: null }
}

/**
 * Opens when both men's finalists are known and locks at first serve. The
 * database enforces the same window (migration 0010), so this is for the page
 * and a readable error, not the only guard.
 */
export async function getTiebreakerStatus(supabase: Client, tournamentId: string): Promise<TiebreakerStatus> {
  const { data } = await supabase
    .from('matches')
    .select('player1_name, player2_name, scheduled_start, winner, rounds!inner(tournament_id, name)')
    .eq('rounds.tournament_id', tournamentId)
    .eq('rounds.name', 'F')
    .eq('draw', 'mens')
    .limit(1)
    .maybeSingle()
  return tiebreakerStatus(data as FinalRow | null)
}
