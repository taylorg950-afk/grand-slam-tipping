import type { SupabaseClient } from '@supabase/supabase-js'

export interface PlayerInfo {
  key: string
  name: string
  country: string | null
  photo_url: string | null
}
export type PlayerMap = Record<string, PlayerInfo>

/** "Tomás Martín Etcheverry [27]" → "tomas martin etcheverry". Matches are stored by name, so this is the join. */
export function playerKey(name: string): string {
  return name
    .replace(/\s*\[.*?\]/g, '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
}

/** Faces and flags for the names on a page, keyed by playerKey. */
export async function fetchPlayers(supabase: SupabaseClient, names: string[]): Promise<PlayerMap> {
  const keys = [...new Set(names.map(playerKey))].filter(k => k && k !== 'tbd')
  if (keys.length === 0) return {}
  // Decoration only: if this fails the page still works with initials.
  const { data } = await supabase.from('players').select('key, name, country, photo_url').in('key', keys)
  return Object.fromEntries(((data ?? []) as PlayerInfo[]).map(p => [p.key, p]))
}
