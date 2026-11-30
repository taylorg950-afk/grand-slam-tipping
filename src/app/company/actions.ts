'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { fetchMe, orgErrorMessage } from '@/lib/org'

export type ActionResult = { error?: string; ok?: boolean } | null

async function adminContext() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'You need to be signed in.' as const }
  const me = await fetchMe(supabase, user.id)
  if (!me?.org) return { error: 'You’re not in a company comp.' as const }
  if (me.org_role !== 'admin') return { error: 'Only a company admin can do that.' as const }
  return { supabase, me, org: me.org }
}

function done(): ActionResult {
  revalidatePath('/company')
  revalidatePath('/dashboard')
  revalidatePath('/rules')
  return { ok: true }
}

export async function updateSettings(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const ctx = await adminContext()
  if ('error' in ctx) return { error: ctx.error }

  const name = String(formData.get('name') ?? '').trim()
  const comp_name = String(formData.get('comp_name') ?? '').trim()
  const feeRaw = String(formData.get('entry_fee') ?? '0').trim()
  const entry_fee = feeRaw === '' ? 0 : Number(feeRaw)
  const prize_split = formData.getAll('split')
    .map(v => String(v).trim())
    .filter(v => v !== '')
    .map(Number)

  if (name.length < 2 || name.length > 60) return { error: 'Company name needs 2 to 60 characters.' }
  if (comp_name.length < 2 || comp_name.length > 60) return { error: 'Comp name needs 2 to 60 characters.' }
  if (!Number.isInteger(entry_fee) || entry_fee < 0 || entry_fee > 10000) return { error: 'Entry fee needs to be a whole number of dollars, 0 to 10,000.' }
  if (prize_split.length < 1 || prize_split.length > 5) return { error: 'Pay between one and five places.' }
  if (prize_split.some(n => !Number.isInteger(n) || n < 0)) return { error: 'Prize shares need to be whole percentages.' }
  const total = prize_split.reduce((a, b) => a + b, 0)
  if (total !== 100) return { error: `Prize shares add up to ${total}% — they need to make 100%.` }

  const { error } = await ctx.supabase
    .from('organisations')
    .update({ name, comp_name, entry_fee, prize_split })
    .eq('id', ctx.org.id)
  if (error) return { error: orgErrorMessage(error.message) }
  return done()
}

export async function setJoiningOpen(open: boolean): Promise<ActionResult> {
  const ctx = await adminContext()
  if ('error' in ctx) return { error: ctx.error }
  const { error } = await ctx.supabase.from('organisations').update({ joining_open: open }).eq('id', ctx.org.id)
  if (error) return { error: orgErrorMessage(error.message) }
  return done()
}

export async function regenerateCode(): Promise<ActionResult> {
  const supabase = await createClient()
  const { error } = await supabase.rpc('regenerate_join_code')
  if (error) return { error: orgErrorMessage(error.message) }
  return done()
}

export async function setRole(userId: string, role: 'member' | 'admin'): Promise<ActionResult> {
  const supabase = await createClient()
  const { error } = await supabase.rpc('set_member_role', { p_user: userId, p_role: role })
  if (error) return { error: orgErrorMessage(error.message) }
  return done()
}

export async function removeMember(userId: string): Promise<ActionResult> {
  const supabase = await createClient()
  const { error } = await supabase.rpc('remove_member', { p_user: userId })
  if (error) return { error: orgErrorMessage(error.message) }
  return done()
}

export async function setPaid(userId: string, tournamentId: string, paid: boolean): Promise<ActionResult> {
  const ctx = await adminContext()
  if ('error' in ctx) return { error: ctx.error }
  const { supabase, org, me } = ctx
  const { error } = paid
    ? await supabase.from('entry_payments').upsert(
        { org_id: org.id, user_id: userId, tournament_id: tournamentId, marked_by: me.id },
        { onConflict: 'org_id,user_id,tournament_id', ignoreDuplicates: true },
      )
    : await supabase.from('entry_payments').delete()
        .eq('org_id', org.id).eq('user_id', userId).eq('tournament_id', tournamentId)
  if (error) return { error: orgErrorMessage(error.message) }
  return done()
}

export async function leaveCompany(): Promise<ActionResult> {
  const supabase = await createClient()
  const { error } = await supabase.rpc('leave_organisation')
  if (error) return { error: orgErrorMessage(error.message) }
  revalidatePath('/', 'layout')
  redirect('/onboarding')
}
