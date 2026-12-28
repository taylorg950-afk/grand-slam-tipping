import { NextResponse, type NextRequest } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { validUnsubscribe } from '@/lib/email'

// Used by the page below and by the unsubscribe button mail apps show. POST
// only, so a mail scanner following links can't opt someone out.
export async function POST(request: NextRequest) {
  const u = request.nextUrl.searchParams.get('u')
  const t = request.nextUrl.searchParams.get('t')
  if (!validUnsubscribe(u, t)) return new NextResponse('That link isn’t valid.', { status: 400 })
  const { error } = await createAdminClient().from('users').update({ email_reminders: false }).eq('id', u)
  if (error) return new NextResponse('Something went wrong. Try again.', { status: 500 })
  return new NextResponse(null, { status: 303, headers: { Location: '/unsubscribe?done=1' } })
}
