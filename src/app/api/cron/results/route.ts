import { timingSafeEqual } from 'crypto'
import { revalidatePath } from 'next/cache'
import { NextResponse, type NextRequest } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { feedConfigured } from '@/lib/results/api-tennis'
import { runFeeds } from '@/lib/results/feed-run'

export const maxDuration = 60

/** Called by the database every ten minutes (migration 0014). */
export async function POST(request: NextRequest) {
  const admin = createAdminClient()
  const { data } = await admin.from('app_config').select('value').eq('key', 'cron_secret').maybeSingle()
  const want = Buffer.from(`Bearer ${data?.value ?? ''}`)
  const got = Buffer.from(request.headers.get('authorization') ?? '')
  if (!data?.value || want.length !== got.length || !timingSafeEqual(want, got)) {
    return NextResponse.json({ error: 'Not allowed.' }, { status: 401 })
  }
  if (!feedConfigured()) return NextResponse.json({ error: 'API_TENNIS_KEY is not set.' }, { status: 503 })

  const ran = await runFeeds(admin)
  revalidatePath('/dashboard')
  for (const r of ran) revalidatePath(`/tournaments/${r.slug}`, 'layout')
  return NextResponse.json({ ran })
}
