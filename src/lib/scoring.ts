import { placings, NO_GAPS, type Gaps, type Place } from './standings'

export interface UserScore extends Place {
  id: string
  display_name: string
  totalPoints: number
  correctTips: number
  totalTips: number
  /** Tips on matches that have actually been decided — the denominator for accuracy. */
  judgedTips: number
}

export function computeScores(
  users: { id: string; display_name: string }[],
  matches: { id: string; round_id: string; winner: string | null; no_points?: boolean }[],
  rounds: { id: string; points_per_correct_tip: number }[],
  tips: { user_id: string; match_id: string; predicted_winner: string }[],
  gaps: Gaps = NO_GAPS,
): UserScore[] {
  const pointsMap = Object.fromEntries(rounds.map(r => [r.id, r.points_per_correct_tip]))
  // no_points matches (walkovers etc.) are void — they never award points.
  const matchMap = Object.fromEntries(
    matches.filter(m => m.winner && !m.no_points).map(m => [m.id, { winner: m.winner!, round_id: m.round_id }])
  )

  const scores = users.map(user => {
    const userTips = tips.filter(t => t.user_id === user.id)
    let totalPoints = 0
    let correctTips = 0
    let judgedTips = 0

    for (const tip of userTips) {
      const match = matchMap[tip.match_id]
      // matchMap only holds decided, non-void matches, so anything found here
      // has been judged. A tip on a match still to be played isn't a miss.
      if (!match) continue
      judgedTips++
      if (tip.predicted_winner === match.winner) {
        totalPoints += pointsMap[match.round_id] ?? 0
        correctTips++
      }
    }

    return { ...user, totalPoints, correctTips, totalTips: userTips.length, judgedTips }
  })

  // One ordering for the dashboard, standings and recap, so they never
  // disagree about who is 1st. Level people share a place, listed by name.
  return placings(scores.map(s => ({ ...s, name: s.display_name, points: s.totalPoints })), gaps)
}
