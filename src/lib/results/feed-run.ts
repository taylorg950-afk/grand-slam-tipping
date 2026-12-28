import type { SupabaseClient } from '@supabase/supabase-js'
import { emailConfigured } from '@/lib/email'
import { describeRounds, emailRoundOpen } from '@/lib/round-emails'
import { syncFeed } from './feed-sync'

const HOUR = 3_600_000

/** 10pm to 6am in Brisbane. */
const overnight = (d: Date) => { const h = (d.getUTCHours() + 10) % 24; return h >= 22 || h < 6 }

/** Whether to send now: not overnight, unless waiting for morning would leave under two hours to pick. */
export function goodTimeToEmail(now: Date, firstLock: Date): boolean {
  if (!overnight(now)) return true
  const morning = new Date(now)
  while (overnight(morning)) morning.setTime(morning.getTime() + HOUR / 4)
  return firstLock.getTime() - morning.getTime() < 2 * HOUR
}

/** One scheduled check: every tournament following the feed, then any emails that are due. */
export async function runFeeds(admin: SupabaseClient, now = new Date()) {
  const { data } = await admin
    .from('tournaments').select('id, name, slug, feed_auto_email').eq('feed_on', true).not('feed_key', 'is', null)
  const out: { tournament: string; slug: string; results: number; emailed: number; error?: string }[] = []
  for (const t of data ?? []) {
    const report = await syncFeed(admin, t.id, now)
    let emailed = 0
    if (t.feed_auto_email && !report.error && emailConfigured()) {
      for (const [roundId, state] of await describeRounds(admin, t.id)) {
        if (!state.open || !state.firstLock || !goodTimeToEmail(now, new Date(state.firstLock))) continue
        const sent = await emailRoundOpen(admin, roundId)
        emailed += sent.sent
        if (sent.error) report.error = `Emails: ${sent.error}`
      }
      if (report.error) await admin.from('tournaments').update({ feed_report: report }).eq('id', t.id)
    }
    out.push({ tournament: t.name, slug: t.slug, results: report.results.length, emailed, error: report.error })
  }
  return out
}
