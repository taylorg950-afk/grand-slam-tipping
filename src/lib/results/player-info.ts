// Countries and photos for the players in a draw, read from Wikipedia.
//
// The draw article gives each player's flag and article. Their article gives a
// lead photo. Only freely licensed photos are asked for, and the photographer
// and licence come back with them because using the photo means crediting them.

import { IOC_TO_ISO } from '@/lib/countries'

export interface DrawPlayer { title: string; name: string; country: string | null }
export interface PlayerPhoto { url: string; page: string; author: string; licence: string }

const HEADERS = { 'User-Agent': 'TheTippingPost/1.0 (tennis tipping competition)' }
const API = process.env.WIKIPEDIA_API_URL ?? 'https://en.wikipedia.org/w/api.php'

/** Everyone in the opening round of the draw. */
export function parseDrawPlayers(wikitext: string): DrawPlayer[] {
  const found = new Map<string, DrawPlayer>()
  for (const m of wikitext.matchAll(/\|\s*RD1-team\d{1,2}\s*=([^\n]*)/g)) {
    const link = m[1].match(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/)
    if (!link) continue
    const title = link[1].trim()
    const code = m[1].match(/\{\{\s*flag(?:icon|athlete|IOCathlete)?\s*\|(?:[^|}]*\|)??([A-Z]{3})\b/)?.[1]
      ?? m[1].match(/\|\s*([A-Z]{3})\s*\}\}/)?.[1]
    found.set(title, {
      title,
      name: title.replace(/\s*\([^)]*\)\s*$/, ''),
      country: code ? IOC_TO_ISO[code] ?? null : null,
    })
  }
  return [...found.values()]
}

const plain = (html: string) =>
  html.replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/\s+/g, ' ').trim()

async function query(params: Record<string, string>) {
  const url = `${API}?${new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', ...params })}`
  const res = await fetch(url, { headers: HEADERS, cache: 'no-store', signal: AbortSignal.timeout(15_000) })
  if (!res.ok) throw new Error(`Wikipedia returned ${res.status}.`)
  return (await res.json()).query ?? {}
}

interface Page {
  title: string
  thumbnail?: { source: string }
  pageimage?: string
  imageinfo?: { descriptionurl: string; extmetadata?: Record<string, { value: string }> }[]
}

const chunk = <T,>(xs: T[], n: number) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n))
const norm = (t: string) => t.replace(/_/g, ' ')

/** Lead photos keyed by article title. Players without a free photo, or without credit details, are left out. */
export async function fetchPlayerPhotos(titles: string[]): Promise<Map<string, PlayerPhoto>> {
  const out = new Map<string, PlayerPhoto>()
  for (const batch of chunk(titles, 50)) {
    const q = await query({
      prop: 'pageimages', piprop: 'thumbnail|name', pithumbsize: '250', pilimit: '50', pilicense: 'free',
      redirects: '1', titles: batch.join('|'),
    })
    // Follow Wikipedia's own renames so a photo lands on the title we asked for.
    const moved = new Map<string, string>()
    for (const r of [...(q.normalized ?? []), ...(q.redirects ?? [])] as { from: string; to: string }[]) moved.set(r.from, r.to)
    const resolve = (t: string) => { let x = t; for (let i = 0; i < 3 && moved.has(x); i++) x = moved.get(x)!; return x }

    const pages = new Map(((q.pages ?? []) as Page[]).filter(p => p.thumbnail && p.pageimage).map(p => [p.title, p]))
    const files = [...new Set([...pages.values()].map(p => `File:${norm(p.pageimage!)}`))]
    if (files.length === 0) continue
    const info = await query({ prop: 'imageinfo', iiprop: 'url|extmetadata', titles: files.join('|') })
    const credit = new Map(((info.pages ?? []) as Page[]).map(p => [norm(p.title), p.imageinfo?.[0]]))

    for (const title of batch) {
      const page = pages.get(resolve(title))
      const c = page && credit.get(`File:${norm(page.pageimage!)}`)
      const licence = plain(c?.extmetadata?.LicenseShortName?.value ?? '')
      if (!page || !c || !licence) continue
      out.set(title, {
        url: page.thumbnail!.source,
        page: c.descriptionurl,
        author: plain(c.extmetadata?.Artist?.value ?? '').slice(0, 200) || 'Unknown author',
        licence,
      })
    }
  }
  return out
}
