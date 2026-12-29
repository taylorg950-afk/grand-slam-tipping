import type { SupabaseClient } from '@supabase/supabase-js'
import { advanceBracket } from '@/lib/bracket'
import { fetchFeed, findTournaments, sameName, scoreline, type FeedMatch } from './api-tennis'

export interface FeedReport {
  at: string
  error?: string
  /** Matches in the feed that line up with ours. */
  matched: number
  results: string[]
  live: number
  times: number
  names: string[]
  /** Needs a person: unclear endings, or the feed disagreeing with what's recorded. */
  attention: string[]
  /** What the feed has changed lately, newest first, carried over between checks. */
  log: { at: string; text: string }[]
}

interface OurMatch {
  id: string; round_id: string; bracket_position: number | null
  player1_name: string; player2_name: string; scheduled_start: string
  winner: 'player1' | 'player2' | null; live_score: string | null
}

const placeholder = (n: string) => /^(tbd|tba|bye|qualifier|lucky loser|q|ll)?(\s*\d+)?$/i.test(n.replace(/\s*\[.*?\]/g, '').trim())
const strip = (n: string) => n.replace(/\s*\[.*?\]/g, '').trim()
const day = (d: Date) => d.toISOString().slice(0, 10)

/** Our match for a feed match, and which way round it is. Null unless exactly one fits. */
function pair(f: FeedMatch, ours: OurMatch[]): { m: OurMatch; flipped: boolean } | null {
  const hits: { m: OurMatch; flipped: boolean }[] = []
  for (const m of ours) {
    if (placeholder(m.player1_name) || placeholder(m.player2_name)) continue
    if (sameName(f.first, m.player1_name) && sameName(f.second, m.player2_name)) hits.push({ m, flipped: false })
    else if (sameName(f.second, m.player1_name) && sameName(f.first, m.player2_name)) hits.push({ m, flipped: true })
  }
  return hits.length === 1 ? hits[0] : null
}

/**
 * Brings one tournament up to date. Safe to run as often as you like: a result
 * already recorded is never overwritten, so a correction made by hand stands.
 */
export async function syncFeed(admin: SupabaseClient, tournamentId: string, now = new Date()): Promise<FeedReport> {
  const report: FeedReport = { at: now.toISOString(), matched: 0, results: [], live: 0, times: 0, names: [], attention: [], log: [] }
  let earlier: FeedReport['log'] = []
  try {
    const { data: t } = await admin.from('tournaments').select('feed_key, start_date, end_date, feed_report').eq('id', tournamentId).single()
    earlier = (t?.feed_report as FeedReport | null)?.log ?? []
    if (!t?.feed_key) throw new Error('Choose the tournament in the feed first.')

    // From the start (so a gap in the checks catches itself up) to two days out.
    const from = new Date(`${t.start_date}T00:00:00Z`); from.setUTCDate(from.getUTCDate() - 1)
    const until = new Date(now); until.setUTCDate(until.getUTCDate() + 2)
    const last = new Date(`${t.end_date}T00:00:00Z`); last.setUTCDate(last.getUTCDate() + 2)
    const to = until < from ? new Date(from.getTime() + 3 * 86_400_000) : until > last ? last : until
    const feed = await fetchFeed(t.feed_key, day(from), day(to))

    const { data: rounds, error: roundsError } = await admin
      .from('rounds').select('id, name, sort_order').eq('tournament_id', tournamentId).order('sort_order')
    if (roundsError) throw new Error(roundsError.message)
    if (!rounds?.length) throw new Error('Import the draw first.')

    // Round by round, because each result fills in names the next round needs.
    for (const [i, round] of rounds.entries()) {
      const { data, error } = await admin
        .from('matches')
        .select('id, round_id, bracket_position, player1_name, player2_name, scheduled_start, winner, live_score')
        .eq('round_id', round.id).eq('draw', 'mens').order('bracket_position')
      if (error) throw new Error(error.message)
      const ours = (data ?? []) as OurMatch[]
      if (i === 0) {
        // A cancelled fixture still names the player who pulled out.
        const on = feed.filter(f => !f.cancelled)
        await nameQualifiers(admin, ours, on, report)
        await replaceWithdrawn(admin, ours, on, report, now)
      }
      for (const f of feed) await apply(admin, round.name, f, ours, report, now)
    }
  } catch (e) {
    report.error = e instanceof Error ? e.message : 'The check failed.'
  }
  report.log = [...[...report.names, ...report.results].map(text => ({ at: report.at, text })), ...earlier].slice(0, 40)
  await admin.from('tournaments').update({ feed_synced_at: report.at, feed_report: report }).eq('id', tournamentId)
  return report
}

