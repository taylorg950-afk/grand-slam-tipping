import { createHmac, timingSafeEqual } from 'crypto'
import { siteOrigin } from '@/lib/org'

// Server only. Sending goes through Resend's HTTP API. It needs two settings:
//   RESEND_API_KEY  a key with sending access
//   EMAIL_FROM      e.g. "The Tipping Post <tips@yourdomain.com>", on a domain verified in Resend

export const emailConfigured = () => !!process.env.RESEND_API_KEY && !!process.env.EMAIL_FROM

export interface Email { to: string; subject: string; text: string; html: string; unsubscribeUrl: string }

/** Resend takes 100 emails a call. */
export const EMAIL_BATCH = 100

export async function sendBatch(emails: Email[]): Promise<void> {
  const base = process.env.RESEND_API_URL ?? 'https://api.resend.com'
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`${base}/emails/batch`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(emails.map(e => ({
        from: process.env.EMAIL_FROM, to: [e.to], subject: e.subject, text: e.text, html: e.html,
        headers: { 'List-Unsubscribe': `<${e.unsubscribeUrl}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
      }))),
    })
    if (res.ok) return
    // Over the per-second limit: wait and try again. Nothing was sent.
    if (res.status === 429 && attempt < 4) { await new Promise(r => setTimeout(r, 1000 * (attempt + 1))); continue }
    throw new Error(`The email service refused the send (${res.status}): ${(await res.text()).slice(0, 200)}`)
  }
}

const sign = (userId: string) =>
  createHmac('sha256', process.env.SUPABASE_SERVICE_ROLE_KEY!).update(`unsubscribe:${userId}`).digest('hex').slice(0, 40)

export function validUnsubscribe(userId: string | null, token: string | null): userId is string {
  if (!userId || !token || !/^[0-9a-f-]{36}$/.test(userId)) return false
  const want = Buffer.from(sign(userId)); const got = Buffer.from(token)
  return want.length === got.length && timingSafeEqual(want, got)
}

export const unsubscribeQuery = (userId: string) => `u=${userId}&t=${sign(userId)}`
export const unsubscribeApiUrl = (userId: string) => `${siteOrigin()}/api/unsubscribe?${unsubscribeQuery(userId)}`
export const unsubscribePageUrl = (userId: string) => `${siteOrigin()}/unsubscribe?${unsubscribeQuery(userId)}`
