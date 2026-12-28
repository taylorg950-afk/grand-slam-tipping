import type { SupabaseClient } from '@supabase/supabase-js'
import { siteOrigin } from '@/lib/org'
import { AEST_TZ, AEST_LABEL } from '@/lib/time'
import { EMAIL_BATCH, sendBatch, unsubscribeApiUrl, unsubscribePageUrl, type Email } from '@/lib/email'

const ROUND_LONG: Record<string, string> = {
  R128: 'Round of 128', R64: 'Round of 64', R32: 'Round of 32',
  R16: 'Round of 16', QF: 'Quarter-finals', SF: 'Semi-finals', F: 'Final',
}
const isTbd = (n: string) => !n || n.trim().toUpperCase() === 'TBD'

export interface RoundState { open: boolean; firstLock: string | null; matches: number }

/** A round is open for tips when every player in it is known and nothing has started. */
export async function describeRounds(supabase: SupabaseClient, tournamentId: string): Promise<Map<string, RoundState>> {
  const { data } = await supabase
    .from('rounds')
    .select('id, points_per_correct_tip, matches(player1_name, player2_name, scheduled_start, winner)')
    .eq('tournament_id', tournamentId)
  const now = new Date().toISOString()
  type Row = { id: string; points_per_correct_tip: number; matches: { player1_name: string; player2_name: string; scheduled_start: string; winner: string | null }[] }
  return new Map(((data ?? []) as Row[]).map(r => {
    const starts = r.matches.map(m => new Date(m.scheduled_start).toISOString()).sort()
    const open = r.points_per_correct_tip > 0 && r.matches.length > 0 && starts[0] > now
      && r.matches.every(m => !m.winner && !isTbd(m.player1_name) && !isTbd(m.player2_name))
    return [r.id, { open, firstLock: starts[0] ?? null, matches: r.matches.length }]
  }))
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export function fmtLock(iso: string) {
  return `${new Date(iso).toLocaleString('en-AU', { timeZone: AEST_TZ, weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit', hour12: true })} ${AEST_LABEL}`
}

function compose(p: { userId: string; email: string; name: string; comp: string; round: string; tournament: string; slug: string; roundCode: string; count: number; lock: string }): Email {
  const link = `${siteOrigin()}/tournaments/${p.slug}/round/${p.roundCode}`
  const off = unsubscribePageUrl(p.userId)
  const first = p.name.split(/\s+/)[0]
  const what = `${p.count} ${p.count === 1 ? 'match' : 'matches'} to call`
  return {
    to: p.email,
    subject: `Tips are open: ${p.tournament}, ${p.round}`,
    unsubscribeUrl: unsubscribeApiUrl(p.userId),
    text: `Hi ${first},\n\nThe ${p.round} is open for tips in ${p.comp}. ${what}, and picks start locking ${p.lock}.\n\nMake your picks: ${link}\n\nYou're getting this because you play in ${p.comp} on The Tipping Post. Stop these emails: ${off}\n`,
    html: `<div style="font-family:Arial,sans-serif;font-size:16px;line-height:1.5;color:#0b1437;max-width:520px">
<p>Hi ${esc(first)},</p>
<p>The <b>${esc(p.round)}</b> is open for tips in ${esc(p.comp)}. ${what}, and picks start locking <b>${esc(p.lock)}</b>.</p>
<p style="margin:24px 0"><a href="${link}" style="background:#00308f;color:#fff;padding:14px 22px;border-radius:10px;text-decoration:none;font-weight:bold">Make your picks</a></p>
<p style="font-size:13px;color:#5b6684">You're getting this because you play in ${esc(p.comp)} on The Tipping Post. <a href="${off}" style="color:#5b6684">Stop these emails</a>.</p></div>`,
  }
}

export interface SendReport { sent: number; alreadySent: number; optedOut: number; failed: number; error?: string }

/**
 * Emails everyone who is in a company, wants reminders and hasn't had this
 * round's email. Each batch is claimed in the database before it goes out, so
 * two clicks at once can't double up; a refused batch is released to retry.
 */
export async function emailRoundOpen(admin: SupabaseClient, roundId: string): Promise<SendReport> {
  const report: SendReport = { sent: 0, alreadySent: 0, optedOut: 0, failed: 0 }
  const { data: round } = await admin
    .from('rounds').select('id, name, tournament_id, tournaments(name, slug)').eq('id', roundId).single()
  if (!round) return { ...report, error: 'Round not found.' }
  const tournament = round.tournaments as unknown as { name: string; slug: string }
  const state = (await describeRounds(admin, round.tournament_id)).get(roundId)
  if (!state?.open || !state.firstLock) return { ...report, error: 'That round isn’t open for tips.' }

  // Addresses live with the login system, names and preferences with us.
  const emails = new Map<string, string>()
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 })
    if (error) return { ...report, error: error.message }
    for (const u of data.users) if (u.email) emails.set(u.id, u.email)
    if (data.users.length < 1000) break
  }
  type Person = { id: string; display_name: string; email_reminders: boolean; organisations: { comp_name: string } }
  const people: Person[] = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await admin
      .from('users').select('id, display_name, email_reminders, organisations!users_org_id_fkey!inner(comp_name)')
      .order('id').range(from, from + 999)
    if (error) return { ...report, error: error.message }
    people.push(...(data as unknown as Person[]))
    if (data.length < 1000) break
  }
  const wanted = people.filter(p => p.email_reminders && emails.has(p.id))
  report.optedOut = people.filter(p => !p.email_reminders).length

  for (let i = 0; i < wanted.length; i += EMAIL_BATCH) {
    const batch = wanted.slice(i, i + EMAIL_BATCH)
    const { data: claimed, error } = await admin
      .from('round_emails')
      .upsert(batch.map(p => ({ round_id: roundId, user_id: p.id })), { onConflict: 'round_id,user_id', ignoreDuplicates: true })
      .select('user_id')
    if (error) return { ...report, error: error.message }
    const mine = new Set((claimed ?? []).map(c => c.user_id))
    const todo = batch.filter(p => mine.has(p.id))
    report.alreadySent += batch.length - todo.length
    if (todo.length === 0) continue
    try {
      await sendBatch(todo.map(p => compose({
        userId: p.id, email: emails.get(p.id)!, name: p.display_name, comp: p.organisations.comp_name,
        round: ROUND_LONG[round.name] ?? round.name, roundCode: round.name, tournament: tournament.name,
        slug: tournament.slug, count: state.matches, lock: fmtLock(state.firstLock!),
      })))
      report.sent += todo.length
    } catch (e) {
      await admin.from('round_emails').delete().eq('round_id', roundId).in('user_id', todo.map(p => p.id))
      report.failed += todo.length
      report.error = e instanceof Error ? e.message : 'The send failed.'
      break
    }
  }
  return report
}