/** The draw comes out before qualifying ends, so the first round starts with "Qualifier" slots. */
async function nameQualifiers(admin: SupabaseClient, ours: OurMatch[], feed: FeedMatch[], report: FeedReport) {
  for (const m of ours) {
    if (m.winner) continue
    const p1 = placeholder(m.player1_name); const p2 = placeholder(m.player2_name)
    if (p1 === p2) continue
    const known = p1 ? m.player2_name : m.player1_name
    const hits = feed.filter(f => f.outcome !== 'walkover' && (sameName(f.first, known) || sameName(f.second, known)))
    // Direct entrants play no qualifying, so their earliest match is this one.
    const f = hits.sort((a, b) => (a.start ?? '9').localeCompare(b.start ?? '9'))[0]
    if (!f) continue
    const name = sameName(f.first, known) ? f.second : f.first
    if (!name || placeholder(name)) continue
    const column = p1 ? 'player1_name' : 'player2_name'
    const { error } = await admin.from('matches').update({ [column]: name }).eq('id', m.id).is('winner', null)
    if (error) continue
    m[column] = name
    report.names.push(`Qualifier is ${name}, playing ${strip(known)}`)
  }
}

/**
 * A late withdrawal: the feed has one of our players about to face someone who
 * isn't in our draw. The newcomer takes the slot, and picks on that slot go
 * with it; everyone can still change theirs until the match locks.
 */
async function replaceWithdrawn(admin: SupabaseClient, ours: OurMatch[], feed: FeedMatch[], report: FeedReport, now: Date) {
  const everyone = ours.flatMap(m => [m.player1_name, m.player2_name]).filter(n => !placeholder(n))
  for (const m of ours) {
    if (m.winner || new Date(m.scheduled_start) <= now || placeholder(m.player1_name) || placeholder(m.player2_name)) continue
    for (const column of ['player1_name', 'player2_name'] as const) {
      const stays = column === 'player1_name' ? m.player2_name : m.player1_name
      const out = m[column]
      // Anyone the feed still lists hasn't withdrawn.
      if (feed.some(f => sameName(f.first, out) || sameName(f.second, out))) continue
      // Only a match still to be played: a qualifier's earlier rounds are in the feed too.
      const hits = feed.filter(f => f.outcome === 'none' && !f.live && f.start && new Date(f.start) > now
        && (sameName(f.first, stays) || sameName(f.second, stays)))
      if (hits.length !== 1) continue
      const incoming = sameName(hits[0].first, stays) ? hits[0].second : hits[0].first
      if (!incoming || placeholder(incoming) || everyone.some(n => sameName(incoming, n))) continue
      const { error } = await admin.from('matches').update({ [column]: incoming }).eq('id', m.id).is('winner', null)
      if (error) continue
      m[column] = incoming
      report.names.push(`${strip(out)} is out. ${incoming} now plays ${strip(stays)}`)
      break
    }
  }
}

async function apply(admin: SupabaseClient, round: string, f: FeedMatch, ours: OurMatch[], report: FeedReport, now: Date) {
  const hit = pair(f, ours)
  if (!hit) return
  report.matched++
  const { m, flipped } = hit
  const label = `${round}: ${strip(m.player1_name)} v ${strip(m.player2_name)}`
  const mine = (s: 'first' | 'second') => ((s === 'first') !== flipped ? 'player1' : 'player2') as 'player1' | 'player2'

  if (m.winner) {
    if (f.winner && f.outcome !== 'none' && mine(f.winner) !== m.winner) {
      report.attention.push(`${label}. The feed has the other player winning. Yours has been kept.`)
    }
    return
  }

  if (f.cancelled) {
    report.attention.push(`${label}. Cancelled in the feed, with no replacement yet. If it was a walkover, enter it yourself.`)
    return
  }

  if (f.winner && f.outcome === 'unclear') {
    report.attention.push(`${label}. Over, but marked “${f.status || 'blank'}”. Enter this one yourself.`)
  }

  if (f.winner && (f.outcome === 'finished' || f.outcome === 'retired' || f.outcome === 'walkover')) {
    const winner = mine(f.winner)
    const walkover = f.outcome === 'walkover'
    const score = walkover ? 'w/o' : `${scoreline(f, f.winner)}${f.outcome === 'retired' ? ' ret.' : ''}`.trim()
    // Only ever fills an empty result, even if someone enters it at the same moment.
    const { data, error } = await admin.from('matches')
      .update({ winner, score, live_score: null, ...(walkover ? { no_points: true } : {}) })
      .eq('id', m.id).is('winner', null).select('id')
    if (error) { report.attention.push(`${label}. ${error.message}`); return }
    if (!data?.length) return
    m.winner = winner
    report.results.push(`${label}: ${strip(winner === 'player1' ? m.player1_name : m.player2_name)} ${score}`)
    await advanceBracket(admin, m.id, winner)
    return
  }

  const update: Record<string, string | null> = {}
  const locksAt = new Date(m.scheduled_start)
  if (f.live) {
    report.live++
    const score = scoreline(f, flipped ? 'second' : 'first') || 'Starting'
    if (score !== m.live_score) update.live_score = score
    // On court ahead of schedule: close picks now.
    if (locksAt > now) update.scheduled_start = now.toISOString()
  } else {
    if (m.live_score && !f.winner) update.live_score = null
    // Follow the schedule while picks are open. Once a match has locked it
    // stays locked, or a rain delay would let people change their minds.
    if (f.start && locksAt > now && new Date(f.start).getTime() !== locksAt.getTime()) {
      update.scheduled_start = new Date(f.start) > now ? f.start : now.toISOString()
      report.times++
    }
  }
  if (Object.keys(update).length) {
    const { error } = await admin.from('matches').update(update).eq('id', m.id).is('winner', null)
    if (error) report.attention.push(`${label}. ${error.message}`)
  }
}

