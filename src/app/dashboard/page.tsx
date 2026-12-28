import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { currentUserId } from '@/lib/current-user'
import { redirect } from 'next/navigation'
import { computeScores } from '@/lib/scoring'
import { placings, placeLabel, prizeFor, tiebreakGaps, NO_GAPS, type Gaps } from '@/lib/standings'
import { tiebreakerStatus } from '@/lib/tiebreaker-lock'
import RankChart, { RankSeriesData } from '@/components/charts/RankChart'
import LockCountdown from '@/components/LockCountdown'
import { prizes, money, PLACE_LABELS } from '@/lib/prize'
import { fetchMe, CUP_MIN_TIPPERS } from '@/lib/org'
import { AppHeader } from '@/components/company/AppHeader'
import { winOdds, formatChance } from '@/lib/win-odds'
import { buildRecap } from '@/lib/recap'
import WinnerCelebration from '@/components/WinnerCelebration'
import { buildFacts } from '@/lib/copy/dashboard-facts'
import { TabBar } from '@/components/TabBar'
import { LiveRefresh } from '@/components/LiveRefresh'
import { OnCourtNow, type CourtMatch } from '@/components/OnCourtNow'
import { anythingLive } from '@/lib/live'
import { fetchPlayers } from '@/lib/players'
import Link from 'next/link'
import { dashboardHeadline, HeadlineState } from '@/lib/copy/dashboard-headline'
import { dashboardBody, BodyState } from '@/lib/copy/dashboard-body'
import { AEST_TZ, AEST_LABEL, aestDayKey } from '@/lib/time'
import { fetchTipsForTournament, fetchFiledCounts } from '@/lib/tips'

interface Round {
  id: string
  name: string
  points_per_correct_tip: number
  sort_order: number
}

interface Match {
  id: string
  round_id: string
  winner: string | null
  no_points: boolean
  scheduled_start: string
  player1_name: string
  player2_name: string
  score: string | null
  live_score: string | null
  draw: string
}

interface Tip {
  user_id: string
  match_id: string
  predicted_winner: string
}

interface RoundBreakdown {
  round: Round
  points: number
  correct: number
  tipped: number
  resulted: number
  total: number
  state: 'done' | 'live' | 'pending'
}

interface CupRow {
  org_id: string
  company: string
  tippers: number
  avg_points: number | string
  is_mine: boolean
}

const ROUND_LONG: Record<string, string> = {
  R128: 'Round of 128', R64: 'Round of 64', R32: 'Round of 32',
  R16: 'Round of 16', QF: 'Quarter-finals', SF: 'Semi-finals', F: 'The Final',
}

const TOURNAMENT_INFO: Record<string, { city: string; surface: string }> = {
  'australian-open': { city: 'Melbourne', surface: 'hard court' },
  'roland-garros': { city: 'Paris', surface: 'clay' },
  'french-open': { city: 'Paris', surface: 'clay' },
  'italian-open': { city: 'Rome', surface: 'clay' },
  'madrid-open': { city: 'Madrid', surface: 'clay' },
  'wimbledon': { city: 'London', surface: 'grass' },
  'us-open': { city: 'New York', surface: 'hard court' },
  'miami-open': { city: 'Miami', surface: 'hard court' },
  'indian-wells': { city: 'Indian Wells', surface: 'hard court' },
}

function tournamentMeta(slug: string | null | undefined, name: string): { city: string; surface: string } {
  if (slug) {
    for (const key of Object.keys(TOURNAMENT_INFO)) {
      if (slug.includes(key)) return TOURNAMENT_INFO[key]
    }
  }
  return { city: name.split(' ')[0] ?? 'the tournament', surface: 'court' }
}

function stripSeed(name: string) {
  return name.replace(/\s*\[.*?\]/, '').trim()
}

function fmtCountdown(ms: number) {
  if (ms <= 0) return null
  const totalMin = Math.floor(ms / 60_000)
  const h = Math.floor(totalMin / 60)
  const m = totalMin % 60
  if (h >= 24) return `${Math.floor(h / 24)}d ${h % 24}h`
  if (h > 0) return `${h}h ${m}m`
  return `${m}m`
}

function fmtClock(date: Date) {
  return date.toLocaleTimeString('en-AU', { timeZone: AEST_TZ, hour: 'numeric', minute: '2-digit', hour12: false })
}

function isTbdName(name: string) {
  return !name || name.trim().toUpperCase() === 'TBD'
}

function fmtLockTime(date: Date) {
  // Lowercase the meridiem only — lowercasing the whole string took the
  // weekday with it ("sat 11 pm").
  const weekday = date.toLocaleDateString('en-AU', { timeZone: AEST_TZ, weekday: 'short' })
  const time = date.toLocaleTimeString('en-AU', { timeZone: AEST_TZ, hour: 'numeric', hour12: true }).toLowerCase()
  return `${weekday} ${time} ${AEST_LABEL}`
}

function RecapLine({ children }: { children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-3">
      <span aria-hidden className="mt-[7px] size-[6px] shrink-0 rounded-full bg-[var(--ink-3)]" />
      <span className="text-[14px] leading-[1.5] text-[var(--ink-2)]">{children}</span>
    </li>
  )
}

function ordinalOf(n: number): string {
  const v = n % 100
  if (v >= 11 && v <= 13) return `${n}th`
  return `${n}${['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`
}

const RECAP_ROUND: Record<string, string> = {
  R128: 'round of 128', R64: 'round of 64', R32: 'round of 32',
  R16: 'round of 16', QF: 'quarter-finals', SF: 'semi-finals', F: 'the final',
}

function computeRoundBreakdown(
  userId: string,
  rounds: Round[],
  matches: Match[],
  tips: Tip[],
  now: Date,
): RoundBreakdown[] {
  return rounds.map(round => {
    const roundMatches = matches.filter(m => m.round_id === round.id)
    const resulted = roundMatches.filter(m => m.winner)
    const started = roundMatches.filter(m => new Date(m.scheduled_start) <= now)
    const myTips = tips.filter(t => t.user_id === userId && roundMatches.some(m => m.id === t.match_id))
    const correct = myTips.filter(t => {
      const match = resulted.find(m => m.id === t.match_id)
      return match && !match.no_points && t.predicted_winner === match.winner
    })

    let state: 'done' | 'live' | 'pending' = 'pending'
    if (roundMatches.length > 0 && resulted.length === roundMatches.length) state = 'done'
    else if (started.length > 0) state = 'live'

    return {
      round,
      points: correct.length * round.points_per_correct_tip,
      correct: correct.length,
      tipped: myTips.length,
      resulted: resulted.length,
      total: roundMatches.length,
      state,
    }
  })
}

const AVATAR_COLORS = [
  '#1B4DD8', '#6C5CE7', '#C58A2E', '#C24B2C', '#1F9E8A',
  '#D6497E', '#00643C', '#B08A3E', '#4A8C6A', '#8E6BB0',
]

function initials(name: string) {
  const parts = name.trim().split(/\s+/)
  return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase() || name[0]?.toUpperCase() || '?'
}

