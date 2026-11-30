// The money side of the comp. Each company sets its own entry fee and prize
// split (organisations.entry_fee / prize_split); these are the defaults a new
// company starts with and the fallback when there's no company row to read.

/** Default entry, in whole dollars. */
export const BUY_IN = 30

/** Default share of the pool by finishing position, in whole percentages. */
export const DEFAULT_SPLIT = [50, 30, 20] as const

export const PLACE_LABELS = ['1st', '2nd', '3rd', '4th', '5th'] as const

export interface Prizes {
  players: number
  pool: number
  fee: number
  split: number[]
  /** Whole-dollar payouts, same order as split. Always sums exactly to pool. */
  payouts: number[]
}

/**
 * Splits the pool into whole dollars. Rounding leftovers go to first place, so
 * the parts always add up to the pool rather than being a dollar or two short.
 */
export function prizes(players: number, fee: number = BUY_IN, split: readonly number[] = DEFAULT_SPLIT): Prizes {
  const pool = players * fee
  const shares = split.length ? split : DEFAULT_SPLIT
  const rest = shares.slice(1).map(s => Math.round((pool * s) / 100))
  const first = pool - rest.reduce((a, b) => a + b, 0)
  return { players, pool, fee, split: [...shares], payouts: [first, ...rest] }
}

export function money(n: number) {
  return `$${n.toLocaleString('en-AU')}`
}

/** "50/30/20 across the top three" */
export function splitLabel(split: readonly number[]) {
  const words = ['', 'the winner', 'the top two', 'the top three', 'the top four', 'the top five']
  return split.length === 1 ? 'winner takes all' : `${split.join('/')} across ${words[split.length]}`
}