export interface FeedComparison {
  error?: string
  feed?: string
  /** Matches we have a result for, and how many of those the feed also has. */
  ours: number
  found: number
  sameWinner: number
  sameScore: number
  /** Every way the feed labels a match, and how often. */
  labels: { label: string; count: number; example: string }[]
  differences: string[]
  /** In the feed, but not matched to one of ours. */
  spare: string[]
}

/** Lines the feed up against results already recorded. Reads only: nothing is saved. */
export async function compareFeed(admin: SupabaseClient, tournamentId: string): Promise<FeedComparison> {
  const out: FeedComparison = { ours: 0, found: 0, sameWinner: 0, sameScore: 0, labels: [], differences: [], spare: [] }
  try {
    const { data: t } = await admin.from('tournaments').select('name, feed_key, feed_name, start_date, end_date').eq('id', tournamentId).single()
    if (!t) throw new Error('Tournament not found.')
    let key = t.feed_key as string | null
    out.feed = t.feed_name ?? undefined
    if (!key) {
      const plain = (n: string) => n.replace(/\b\d{4}\b|\bATP\b/gi, '').trim().toLowerCase()
      const found = await findTournaments(t.name)
      const pick = found.find(f => plain(f.name) === plain(t.name)) ?? (found.length === 1 ? found[0] : undefined)
      if (!pick) throw new Error(found.length ? `Several tournaments fit: ${found.map(f => f.name).join(', ')}. Choose one above first.` : 'The feed has no tournament by that name.')
      key = pick.key; out.feed = pick.name
    }
    const from = new Date(`${t.start_date}T00:00:00Z`); from.setUTCDate(from.getUTCDate() - 1)
    const to = new Date(`${t.end_date}T00:00:00Z`); to.setUTCDate(to.getUTCDate() + 2)
    const feed = await fetchFeed(key, day(from), day(to))

    const { data, error } = await admin.from('matches')
      .select('id, round_id, bracket_position, player1_name, player2_name, scheduled_start, winner, live_score, score, rounds!inner(name, sort_order, tournament_id)')
      .eq('rounds.tournament_id', tournamentId).eq('draw', 'mens').not('winner', 'is', null)
    if (error) throw new Error(error.message)
    const ours = (data ?? []) as unknown as (OurMatch & { score: string | null; rounds: { name: string; sort_order: number } })[]
    ours.sort((a, b) => a.rounds.sort_order - b.rounds.sort_order || (a.bracket_position ?? 0) - (b.bracket_position ?? 0))
    out.ours = ours.length

    const labels = new Map<string, { count: number; example: string }>()
    const byMatch = new Map<string, { f: FeedMatch; flipped: boolean }>()
    for (const f of feed) {
      const label = `${f.status || 'blank'}, read as ${f.outcome === 'none' ? (f.live ? 'on court' : 'not over') : f.outcome}`
      const seen = labels.get(label)
      if (seen) seen.count++
      else labels.set(label, { count: 1, example: `${f.first} v ${f.second} ${scoreline(f, 'first')}`.trim() })
      const hit = pair(f, ours)
      if (hit && !f.cancelled) byMatch.set(hit.m.id, { f, flipped: hit.flipped })
      else out.spare.push(`${f.start?.slice(0, 10) ?? 'No date'}: ${f.first} v ${f.second} ${scoreline(f, 'first')} (${f.status || 'blank'})`)
    }
    out.labels = [...labels].map(([label, v]) => ({ label, ...v })).sort((a, b) => b.count - a.count)

    for (const m of ours) {
      const label = `${m.rounds.name}: ${strip(m.player1_name)} v ${strip(m.player2_name)}`
      const hit = byMatch.get(m.id)
      if (!hit) { out.differences.push(`${label}. Not found in the feed.`); continue }
      out.found++
      const { f, flipped } = hit
      const winner = f.winner && ((f.winner === 'first') !== flipped ? 'player1' : 'player2')
      if (winner === m.winner) out.sameWinner++
      else out.differences.push(`${label}. Winner differs: the feed says ${winner ? strip(m[`${winner}_name`]) : 'nobody'} (${f.status || 'blank'}).`)
      const theirs = f.outcome === 'walkover' ? 'w/o' : f.winner ? scoreline(f, f.winner) : ''
      if (theirs === (m.score ?? '').replace(/\s*(ret\.?|\(r\))$/i, '').trim()) out.sameScore++
      else if (winner === m.winner) out.differences.push(`${label}. Score differs: ours ${m.score || 'blank'}, feed ${theirs || 'blank'} (${f.status || 'blank'}).`)
    }
  } catch (e) {
    out.error = e instanceof Error ? e.message : 'The comparison failed.'
  }
  return out
}