// Cumulative points per tipper, round by round — the "progress over time" chart.
function buildRankData(
  users: Array<{ id: string; display_name: string }>,
  rounds: Round[],
  matches: Match[],
  tips: Tip[],
  gaps: Gaps,
): { rows: RankSeriesData[]; pointsByRound: Record<string, Record<string, number>> } {
  const names = users.map(u => u.display_name)
  const rows: RankSeriesData[] = []
  const pointsByRound: Record<string, Record<string, number>> = {}
  const running: Record<string, number> = {}
  names.forEach(n => { running[n] = 0 })

  for (const round of [...rounds].sort((a, b) => a.sort_order - b.sort_order)) {
    const roundMatches = matches.filter(m => m.round_id === round.id && m.winner && !m.no_points)
    if (roundMatches.length === 0) continue

    for (const user of users) {
      const correct = tips.filter(t => {
        if (t.user_id !== user.id) return false
        const match = roundMatches.find(m => m.id === t.match_id)
        return match && t.predicted_winner === match.winner
      })
      running[user.display_name] += correct.length * round.points_per_correct_tip
    }

    // Same order as the standings, but level people get neighbouring spots
    // here rather than one shared one, or their lines would sit exactly on top
    // of each other.
    const rank: Record<string, number> = {}
    placings(users.map(u => ({ id: u.id, name: u.display_name, points: running[u.display_name] })),
      round.name === 'F' ? gaps : NO_GAPS).forEach((p, i) => { rank[p.name] = i + 1 })

    const row: RankSeriesData = { round: round.name }
    names.forEach(n => { row[n] = rank[n] })
    rows.push(row)
    pointsByRound[round.name] = { ...running }
  }

  // A position only means something next to another one, so the chart waits
  // until there are two scored rounds to draw a line between.
  return rows.length > 1 ? { rows, pointsByRound } : { rows: [], pointsByRound: {} }
}

