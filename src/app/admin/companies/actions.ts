'use server'

import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/require-admin'
import { createAdminClient } from '@/lib/supabase/admin'

export async function deleteCompany(orgId: string): Promise<{ error: string } | { ok: true }> {
  const authError = await requireAdmin()
  if (authError) return { error: authError.error }

  const admin = createAdminClient()
  // Members stay (with their tips); they just land on "find your comp" next visit.
  const { error: usersError } = await admin
    .from('users')
    .update({ org_id: null, org_role: 'member' })
    .eq('org_id', orgId)
  if (usersError) return { error: usersError.message }

  const { error } = await admin.from('organisations').delete().eq('id', orgId)
  if (error) return { error: error.message }

  revalidatePath('/admin/companies')
  revalidatePath('/admin/users')
  return { ok: true }
}
