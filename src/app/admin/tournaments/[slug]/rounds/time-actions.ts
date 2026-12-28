'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { requireAdmin } from '@/lib/require-admin'

export interface TimeResult { error?: string; updated?: number }

/** Form inputs are AEST wall-clock time (fixed UTC+10, no daylight saving). */
function parseAest(raw: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(raw)) return null
  const d = new Date(`${raw}:00+10:00`)
  return Number.isNaN(d.getTime()) ? null : d
}

/** Sets when picks lock, for one match or for every undecided match in a round. */
export async function setLockTime(
  target: { matchId: string } | { roundId: string }, raw: string, slug: string,
): Promise<TimeResult> {
  const authError = await requireAdmin()
  if (authError) return { error: authError.error }
  const when = parseAest(raw)
  if (!when) return { error: 'Pick a date and time first.' }

  const supabase = await createClient()
  const update = supabase.from('matches').update({ scheduled_start: when.toISOString() }).is('winner', null)
  const { data, error } = await ('matchId' in target
    ? update.eq('id', target.matchId) : update.eq('round_id', target.roundId)).select('id')
  if (error) return { error: error.message }
  if (!data?.length) return { error: 'Nothing to change — results are already in.' }
  revalidatePath(`/tournaments/${slug}`, 'layout')
  revalidatePath(`/admin/tournaments/${slug}`, 'layout')
  revalidatePath('/dashboard')
  return { updated: data.length }
}