function consensusOf(matchId: string, tips: Tip[]) {
  const ts = tips.filter(t => t.match_id === matchId)
  if (ts.length === 0) return null
  const p1 = ts.filter(t => t.predicted_winner === 'player1').length
  const p2 = ts.length - p1
  const side: 'player1' | 'player2' = p1 >= p2 ? 'player1' : 'player2'
  const pct = Math.round((Math.max(p1, p2) / ts.length) * 100)
  return { side, pct, total: ts.length, nonConsensus: Math.min(p1, p2) }
}

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ celebrate?: string }>
}) {
  const { celebrate } = await searchParams
  const supabase = await createClient()
  // Taken from the proxy's already-verified check rather than asking the auth
  // server a second time on the same request.
  const userId = await currentUserId()
  if (!userId) redirect('/login')
  const user = { id: userId }

  const now = new Date()
  // Copy that rotates daily keys off this, so it turns over at AEST midnight.
  const dayKey = aestDayKey(now)

  // The database sits a long way from where this runs, so every round trip is
  // worth 300ms or more. Anything that does not depend on an earlier answer is
  // fetched alongside it rather than after it.
  const [me, { data: tournament }, { data: userRows }] = await Promise.all([
    fetchMe(supabase, user.id),
    supabase.from('tournaments').select('id, name, slug, start_date').eq('is_active', true).maybeSingle(),
    supabase.from('users').select('id, display_name, avatar_url').order('display_name'),
  ])

  // No company yet (signed up before companies, left one, or was removed):
  // the room would be empty, so send them to pick one.
  if (!me?.org) redirect('/onboarding')
  const org = me.org
  const profile = { display_name: me.display_name, is_admin: me.is_admin }

  const yourName = profile?.display_name?.split(/[.\s@]/)[0] ?? 'mate'

  // ─── Off-season state ───────────────────────────────────────────────
  if (!tournament) {
    const offHeadline = dashboardHeadline({
      hasActiveTournament: false,
      isFirstTimeUser: false,
      rank: null,
      numTippers: 0,
      gap: 0,
      leaderName: '',
      yourName,
      city: '',
      round: '',
      dayKey: aestDayKey(new Date()),
      roundResultedCount: 0,
      tournamentComplete: false,
    })
    return (
      <main className="flex min-h-screen flex-col bg-[var(--paper)]">
        <AppHeader compName={org.comp_name} tournamentName={null} isPlatformAdmin={profile.is_admin} />
        <section className="mx-auto w-full max-w-3xl px-5 py-20 text-center md:px-8">
          <div className="tp-eyebrow mb-3">{offHeadline.kicker}</div>
          <h1 className="font-serif text-[40px] font-bold uppercase leading-[1.02] tracking-[0.01em] md:text-[56px]">
            {offHeadline.line1}
            <br />
            <span className="text-[var(--ink-2)]">{offHeadline.line2}</span>
          </h1>
        </section>
        <TabBar />
      </main>
    )
  }

  // ─── Active tournament — pull data ──────────────────────────────────
  // Matches come back nested inside their round, which saves a round trip, and
  // the tips are filtered through the relation so they need only the
  // tournament id — meaning both of these go at once instead of in sequence.
  const [{ data: roundData }, tips, { data: calls }] = await Promise.all([
    supabase
      .from('rounds')
      .select('id, name, points_per_correct_tip, sort_order, matches(id, round_id, winner, no_points, scheduled_start, player1_name, player2_name, score, live_score, draw)')
      .eq('tournament_id', tournament.id)
      .order('sort_order'),
    fetchTipsForTournament(supabase, tournament.id),
    supabase.from('tiebreakers').select('user_id, mens_final_total_games').eq('tournament_id', tournament.id),
  ])

  type RoundWithMatches = Round & { matches: Match[] }
  const roundRows = (roundData ?? []) as RoundWithMatches[]
  const rounds: Round[] = roundRows.map(r => ({
    id: r.id, name: r.name,
    points_per_correct_tip: r.points_per_correct_tip, sort_order: r.sort_order,
  }))
  const matches: Match[] = roundRows
    .flatMap(r => r.matches ?? [])
    .sort((a, b) => new Date(a.scheduled_start).getTime() - new Date(b.scheduled_start).getTime())

  const users = (userRows ?? []).map(u => ({ id: u.id, display_name: u.display_name }))
  const avatarMap: Record<string, string | null> = Object.fromEntries(
    (userRows ?? []).map((u: { id: string; avatar_url?: string | null }) => [u.id, u.avatar_url ?? null])
  )
  const { gaps } = tiebreakGaps(rounds, matches, calls ?? [])
  const scores = computeScores(users, matches, rounds, tips, gaps)
  const myIndex = scores.findIndex(s => s.id === user.id)
  const myScore = myIndex !== -1 ? scores[myIndex] : null
  const myRank = myScore?.position ?? null

  // A round worth 0 points is in the draw for the bracket but isn't tipped, so
  // it must not become "the current round" or contribute to tips-in — the
  // dashboard would otherwise tell everyone to go and file 64 picks they can't.
  const tippedRounds = rounds.filter(r => r.points_per_correct_tip > 0)
  const orderedRounds = [...tippedRounds].sort((a, b) => a.sort_order - b.sort_order)
  const roundBreakdown = computeRoundBreakdown(user.id, orderedRounds, matches, tips, now)
  const { rows: chartData, pointsByRound } = buildRankData(users, tippedRounds, matches, tips, gaps)

  // Current round = first round with matches that isn't fully resulted
  const currentRound =
    orderedRounds.find(r => {
      const rm = matches.filter(m => m.round_id === r.id)
      return rm.length > 0 && rm.some(m => !m.winner)
    }) ?? [...orderedRounds].reverse().find(r => matches.some(m => m.round_id === r.id)) ?? orderedRounds[0] ?? null
  const currentRoundLong = currentRound ? (ROUND_LONG[currentRound.name] ?? currentRound.name) : 'Round'

  const currentRoundMatches = currentRound ? matches.filter(m => m.round_id === currentRound.id) : []
  const currentRoundResultedCount = currentRoundMatches.filter(m => m.winner).length
  const myCurrentRoundTips = tips.filter(
    t => t.user_id === user.id && currentRoundMatches.some(m => m.id === t.match_id)
  )
  const tipsInRound = myCurrentRoundTips.length
  const totalInRound = currentRoundMatches.length

  // Next lock = earliest unlocked unresulted match in the current round
  const nextLockMatch = currentRoundMatches
    .filter(m => !m.winner && new Date(m.scheduled_start) > now)
    .sort((a, b) => new Date(a.scheduled_start).getTime() - new Date(b.scheduled_start).getTime())[0]
  const lockMs = nextLockMatch ? new Date(nextLockMatch.scheduled_start).getTime() - now.getTime() : 0
  const lockCountdown = fmtCountdown(lockMs)
  const firstLockClock = nextLockMatch ? fmtLockTime(new Date(nextLockMatch.scheduled_start)) : null

  // Banner status verb (per COPY-PATTERNS Banner status verb table)
  const totalMatchesCurrent = currentRoundMatches.length
  const statusVerb =
    currentRoundResultedCount === totalMatchesCurrent && totalMatchesCurrent > 0
      ? 'complete'
      : currentRoundResultedCount > 0
        ? 'underway'
        : currentRoundMatches.some(m => new Date(m.scheduled_start) <= now)
          ? 'in progress'
          : 'to come'

  const meta = tournamentMeta(tournament.slug, tournament.name)

  // ─── Headline state ─────────────────────────────────────────────────
  const second = scores[myRank === 1 ? 1 : 0]
  const leader = scores[0]
  const gap = myScore && second ? Math.abs(myScore.totalPoints - (myRank === 1 ? second.totalPoints : (leader?.totalPoints ?? 0))) : 0
  const numTippers = scores.length
  const tournamentComplete = orderedRounds.length > 0 &&
    matches.length > 0 &&
    orderedRounds.every(r => {
      const rm = matches.filter(m => m.round_id === r.id)
      return rm.length > 0 && rm.every(m => !!m.winner)
    })
  const isFirstTimeUser = (myScore?.totalTips ?? 0) === 0 && (tips.filter(t => t.user_id === user.id).length === 0)
  const numUnpickedMatches = currentRoundMatches.filter(
    m => new Date(m.scheduled_start) > now && !tips.some(t => t.user_id === user.id && t.match_id === m.id)
  ).length

  // Tied for first
  const tiedAtTop =
    myRank === 1 && leader && leader.shared
  const tiedOthers = tiedAtTop
    ? scores.filter(s => s.position === 1 && s.id !== user.id).map(s => s.display_name)
    : []

  const headlineState: HeadlineState = {
    hasActiveTournament: true,
    isFirstTimeUser,
    rank: myRank,
    numTippers,
    gap,
    leaderName: leader?.display_name ?? 'the leader',
    yourName,
    city: meta.city,
    round: currentRoundLong,
    dayKey,
    roundResultedCount: currentRoundResultedCount,
    tournamentComplete,
    tiedAtTop: !!tiedAtTop,
    tiedNames: tiedOthers,
    tiedPoints: leader?.totalPoints,
    finalPoints: tournamentComplete ? leader?.totalPoints : undefined,
    numUnpickedMatches,
    locksIn: lockCountdown ?? undefined,
  }
  const headline = dashboardHeadline(headlineState)

  // ─── Body state ─────────────────────────────────────────────────────
  const resultedRoundBreakdown = roundBreakdown.filter(r => r.resulted > 0)
  const r1 = resultedRoundBreakdown[0] ?? null
  const r2 = resultedRoundBreakdown[1] ?? null
  const currentRoundIdx = currentRound ? orderedRounds.findIndex(r => r.id === currentRound.id) : -1
  const nextRound = currentRoundIdx >= 0 ? orderedRounds[currentRoundIdx + 1] ?? null : null

  // Lead match = first locked (or pre-lock if none locked) currentRound match
  const leadMatch =
    currentRoundMatches.find(m => new Date(m.scheduled_start) <= now && !m.winner) ??
    currentRoundMatches.find(m => !m.winner) ??
    null
  const leadConsensus = leadMatch ? consensusOf(leadMatch.id, tips) : null
  const leadConsensusPlayer = leadMatch && leadConsensus
    ? (leadConsensus.side === 'player1' ? stripSeed(leadMatch.player1_name) : stripSeed(leadMatch.player2_name))
    : null

  const leaderScore = scores[0]
  const leaderAccuracy = leaderScore && leaderScore.judgedTips > 0
    ? Math.round((leaderScore.correctTips / leaderScore.judgedTips) * 100)
    : null
  const secondScore = scores[1]
  const secondAccuracy = secondScore && secondScore.judgedTips > 0
    ? Math.round((secondScore.correctTips / secondScore.judgedTips) * 100)
    : null
  const myAccuracy = myScore && myScore.judgedTips > 0
    ? Math.round((myScore.correctTips / myScore.judgedTips) * 100)
    : null

  const bodyState: BodyState = {
    hasActiveTournament: true,
    isFirstTimeUser,
    rank: myRank,
    numTippers,
    yourName,
    leaderName: leader?.display_name ?? 'The leader',
    secondName: secondScore?.display_name ?? null,
    points: myScore?.totalPoints ?? 0,
    leaderPts: leader?.totalPoints ?? 0,
    gap,
    leaderAccuracy,
    secondAccuracy,
    secondTipped: secondScore?.totalTips ?? 0,
    accuracy: myAccuracy,
    tipped: myScore?.totalTips ?? 0,
    city: meta.city,
    surface: meta.surface,
    dayKey,
    round: currentRoundLong,
    roundResultedCount: currentRoundResultedCount,
    currentRoundMatchCount: currentRoundMatches.length,
    firstRoundName: r1 ? (ROUND_LONG[r1.round.name] ?? r1.round.name) : null,
    secondRoundName: r2 ? (ROUND_LONG[r2.round.name] ?? r2.round.name) : null,
    r1Correct: r1?.correct ?? null,
    r1Total: r1?.resulted ?? null,
    r2Correct: r2?.correct ?? null,
    r2Total: r2?.resulted ?? null,
    nextRound: nextRound ? (ROUND_LONG[nextRound.name] ?? nextRound.name) : null,
    nextRoundPts: nextRound?.points_per_correct_tip ?? null,
    leadMatchP1: leadMatch ? stripSeed(leadMatch.player1_name) : null,
    leadMatchP2: leadMatch ? stripSeed(leadMatch.player2_name) : null,
    consensus: leadConsensusPlayer,
    consensusPct: leadConsensus?.pct ?? null,
    nonConsensusCount: leadConsensus?.nonConsensus ?? null,
    leadMatchLockTime: leadMatch ? fmtLockTime(new Date(leadMatch.scheduled_start)) : null,
    firstLock: firstLockClock,
    nMatches: currentRoundMatches.length,
    nUnpicked: numUnpickedMatches,
    nAbove: myRank ? myRank - 1 : null,
    tournamentComplete,
    nRoundsLeft: orderedRounds.length - Math.max(0, currentRoundIdx),
  }
  const body = dashboardBody(bodyState)

  const finalRoundId = rounds.find(r => r.name === 'F')?.id
  const finalStatus = tiebreakerStatus(matches.find(m => m.round_id === finalRoundId && m.draw === 'mens'), now)

  // ─── Order of play ──────────────────────────────────────────────────
  const orderOfPlay = currentRoundMatches
    .filter(m => !m.winner)
    .slice(0, 6)

  // ─── Presentation (skin) — derived view data, no scoring changes ─────
  const hasAnyResults = matches.some(m => m.winner)

  // Stable avatar colour per tipper (by name order)
  const userColor: Record<string, string> = {}
  users.forEach((u, i) => { userColor[u.id] = AVATAR_COLORS[i % AVATAR_COLORS.length] })

  // Points each tipper earned in the current round (for the "+N R16" chips).
  // Reuses the pure scoring fn scoped to the current round — no scoring change.
  const crScoreMap: Record<string, number> = {}
  if (currentRound) {
    for (const s of computeScores(users, currentRoundMatches, [currentRound], tips)) {
      crScoreMap[s.id] = s.totalPoints
    }
  }
  const currentRoundHasResults = currentRoundResultedCount > 0
  const currentRoundMyPoints = currentRound
    ? (roundBreakdown.find(r => r.round.id === currentRound.id)?.points ?? 0)
    : 0
  const unresolvedInRound = currentRoundMatches.filter(m => !m.winner).length

  const stats: StatCardData[] = [
    {
      label: 'Your rank',
      value: myScore ? placeLabel(myScore) : '—',
      sub: `/ ${numTippers}`,
      caption: myRank != null ? `of ${numTippers} tippers` : 'not ranked yet',
      color: 'var(--ink)',
    },
    {
      label: 'Your points',
      value: hasAnyResults ? String(myScore?.totalPoints ?? 0) : '—',
      sub: '',
      // The caption describes the current round, so it can't just say
      // 'no points yet' when the total above it is non-zero.
      caption: currentRoundHasResults
        ? `+${currentRoundMyPoints} in the ${currentRoundLong}`
        : hasAnyResults
          ? `nothing from the ${currentRoundLong} yet`
          : 'no points yet',
      color: 'var(--ink)',
    },
    {
      label: 'Behind leader',
      value: !hasAnyResults ? '—' : myRank === 1 ? `+${gap}` : `−${gap}`,
      sub: '',
      caption: myRank === 1 ? "you're out front" : `${leader?.display_name ?? 'leader'} out front`,
      color: 'var(--blue)',
    },
    {
      label: 'Accuracy',
      value: myAccuracy != null ? `${myAccuracy}%` : '—',
      sub: '',
      caption: myScore && myScore.judgedTips > 0
        ? `${myScore.correctTips} of ${myScore.judgedTips} judged`
        : 'no results yet',
      color: 'var(--ink)',
    },
  ]

  const heroStatus = `${tipsInRound}/${totalInRound} tips in${lockCountdown ? ` · locks in ${lockCountdown}` : ''}`

  // How much of the room still has picks to file. This follows the round people
  // can actually file for, which is not always the round being played: once a
  // round locks it stays "current" until its last result lands, and keying off
  // that hides this panel exactly when the next round needs filing.
  //
  // Only counts matches fileable right now — unlocked, undecided, and both
  // players known — so a round with TBD slots can still reach zero outstanding.
  const isFileable = (m: Match) =>
    !m.winner &&
    new Date(m.scheduled_start) > now &&
    !isTbdName(m.player1_name) &&
    !isTbdName(m.player2_name)

  const filingRound =
    orderedRounds.find(r => matches.some(m => m.round_id === r.id && isFileable(m))) ?? null
  const filingRoundLong = filingRound
    ? (ROUND_LONG[filingRound.name] ?? filingRound.name)
    : currentRoundLong
  const fileableMatchIds = new Set(
    (filingRound ? matches.filter(m => m.round_id === filingRound.id && isFileable(m)) : []).map(m => m.id)
  )
  // Counted with the service role on purpose — see fetchFiledCounts. Reading
  // `tips` here would show every other member on zero, because their picks on
  // an unlocked match are hidden from everyone but an admin.
  const filedCounts = fileableMatchIds.size === 0
    ? new Map<string, number>()
    : await fetchFiledCounts(createAdminClient(), [...fileableMatchIds], org.id)
  const roomProgress = fileableMatchIds.size === 0
    ? null
    : users
        .map(u => ({
          id: u.id,
          name: u.display_name,
          filed: filedCounts.get(u.id) ?? 0,
          isMe: u.id === user.id,
        }))
        // Most filed first: it reads as a race rather than a list of laggards,
        // while still putting anyone on zero where they can see themselves.
        .sort((a, b) => b.filed - a.filed || a.name.localeCompare(b.name))
  const fileableCount = fileableMatchIds.size
  const pot = prizes(users.length, org.entry_fee, org.prize_split)
  // Where this company sits in the Company Cup — aggregates only, see 0006.
  const { data: cupRows } = await supabase.rpc('company_cup', { p_tournament: tournament.id })
  const cup = ((cupRows ?? []) as CupRow[])
    .filter(r => r.tippers > 0)
    .sort((a, b) => Number(b.avg_points) - Number(a.avg_points) || b.tippers - a.tippers)
  const rankedCup = cup.filter(r => r.tippers >= CUP_MIN_TIPPERS)
  const myCupIndex = rankedCup.findIndex(r => r.is_mine)
  const myCup = cup.find(r => r.is_mine) ?? null
  // Chance of finishing first, simulated from where everyone stands and what
  // they have already committed to. See src/lib/win-odds.ts for the model.
  const oddsById = new Map(
    winOdds({ users, rounds: tippedRounds, matches, tips, now }).map(o => [o.userId, o])
  )
  const recap = buildRecap({ userId: user.id, users, rounds: tippedRounds, matches, tips, gaps })
  // ?celebrate=1 lets an admin see the end-of-tournament overlay before the
  // tournament ends. Without it the thing is untestable until the moment it
  // matters, and it only shows twice.
  const celebratePreview = celebrate === '1' && !!profile?.is_admin
  const myPrize = recap && myScore ? prizeFor(myScore, recap.sharing, pot.payouts) : null
  const facts = buildFacts({ users, rounds, matches, tips, now })
  const nextLockAt = filingRound
    ? matches
        .filter(m => fileableMatchIds.has(m.id))
        .map(m => m.scheduled_start)
        .sort()[0] ?? null
    : null
  const roomOutstanding = roomProgress ? roomProgress.filter(r => r.filed < fileableCount).length : null

  const roundName = new Map(rounds.map(r => [r.id, r.name]))
  const myPick = new Map(tips.filter(t => t.user_id === user.id).map(t => [t.match_id, t.predicted_winner]))
  const onCourt: CourtMatch[] = matches
    .filter(m => m.live_score && !m.winner)
    .sort((a, b) => a.scheduled_start.localeCompare(b.scheduled_start) || a.id.localeCompare(b.id))
    .map(m => ({
      id: m.id, round: roundName.get(m.round_id) ?? '', player1_name: m.player1_name, player2_name: m.player2_name,
      live_score: m.live_score!, pick: (myPick.get(m.id) as 'player1' | 'player2' | undefined) ?? null,
    }))
  const courtPlayers = await fetchPlayers(supabase, onCourt.flatMap(m => [m.player1_name, m.player2_name]))


  return (
    <main className="flex min-h-screen flex-col bg-[var(--paper)]">
      <AppHeader compName={org.comp_name} tournamentName={tournament.name} isPlatformAdmin={profile.is_admin} />

      {(tournamentComplete || (celebratePreview && recap)) && recap && leader && (
        <WinnerCelebration
          tournamentId={tournament.id}
          tournamentName={tournament.name}
          position={recap.position}
          players={recap.players}
          points={recap.points}
          winnerName={scores.filter(s => s.position === 1).map(s => s.display_name).join(' and ')}
          prize={myPrize}
          preview={celebratePreview}
        />
      )}

      {/* Hero */}
      <section className="uso-hero relative overflow-hidden px-5 py-8 text-white md:px-8 md:py-11">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-y-0 right-0 hidden w-1/2 md:block"
          style={{
            backgroundImage:
              'linear-gradient(90deg, rgba(255,255,255,0.08) 1px, transparent 1px), linear-gradient(rgba(255,255,255,0.08) 1px, transparent 1px)',
            backgroundSize: '56px 56px',
            maskImage: 'linear-gradient(90deg, transparent, #000 55%)',
            WebkitMaskImage: 'linear-gradient(90deg, transparent, #000 55%)',
          }}
        />
        <div className="tp-wrap relative flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5 text-[11px] font-semibold uppercase tracking-[0.2em]" style={{ color: '#B9CBF2' }}>
              <span>{tournament.name}</span>
              <span aria-hidden className="size-[7px] shrink-0 rounded-full bg-[var(--spark)]" />
              <span className="truncate">{meta.city}</span>
            </div>
            <h1 className="mt-2 font-serif text-[32px] font-bold leading-[1] tracking-[0.005em] md:text-[46px]">
              {headline.line1}{headline.line2 ? ` ${headline.line2}` : ''}
            </h1>
            {body.paragraphs[0]?.text && (
              <p className="mt-3 max-w-xl text-[14px] leading-[1.5]" style={{ color: '#DDE6FA' }}>
                {body.paragraphs[0].text}
              </p>
            )}
            <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
              <span className="text-[13px] font-medium tabular-nums" style={{ color: '#B9CBF2' }}>{heroStatus}</span>
              {nextLockAt && <LockCountdown target={nextLockAt} />}
            </div>
            {roomOutstanding !== null && (
              <div className="mt-1.5 text-[13px]" style={{ color: '#B9CBF2' }}>
                {roomOutstanding === 0
                  ? `The whole room is in — all ${users.length} tippers have filed.`
                  : `${roomOutstanding} of ${users.length} ${roomOutstanding === 1 ? 'tipper' : 'tippers'} still to file.`}
              </div>
            )}
          </div>
          <span
            className="hidden shrink-0 items-center gap-2 rounded-full px-3.5 py-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-white md:inline-flex"
            style={{ background: 'rgba(255,255,255,0.16)', border: '1px solid rgba(255,255,255,0.22)' }}
          >
            <span aria-hidden className="size-2 rounded-full bg-[var(--spark)]" />
            {currentRoundLong} · {statusVerb}
          </span>
        </div>
      </section>

      <LiveRefresh active={anythingLive(matches, now)} />
      <OnCourtNow matches={onCourt} players={courtPlayers} slug={tournament.slug} />

      {/* Stat cards */}
      <section className="tp-wrap px-5 pt-6 md:px-8">
        <div className="grid grid-cols-2 gap-3.5 md:grid-cols-4">
          {stats.map(s => <StatCard key={s.label} {...s} />)}
        </div>
      </section>

      {/* Worth knowing */}
      {facts.length > 0 && (
        <section className="tp-wrap px-5 pt-5 md:px-8">
          <div className="tp-card p-5 md:px-6">
            <div className="mb-3 flex items-baseline justify-between border-b border-[var(--rule)] pb-3">
              <h2 className="m-0 font-serif text-[20px] font-bold uppercase tracking-[0.04em]">Worth knowing</h2>
              <span aria-hidden className="size-[9px] rounded-full bg-[var(--spark)]" />
            </div>
            <ul className="m-0 list-none space-y-2.5 p-0">
              {facts.map((f, i) => (
                <li key={i} className="flex items-start gap-3">
                  <span
                    aria-hidden
                    className="mt-[7px] size-[6px] shrink-0 rounded-full"
                    style={{ background: i === 0 ? 'var(--brick)' : 'var(--ink-3)' }}
                  />
                  <span className="text-[14px] leading-[1.5] text-[var(--ink-2)]">{f}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {/* Your tournament */}
      {recap && recap.judged > 0 && (
        <section className="tp-wrap px-5 pt-5 md:px-8">
          <div className="tp-card p-5 md:px-6">
            <div className="mb-4 flex items-baseline justify-between border-b border-[var(--rule)] pb-3">
              <h2 className="m-0 font-serif text-[20px] font-bold uppercase tracking-[0.04em]">
                {tournamentComplete ? 'Your tournament' : 'Your tournament so far'}
              </h2>
              <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--ink-3)]">
                {recap.judged} tips judged
              </span>
            </div>

            <ul className="m-0 list-none space-y-2.5 p-0">
              {recap.bestRound && recap.bestRound.points > 0 && (
                <li className="flex items-start gap-3">
                  <span aria-hidden className="mt-[7px] size-[6px] shrink-0 rounded-full bg-[var(--brick)]" />
                  <span className="text-[14px] leading-[1.5] text-[var(--ink-2)]">
                    Your best round was the {(RECAP_ROUND[recap.bestRound.name] ?? recap.bestRound.name).replace(/^the /, '')} —
                    {' '}{recap.bestRound.correct} from {recap.bestRound.total}, worth {recap.bestRound.points} points.
                  </span>
                </li>
              )}
              {recap.bestCall && (
                <li className="flex items-start gap-3">
                  <span aria-hidden className="mt-[7px] size-[6px] shrink-0 rounded-full bg-[var(--ink-3)]" />
                  <span className="text-[14px] leading-[1.5] text-[var(--ink-2)]">
                    Your boldest call was {recap.bestCall.winner} over {recap.bestCall.loser} [{recap.bestCall.seed}]
                    {recap.bestCall.alsoHadIt === 0
                      ? ' — nobody else in the room had it.'
                      : ` — ${recap.bestCall.alsoHadIt} ${recap.bestCall.alsoHadIt === 1 ? 'other' : 'others'} had it too.`}
                  </span>
                </li>
              )}
              {recap.againstTheRoom > 0 && (
                <li className="flex items-start gap-3">
                  <span aria-hidden className="mt-[7px] size-[6px] shrink-0 rounded-full bg-[var(--ink-3)]" />
                  <span className="text-[14px] leading-[1.5] text-[var(--ink-2)]">
                    You went against the majority and were proved right {recap.againstTheRoom}
                    {' '}{recap.againstTheRoom === 1 ? 'time' : 'times'}.
                  </span>
                </li>
              )}
              {recap.highestPosition != null && recap.lowestPosition != null
                && recap.highestPosition !== recap.lowestPosition && (
                <li className="flex items-start gap-3">
                  <span aria-hidden className="mt-[7px] size-[6px] shrink-0 rounded-full bg-[var(--ink-3)]" />
                  <span className="text-[14px] leading-[1.5] text-[var(--ink-2)]">
                    You got as high as {ordinalOf(recap.highestPosition)} and as low as {ordinalOf(recap.lowestPosition)}.
                  </span>
                </li>
              )}
              {recap.closest && (
                <RecapLine>
                  {recap.closest.gap === 0
                    ? <>You and {recap.closest.name} are dead level on {recap.points}.</>
                    : <>Your closest rival is {recap.closest.name}, {recap.closest.gap} point{recap.closest.gap === 1 ? '' : 's'}{' '}
                        {recap.closest.above ? 'ahead of you' : 'behind you'}.</>}
                </RecapLine>
              )}
              {recap.talisman && (
                <RecapLine>
                  {recap.talisman.player} has been your best friend, winning {recap.talisman.times} matches you backed them in — more than anyone else.
                </RecapLine>
              )}
              {recap.nemesis && (
                <RecapLine>
                  {recap.nemesis.player} has been your undoing, beating the player you picked {recap.nemesis.times} times.
                </RecapLine>
              )}
              {recap.missed.count > 0 && (
                <RecapLine>
                  You let {recap.missed.count} judged {recap.missed.count === 1 ? 'match' : 'matches'} go by without a tip,
                  {' '}leaving {recap.missed.points} points on the table.
                </RecapLine>
              )}
            </ul>
          </div>
        </section>
      )}

      {/* Prize pool — only when the company plays for money */}
      {pot.fee > 0 && (
      <section className="tp-wrap px-5 pt-4 md:px-8">
        <div className="tp-card flex flex-wrap items-center justify-between gap-x-6 gap-y-3 p-5 md:px-6">
          <div>
            <div className="tp-eyebrow">Prize pool</div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="font-serif text-[34px] font-bold leading-none tabular-nums md:text-[40px]">
                {money(pot.pool)}
              </span>
              <span className="text-[13px] text-[var(--ink-3)]">
                {pot.players} in at {money(pot.fee)}
              </span>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-x-7 gap-y-2">
            {pot.payouts.map((amount, i) => (
              <div key={PLACE_LABELS[i]}>
                <div
                  className="text-[10px] font-semibold uppercase tracking-[0.14em]"
                  style={{ color: i === 0 ? 'var(--brick)' : 'var(--ink-3)' }}
                >
                  {PLACE_LABELS[i]}
                </div>
                <div
                  className="mt-0.5 font-serif font-bold leading-none tabular-nums"
                  style={{ fontSize: i === 0 ? 28 : 21, color: i === 0 ? 'var(--brick)' : 'var(--ink-2)' }}
                >
                  {money(amount)}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>
      )}

      {/* Company Cup teaser */}
      {myCup && (
        <section className="tp-wrap px-5 pt-4 md:px-8">
          <Link href="/cup" className="tp-card group flex flex-wrap items-center justify-between gap-x-6 gap-y-3 p-5 transition-colors hover:border-[var(--blue)] md:px-6">
            <div className="min-w-0">
              <div className="tp-eyebrow tp-eyebrow--brick">The Company Cup</div>
              <div className="mt-1.5 font-serif text-[24px] font-bold uppercase leading-[1.05] md:text-[28px]">
                {myCupIndex >= 0
                  ? myCupIndex === 0
                    ? <>{org.name} lead <span className="text-[var(--blue)]">all {rankedCup.length} companies</span></>
                    : <>{org.name} sit <span className="text-[var(--blue)]">{ordinalOf(myCupIndex + 1)} of {rankedCup.length}</span></>
                  : <>{org.name} need {CUP_MIN_TIPPERS - myCup.tippers} more {CUP_MIN_TIPPERS - myCup.tippers === 1 ? 'tipper' : 'tippers'} to be ranked</>}
              </div>
              <div className="mt-1 text-[13px] text-[var(--ink-3)]">
                {Number(myCup.avg_points).toFixed(1)} avg points across {myCup.tippers} {myCup.tippers === 1 ? 'tipper' : 'tippers'}
                {myCupIndex > 0 && rankedCup[0] ? ` · ${(Number(rankedCup[0].avg_points) - Number(myCup.avg_points)).toFixed(1)} behind ${rankedCup[0].company}` : ''}
              </div>
            </div>
            <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--blue)] group-hover:text-[var(--brick)]">See the ladder →</span>
          </Link>
        </section>
      )}

      {/* Leaderboard + Your rounds */}
      <section className="tp-wrap uso-two-col px-5 pt-5 md:px-8">
        {/* Leaderboard */}
        <div className="tp-card p-5">
          <div className="mb-1 flex items-center justify-between border-b border-[var(--rule)] pb-3">
            <h2 className="m-0 font-serif text-[20px] font-bold uppercase tracking-[0.04em]">Leaderboard</h2>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--olive)]">
              <span aria-hidden className="size-[7px] rounded-full bg-[var(--olive)]" />Live
            </span>
          </div>
          {hasAnyResults && (
            <div className="flex items-center gap-3 px-3 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--ink-3)]">
              <span className="min-w-0 flex-1" />
              <span className="hidden w-12 shrink-0 text-right sm:inline" title="Share of judged tips called correctly">Acc</span>
              <span className="hidden w-12 shrink-0 text-right sm:inline" title="Chance of finishing first">Win</span>
              <span className="w-11 shrink-0 text-right">Pts</span>
            </div>
          )}
          {scores.length === 0 ? (
            <div className="py-6 text-[14px] text-[var(--ink-2)]">No tips judged yet. Standings appear once results land.</div>
          ) : (
            // Everyone is here — scroll rather than making people click through
            // to the standings just to see where they sit.
            <div className="tp-scroll max-h-[336px] overflow-y-auto">
              {scores.map(s => (
                <LeaderRow
                  key={s.id}
                  rank={placeLabel(s)}
                  name={s.display_name}
                  href={`/tournaments/${tournament.slug}/tipper/${s.id}`}
                  initials={initials(s.display_name)}
                  avatarUrl={avatarMap[s.id]}
                  color={userColor[s.id]}
                  points={hasAnyResults ? s.totalPoints : null}
                  accuracy={s.judgedTips > 0 ? s.correctTips / s.judgedTips : null}
                  chance={hasAnyResults ? (oddsById.get(s.id) ?? null) : null}
                  move={currentRoundHasResults ? `+${crScoreMap[s.id] ?? 0} ${currentRound?.name ?? ''}` : null}
                  isMe={s.id === user.id}
                />
              ))}
            </div>
          )}
        </div>

        {/* Your rounds */}
        <div className="tp-card p-5">
          <h2 className="m-0 mb-3.5 font-serif text-[20px] font-bold uppercase tracking-[0.04em]">Your rounds</h2>
          {roundBreakdown.map(r => {
            const long = ROUND_LONG[r.round.name] ?? r.round.name
            const pct = r.resulted > 0 ? Math.round((r.correct / r.resulted) * 100) : 0
            let right = 'to come'
            let rightColor = 'var(--ink-3)'
            let barColor = 'var(--rule)'
            let opacity = 0.5
            if (r.state === 'done') {
              right = `${r.correct}/${r.resulted}`; rightColor = 'var(--ink)'; barColor = 'var(--olive)'; opacity = 1
            } else if (r.state === 'live') {
              right = `${r.correct}/${r.total} · live`; rightColor = 'var(--blue)'; barColor = 'var(--spark)'; opacity = 1
            }
            return (
              <div key={r.round.id} className="mb-3.5" style={{ opacity }}>
                <div className="mb-1.5 flex items-baseline justify-between gap-2">
                  <span className="text-[13px] font-semibold text-[var(--ink)]">
                    {long} <span className="font-medium text-[var(--ink-3)]">· {r.round.points_per_correct_tip} pts</span>
                  </span>
                  <span className="shrink-0 text-[13px] font-semibold tabular-nums" style={{ color: rightColor }}>{right}</span>
                </div>
                <div className="h-1.5 rounded-full bg-[var(--rule)]">
                  <div className="h-full rounded-full" style={{ width: `${pct}%`, background: barColor }} />
                </div>
              </div>
            )
          })}
          <Link
            href={`/tournaments/${tournament.slug}/tiebreaker`}
            className={`mt-4 block border-t border-[var(--rule)] pt-4 ${finalStatus.state === 'waiting' ? 'opacity-60' : ''}`}
          >
            <div className="tp-eyebrow">Tiebreaker</div>
            <div className="mt-1.5 text-[14px] text-[var(--ink-2)]">
              Men&apos;s final games — {finalStatus.state === 'open'
                ? <span className="font-semibold text-[var(--brick)]">set your call →</span>
                : <span className="text-[var(--ink-3)]">{finalStatus.state === 'waiting' ? 'opens once the finalists are known' : 'locked'}</span>}
            </div>
          </Link>
        </div>
      </section>

      {/* Position by round */}
      {chartData.length > 0 && (
        <section className="tp-wrap px-5 pt-5 md:px-8">
          <div className="tp-card p-5 md:px-6">
            <div className="mb-4 flex items-baseline justify-between border-b border-[var(--rule)] pb-3">
              <h2 className="m-0 font-serif text-[20px] font-bold uppercase tracking-[0.04em]">Position by round</h2>
              <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--ink-3)]">you in blue · first at the top</span>
            </div>
            <RankChart
              data={chartData}
              pointsByRound={pointsByRound}
              currentUserName={profile?.display_name ?? ''}
              fieldSize={users.length}
            />
          </div>
        </section>
      )}

      {/* Tips in */}
      {roomProgress && (
        <section className="tp-wrap px-5 pt-5 md:px-8">
          <div className="tp-card p-5 md:px-6">
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-[var(--rule)] pb-3">
              <h2 className="m-0 font-serif text-[20px] font-bold uppercase tracking-[0.04em]">Tips in</h2>
              <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--ink-3)]">
                {filingRoundLong} · {fileableCount} to file
              </span>
            </div>
            <div className="grid grid-cols-1 gap-x-8 gap-y-1 sm:grid-cols-2">
              {roomProgress.map(r => {
                const done = r.filed >= fileableCount
                return (
                  <div
                    key={r.id}
                    className="flex items-center gap-3 rounded-[8px] py-1.5"
                    style={r.isMe ? { background: 'var(--you-bg)', paddingInline: 8, marginInline: -8 } : undefined}
                  >
                    <span className="min-w-0 flex-1 truncate text-[14px]" style={{ fontWeight: r.isMe ? 700 : 500 }}>
                      {r.name}{r.isMe && <span className="font-medium text-[var(--ink-3)]"> · you</span>}
                    </span>
                    <span
                      aria-hidden
                      className="h-1.5 w-16 shrink-0 overflow-hidden rounded-full"
                      style={{ background: 'var(--rule)' }}
                    >
                      <span
                        className="block h-full rounded-full"
                        style={{
                          width: `${Math.round((r.filed / fileableCount) * 100)}%`,
                          background: done ? 'var(--olive)' : 'var(--brick)',
                        }}
                      />
                    </span>
                    <span
                      className="w-14 shrink-0 text-right text-[13px] font-semibold tabular-nums"
                      style={{ color: done ? 'var(--olive)' : r.filed === 0 ? 'var(--ink-3)' : 'var(--ink-2)' }}
                    >
                      {r.filed}/{fileableCount}
                    </span>
                  </div>
                )
              })}
            </div>
          </div>
        </section>
      )}

      {/* Order of play */}
      <section className="tp-wrap px-5 pb-6 pt-5 md:px-8">
        <div className="tp-card p-5 md:px-6">
          <div className="mb-1 flex items-center justify-between border-b border-[var(--rule)] pb-3.5">
            <h2 className="m-0 font-serif text-[20px] font-bold uppercase tracking-[0.04em]">Today&apos;s order of play</h2>
            <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--ink-3)]">
              {orderOfPlay.length || 'no'} {orderOfPlay.length === 1 ? 'match' : 'matches'}
            </span>
          </div>
          {orderOfPlay.length === 0 ? (
            <div className="py-6 text-[14px] text-[var(--ink-2)]">No fixtures listed yet. Check back when the draw lands.</div>
          ) : (
            orderOfPlay.map((m, i) => (
              <OrderRow key={m.id} match={m} tips={tips} userId={user.id} now={now} isLast={i === orderOfPlay.length - 1} />
            ))
          )}
          {unresolvedInRound > orderOfPlay.length && (
            <div className="pt-3.5 text-center text-[13px] text-[var(--ink-2)]">
              <Link href={`/tournaments/${tournament.slug}/picks`} className="font-semibold text-[var(--blue)]">
                + {unresolvedInRound - orderOfPlay.length} more matches →
              </Link>
            </div>
          )}
        </div>
      </section>

      <TabBar tournamentSlug={tournament.slug ?? undefined} />
    </main>
  )
}

