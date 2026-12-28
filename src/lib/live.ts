/** Whether anything is on court, or should be: started in the last 12 hours with no result yet. */
export function anythingLive(
  matches: { scheduled_start: string; winner: string | null; live_score?: string | null }[],
  now: Date = new Date(),
): boolean {
  return matches.some(m => {
    if (m.winner) return false
    if (m.live_score) return true
    const ago = now.getTime() - new Date(m.scheduled_start).getTime()
    return ago >= 0 && ago < 12 * 3_600_000
  })
}
