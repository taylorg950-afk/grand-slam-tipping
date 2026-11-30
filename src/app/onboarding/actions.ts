'use server'

import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { orgErrorMessage } from '@/lib/org'

export type FormState = { error?: string } | null

export async function joinWithCode(_prev: FormState, formData: FormData): Promise<FormState> {
  const code = String(formData.get('code') ?? '').trim().toUpperCase()
  if (!/^[A-Z0-9]{6}$/.test(code)) return { error: 'Join codes are six letters and numbers.' }

  const supabase = await createClient()
  const { error } = await supabase.rpc('join_organisation', { p_code: code })
  if (error) return { error: orgErrorMessage(error.message) }

  revalidatePath('/', 'layout')
  redirect('/dashboard?joined=1')
}

export async function startCompany(_prev: FormState, formData: FormData): Promise<FormState> {
  const name = String(formData.get('company') ?? '').trim()
  const comp = String(formData.get('comp_name') ?? '').trim()
  if (name.length < 2 || name.length > 60) return { error: 'Company name needs 2 to 60 characters.' }
  if (comp.length > 60) return { error: 'Comp name needs to be 60 characters or fewer.' }

  const supabase = await createClient()
  const { error } = await supabase.rpc('create_organisation', { p_name: name, p_comp_name: comp })
  if (error) return { error: orgErrorMessage(error.message) }

  revalidatePath('/', 'layout')
  redirect('/company?welcome=1')
}