// ─── Small UI primitives ─────────────────────────────────────────────

interface StatCardData {
  label: string
  value: string
  sub: string
  caption: string
  color: string
}

function StatCard({ label, value, sub, caption, color }: StatCardData) {
  return (
    <div className="tp-card p-[18px]">
      <div className="text-[11px] font-semibold uppercase tracking-[0.13em] text-[var(--ink-3)]">{label}</div>
      <div className="mt-3 flex items-baseline gap-1.5">
        <span className="font-serif text-[38px] font-bold leading-[0.9] tabular-nums md:text-[42px]" style={{ color }}>{value}</span>
        {sub && <span className="font-serif text-[17px] font-semibold tabular-nums text-[var(--ink-3)]">{sub}</span>}
      </div>
      {caption && <div className="mt-2 text-[12px] text-[var(--ink-3)]">{caption}</div>}
    </div>
  )
}

function LeaderRow({
  rank, name, href, initials, avatarUrl, color, points, accuracy, chance, move, isMe,
}: {
  rank: string
  name: string
  href: string
  initials: string
  avatarUrl: string | null | undefined
  color: string
  points: number | null
  /** Share of judged tips called correctly, 0..1. Null before anything is judged. */
  accuracy: number | null
  chance: { chance: number; alive: boolean } | null
  move: string | null
  isMe: boolean
}) {
  return (
    <Link
      href={href}
      className="mt-1 flex items-center gap-3 rounded-[12px] px-3 py-2.5 hover:bg-[var(--paper-3)]"
      style={isMe ? { background: 'var(--you-bg)', boxShadow: 'inset 3px 0 0 var(--you-line)' } : undefined}
    >
      <span className="w-5 text-center font-serif text-[17px] font-semibold tabular-nums" style={{ color: isMe ? 'var(--brick)' : 'var(--ink-3)' }}>
        {rank}
      </span>
      {avatarUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={avatarUrl}
          alt=""
          style={{ width: 34, height: 34, flexShrink: 0, objectFit: 'cover', borderRadius: '9999px' }}
        />
      ) : (
        <span
          className="flex items-center justify-center rounded-full text-[13px] font-semibold text-white"
          style={{ width: 34, height: 34, flexShrink: 0, background: isMe ? 'var(--brick)' : color }}
        >
          {initials}
        </span>
      )}
      <span className="min-w-0 flex-1 truncate text-[15px] text-[var(--ink)]" style={{ fontWeight: isMe ? 700 : 500 }}>
        {name}
        {isMe && <span className="font-medium text-[var(--ink-3)]"> · you</span>}
      </span>
      {move && (
        <span className="shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold tracking-[0.04em]" style={{ color: 'var(--olive)', background: '#E7F3EC' }}>
          {move}
        </span>
      )}
      {points != null && (
        <span
          className="hidden w-12 shrink-0 text-right text-[12px] tabular-nums text-[var(--ink-3)] sm:inline"
          title="Share of judged tips called correctly"
        >
          {accuracy == null ? '—' : `${Math.round(accuracy * 100)}%`}
        </span>
      )}
      {chance && (
        <span
          className="hidden w-12 shrink-0 text-right text-[12px] font-semibold tabular-nums sm:inline"
          style={{ color: chance.alive && chance.chance >= 0.1 ? 'var(--brick)' : 'var(--ink-3)' }}
          title="Chance of finishing first"
        >
          {formatChance(chance.chance, chance.alive)}
        </span>
      )}
      <span className="w-11 text-right font-serif text-[19px] font-bold tabular-nums text-[var(--ink)]">
        {points == null ? '—' : points}
      </span>
    </Link>
  )
}

