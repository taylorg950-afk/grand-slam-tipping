import type { SupabaseClient } from '@supabase/supabase-js'

/**
 * A company running its own comp. Tournaments, matches and tips are shared
 * across every company; what a company owns is its room — who's in it, what
 * it's called, and how the money works.
 */
export interface Org {
  id: string
  name: string
  comp_name: string
  slug: string
  join_code: string
  entry_fee: number
  prize_split: number[]
  joining_open: boolean
}

export type OrgRole = 'member' | 'admin'

export interface Me {
  id: string
  display_name: string
  is_admin: boolean
  org_role: OrgRole
  org: Org | null
}

const ORG_COLUMNS = 'id, name, comp_name, slug, join_code, entry_fee, prize_split, joining_open'

/** The signed-in member with their company, in a single round trip. */
export async function fetchMe(supabase: SupabaseClient, userId: string): Promise<Me | null> {
  const { data } = await supabase
    .from('users')
    .select(`id, display_name, is_admin, org_role, organisations!users_org_id_fkey(${ORG_COLUMNS})`)
    .eq('id', userId)
    .maybeSingle()
  if (!data) return null
  const row = data as unknown as {
    id: string; display_name: string; is_admin: boolean; org_role: OrgRole
    organisations: Org | Org[] | null
  }
  const org = Array.isArray(row.organisations) ? row.organisations[0] ?? null : row.organisations
  return { id: row.id, display_name: row.display_name, is_admin: row.is_admin, org_role: row.org_role, org }
}

/** Ranked companies need at least this many tippers; smaller rooms show as provisional. */
export const CUP_MIN_TIPPERS = 3

const RPC_ERRORS: Record<string, string> = {
  not_signed_in: 'You need to be signed in.',
  already_in_company: 'You’re already in a company comp. Each person belongs to one company.',
  bad_code: 'That code doesn’t match an open comp. Check it with whoever sent it.',
  bad_name: 'Company names need 2 to 60 characters.',
  last_admin: 'You’re the last admin. Make someone else an admin first.',
  not_authorised: 'Only a company admin can do that.',
  not_in_company: 'That person isn’t in your company.',
  cannot_remove_self: 'You can’t remove yourself.',
  bad_role: 'That isn’t a valid role.',
  bad_team: 'Team names need 2 to 40 characters.',
  locked_to_company: 'You’ve already filed picks for another company, so this account stays with that one.',
}

/** Turns the exception names raised by the company functions into plain English. */
export function orgErrorMessage(message: string | undefined | null): string {
  if (!message) return 'Something went wrong. Try again.'
  for (const key of Object.keys(RPC_ERRORS)) {
    if (message.includes(key)) return RPC_ERRORS[key]
  }
  return message
}

export function siteOrigin(): string {
  if (process.env.NEXT_PUBLIC_SITE_URL) return process.env.NEXT_PUBLIC_SITE_URL.replace(/\/$/, '')
  if (process.env.VERCEL_ENV === 'production' && process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
  }
  if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL}`
  return 'http://localhost:3000'
}

export function joinUrl(code: string) {
  return `${siteOrigin()}/join/${code}`
}
