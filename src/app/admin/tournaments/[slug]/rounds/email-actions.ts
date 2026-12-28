'use server'

import { createAdminClient } from '@/lib/supabase/admin'
import { requireAdmin } from '@/lib/require-admin'
import { emailConfigured } from '@/lib/email'
import { emailRoundOpen, type SendReport } from '@/lib/round-emails'

export async function sendRoundEmail(roundId: string): Promise<SendReport> {
  const none = { sent: 0, alreadySent: 0, optedOut: 0, failed: 0 }
  const authError = await requireAdmin()
  if (authError) return { ...none, error: authError.error }
  if (!emailConfigured()) return { ...none, error: 'Email isn’t set up yet. See "Email" in HANDOVER.md.' }
  return emailRoundOpen(createAdminClient(), roundId)
}