function OrderRow({
  match, tips, userId, now, isLast,
}: { match: Match; tips: Tip[]; userId: string; now: Date; isLast: boolean }) {
  const mine = tips.find(t => t.user_id === userId && t.match_id === match.id)
  const mySide = mine?.predicted_winner as 'player1' | 'player2' | undefined
  const locked = new Date(match.scheduled_start) <= now

  const c = locked ? consensusOf(match.id, tips) : null
  const roomFavour = c
    ? c.side === 'player1' ? stripSeed(match.player1_name) : stripSeed(match.player2_name)
    : null
  const agrees = c && mySide && c.side === mySide

  let cons = ''
  let consColor = 'var(--ink-3)'
  if (!locked) {
    cons = 'Consensus opens at lock.'
  } else if (c && mySide) {
    if (agrees) { cons = `${c.pct}% of the room agrees.` }
    else { cons = `Against the room · they favour ${roomFavour}.`; consColor = 'var(--blue)' }
  } else if (c) {
    cons = `${c.pct}% back ${roomFavour}.`
  }

  return (
    <div
      className={`py-3.5 ${isLast ? '' : 'border-b border-[var(--rule)]'}`}
      style={{ display: 'grid', gridTemplateColumns: '68px 1fr auto', alignItems: 'center', gap: '14px' }}
    >
      <span className="font-serif text-[14px] font-semibold tabular-nums text-[var(--ink-3)]">
        {fmtClock(new Date(match.scheduled_start))}
      </span>
      <div className="min-w-0">
        <div className="text-[16px] leading-[1.25] text-[var(--ink)]">
          <span style={{ fontWeight: mySide === 'player1' ? 600 : 400, borderBottom: mySide === 'player1' ? '2px solid var(--brick)' : 'none' }}>
            {stripSeed(match.player1_name)}
          </span>
          <span className="mx-1.5 text-[12px] text-[var(--ink-3)]">v</span>
          <span style={{ fontWeight: mySide === 'player2' ? 600 : 400, borderBottom: mySide === 'player2' ? '2px solid var(--brick)' : 'none' }}>
            {stripSeed(match.player2_name)}
          </span>
        </div>
        {cons && <div className="mt-1 text-[12px]" style={{ color: consColor }}>{cons}</div>}
      </div>
      <span
        className="shrink-0 rounded-full px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-[0.14em]"
        style={locked ? { color: 'var(--ink-3)', background: 'var(--paper-3)' } : { color: 'var(--blue)', background: 'var(--brick-surface)' }}
      >
        {locked ? 'locked' : 'open'}
      </span>
    </div>
  )
}
