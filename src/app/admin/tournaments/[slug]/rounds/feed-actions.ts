'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { requireAdmin } from '@/lib/require-admin'
import { feedConfigured, findTournaments, type FeedTournament } from '@/lib/results/api-tennis'
import { compareFeed, syncFeed, type FeedComparison, type FeedReport } from '@/lib/results/feed-sync'

const NO_KEY = 'The results feed has no key yet. Add API_TENNIS_KEY in Vercel, then redeploy.'

export async function searchFeed(search: string): Promise<{ error?: string; found?: FeedTournament[] }> {
  const authError = await requireAdmin()
  if (authError) return { error: authError.error }
  if (!feedConfigured()) return { error: NO_KEY }
  try {
    return { found: await findTournaments(search) }
  } catch (e) {
    return { error: e instanceof Error ? e.message : 'The search failed.' }
  }
}

export async function saveFeed(
  tournamentId: string, slug: string,
  change: { feed_key?: string; feed_name?: string; feed_on?: boolean; feed_auto_email?: boolean },
): Promise<{ error?: string }> {
  const authError = await requireAdmin()
  if (authError) return { error: authError.error }
  // Named one by one, so nothing else on the tournament can be set from here.
  const { feed_key, feed_name, feed_on, feed_auto_email } = change
  const update = Object.fromEntries(Object.entries({ feed_key, feed_name, feed_on, feed_auto_email }).filter(([, v]) => v !== undefined))
  const supabase = await createClient()
  const { error } = await supabase.from('tournaments').update(update).eq('id', tournamentId)
  if (error) return { error: error.message }
  revalidatePath(`/admin/tournaments/${slug}/rounds`)
  return {}
}

export async function checkFeedNow(tournamentId: string, slug: string): Promise<FeedReport | { error: string }> {
  const authError = await requireAdmin()
  if (authError) return { error: authError.error }
  if (!feedConfigured()) return { error: NO_KEY }
  const report = await syncFeed(createAdminClient(), tournamentId)
  revalidatePath('/dashboard')
  revalidatePath(`/tournaments/${slug}`, 'layout')
  revalidatePath(`/admin/tournaments/${slug}`, 'layout')
  return report
}

/** Tests the feed against results already entered. Changes nothing. */
export async function testFeed(tournamentId: string): Promise<FeedComparison | { error: string }> {
  const authError = await requireAdmin()
  if (authError) return { error: authError.error }
  if (!feedConfigured()) return { error: NO_KEY }
  return compareFeed(createAdminClient(), tournamentId)
}
