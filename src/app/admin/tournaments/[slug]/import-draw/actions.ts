'use server'

import Anthropic from '@anthropic-ai/sdk'
import { createClient } from '@/lib/supabase/server'
import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/require-admin'

export interface ParsedMatch {
  position: number
  player1: string
  player2: string
}

export interface ParsedRound {
  name: string
  matches: ParsedMatch[]
}

export interface ParsedDraw {
  draw: 'mens' | 'womens'
  rounds: ParsedRound[]
}

const ROUND_SORT: Record<string, number> = { R128: 0, R64: 1, R32: 2, R16: 3, QF: 4, SF: 5, F: 6 }
const ROUND_POINTS: Record<string, number> = { R128: 1, R64: 2, R32: 4, R16: 8, QF: 16, SF: 32, F: 64 }

export async function parseDrawPdf(
  formData: FormData
): Promise<{ ok: true; data: ParsedDraw } | { ok: false; error: string }> {
  const authError = await requireAdmin()
  if (authError) return { ok: false, error: authError.error }
  const file = formData.get('pdf') as File | null
  if (!file) return { ok: false, error: 'No file selected.' }
  if (file.type !== 'application/pdf') return { ok: false, error: 'File must be a PDF.' }
  if (file.size > 20 * 1024 * 1024) return { ok: false, error: 'PDF must be under 20 MB.' }

  const buffer = Buffer.from(await file.arrayBuffer())
  const base64 = buffer.toString('base64')

  const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })

  let responseText = ''
  try {
    const message = await anthropic.messages.create({
      model: 'claude-opus-4-8',
      max_tokens: 16000,
      thinking: { type: 'adaptive' },
      messages: [
        {
          role: 'user',
          content: [
            {
              type: 'document',
              source: { type: 'base64', media_type: 'application/pdf', data: base64 },
            } as never,
            {
              type: 'text',
              text: `This is a tennis tournament draw PDF. Extract every match that is visible.

Return ONLY valid JSON — no markdown fences, no explanation — in this exact shape:
{
  "draw": "mens",
  "rounds": [
    {
      "name": "R64",
      "matches": [
        { "position": 0, "player1": "Jannik Sinner [1]", "player2": "Qualifier" },
        { "position": 1, "player1": "Lucky Loser", "player2": "Grigor Dimitrov [10]" }
      ]
    }
  ]
}

Rules:
- "draw" must be "mens" or "womens"
- Round name must be one of: R128, R64, R32, R16, QF, SF, F
- List matches in bracket order top to bottom; "position" is 0-indexed
- Include seed in brackets if shown: "Carlos Alcaraz [2]"
- Use "TBD" for byes, qualifiers with no name, or empty slots
- Only include rounds that are actually visible in the PDF`,
            },
          ],
        },
      ],
    })

    // With thinking enabled the first block may be a thinking block — find the text block.
    const textBlock = message.content.find(b => b.type === 'text')
    responseText = textBlock?.type === 'text' ? textBlock.text.trim() : ''
    const data = JSON.parse(responseText) as ParsedDraw
    return { ok: true, data }
  } catch (err) {
    const preview = responseText.slice(0, 300)
    return { ok: false, error: `Could not parse response${preview ? `: ${preview}` : '. Check your API key and try again.'}` }
  }
}

export async function saveDrawMatches(
  slug: string,
  draw: 'mens' | 'womens',
  rounds: ParsedRound[]
): Promise<{ ok: boolean; error?: string }> {
  const authError = await requireAdmin()
  if (authError) return { ok: false, error: authError.error }
  const supabase = await createClient()

  const { data: tournament } = await supabase
    .from('tournaments')
    .select('id, start_date')
    .eq('slug', slug)
    .single()

  if (!tournament) return { ok: false, error: 'Tournament not found.' }

  const { data: existingRounds } = await supabase
    .from('rounds')
    .select('id, name')
    .eq('tournament_id', tournament.id)

  const roundMap = new Map((existingRounds ?? []).map(r => [r.name, r.id]))

  // A first guess at lock times, from the tournament's start date and how a slam
  // usually runs. It errs early: locking too soon is a nuisance, locking late
  // lets people pick a match they've already watched. Set the real times on
  // each round's Results page.
  const ROUND_DAY: Record<string, number> = { R128: 0, R64: 3, R32: 5, R16: 7, QF: 9, SF: 12, F: 14 }
  const startOf = (round: string) => {
    const guess = new Date(`${tournament.start_date}T10:00:00+10:00`).getTime() + (ROUND_DAY[round] ?? 0) * 86_400_000
    return new Date(guess).toISOString()
  }

  for (const parsedRound of rounds) {
    let roundId = roundMap.get(parsedRound.name)

    if (!roundId) {
      const { data: newRound, error } = await supabase
        .from('rounds')
        .insert({
          tournament_id: tournament.id,
          name: parsedRound.name,
          points_per_correct_tip: ROUND_POINTS[parsedRound.name] ?? 2,
          sort_order: ROUND_SORT[parsedRound.name] ?? 99,
        })
        .select('id')
        .single()
      if (error || !newRound) continue
      roundId = newRound.id
    }

    // One batched insert per round (position-sorted so created_at reflects
    // bracket order) — a full draw is 60+ matches, far too many round trips one at a time.
    const sorted = [...parsedRound.matches].sort((a, b) => a.position - b.position)
    const { error: insertError } = await supabase.from('matches').insert(
      sorted.map(match => ({
        round_id: roundId,
        player1_name: match.player1,
        player2_name: match.player2,
        scheduled_start: startOf(parsedRound.name),
        draw,
        winner: null,
        bracket_position: match.position,
      }))
    )
    if (insertError) return { ok: false, error: `${parsedRound.name}: ${insertError.message}` }
  }

  revalidatePath(`/admin/tournaments/${slug}/rounds`)
  return { ok: true }
}
