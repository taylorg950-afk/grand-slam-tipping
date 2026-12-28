'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { requireAdmin } from '@/lib/require-admin'
import { fetchDrawWikitext } from '@/lib/results/wikipedia'
import { parseDrawPlayers, fetchPlayerPhotos, type PlayerPhoto } from '@/lib/results/player-info'
import { playerKey } from '@/lib/players'

export interface PlayerSync { error?: string; saved?: number; photos?: number; missing?: string[] }

/** Fills in countries and photos for everyone in this tournament's draw. Safe to run again. */
export async function syncPlayers(_prev: PlayerSync | null, formData: FormData): Promise<PlayerSync> {
  const authError = await requireAdmin()
  if (authError) return { error: authError.error }
  const slug = String(formData.get('slug') ?? '')
  const url = String(formData.get('url') ?? '').trim()
  if (!url) return { error: 'Paste the Wikipedia draw URL first.' }

  const supabase = await createClient()
  const { data: rows } = await supabase
    .from('matches').select('player1_name, player2_name, rounds!inner(tournaments!inner(slug))')
    .eq('rounds.tournaments.slug', slug)
  const ours = new Map<string, string>()
  for (const m of rows ?? []) {
    for (const n of [m.player1_name, m.player2_name] as string[]) {
      const key = playerKey(n)
      if (key && key !== 'tbd' && !/^(qualifier|lucky loser|bye)/.test(key)) ours.set(key, n.replace(/\s*\[.*?\]/g, '').trim())
    }
  }
  if (ours.size === 0) return { error: 'Import the draw first — there are no players to look up.' }

  try {
    const wiki = parseDrawPlayers(await fetchDrawWikitext(url))
    if (wiki.length === 0) return { error: 'No players found on that page.' }
    const byKey = new Map(wiki.map(p => [playerKey(p.name), p]))
    // Fall back to surname, but only when it can mean one person on both sides.
    const last = (k: string) => k.split(' ').slice(-1)[0]
    const count = (keys: Iterable<string>) => { const c = new Map<string, number>(); for (const k of keys) c.set(last(k), (c.get(last(k)) ?? 0) + 1); return c }
    const wikiLast = count(byKey.keys()); const ourLast = count(ours.keys())
    const match = (key: string) => byKey.get(key)
      ?? (wikiLast.get(last(key)) === 1 && ourLast.get(last(key)) === 1
        ? [...byKey].find(([k]) => last(k) === last(key))?.[1] : undefined)

    const paired = [...ours].map(([key, name]) => ({ key, name, p: match(key) }))
    const hits = paired.filter(x => x.p)
    let photos = new Map<string, PlayerPhoto>()
    let photoError = ''
    try {
      photos = await fetchPlayerPhotos(hits.map(h => h.p!.title))
    } catch {
      photoError = 'Countries are saved, but the photos could not be fetched. Try again in a minute.'
    }

    const { error } = await supabase.from('players').upsert(hits.map(({ key, name, p }) => {
      const photo = photos.get(p!.title)
      return {
        key, name, country: p!.country, updated_at: new Date().toISOString(),
        // On a failed photo fetch leave whatever is stored alone.
        ...(photoError ? {} : {
          photo_url: photo?.url ?? null, photo_page: photo?.page ?? null,
          photo_author: photo?.author ?? null, photo_licence: photo?.licence ?? null,
        }),
      }
    }))
    if (error) return { error: error.message }
    revalidatePath(`/tournaments/${slug}`, 'layout')
    return {
      error: photoError || undefined, saved: hits.length, photos: photos.size,
      missing: paired.filter(x => !x.p).map(x => x.name),
    }
  } catch (e) {
    return { error: e instanceof Error ? e.message : 'Could not read that page.' }
  }
}
