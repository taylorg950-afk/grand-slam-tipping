import { createAdminClient } from '@/lib/supabase/admin'
import { joinUrl } from '@/lib/org'
import { money } from '@/lib/prize'
import DeleteCompanyButton from './DeleteCompanyButton'

interface OrgRow {
  id: string
  name: string
  comp_name: string
  join_code: string
  entry_fee: number
  prize_split: number[]
  joining_open: boolean
  created_at: string
}

export default async function AdminCompaniesPage() {
  const admin = createAdminClient()
  const [{ data: orgs }, { data: users }] = await Promise.all([
    admin.from('organisations').select('id, name, comp_name, join_code, entry_fee, prize_split, joining_open, created_at').order('created_at'),
    admin.from('users').select('id, display_name, org_id, org_role'),
  ])

  const people = users ?? []
  const unattached = people.filter(u => !u.org_id).length

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-[22px] font-bold uppercase tracking-[0.04em]">Companies</h1>
        <p className="mt-1 text-sm text-[var(--ink-3)]">
          {(orgs ?? []).length} companies · {people.length} people
          {unattached > 0 ? ` · ${unattached} not in a company yet` : ''}. Companies set up and run their own comps;
          you look after the draws and results that every company shares.
        </p>
      </div>

      <div className="divide-y divide-[var(--rule)] rounded-lg border border-[var(--rule)] bg-white">
        {((orgs ?? []) as OrgRow[]).map(o => {
          const members = people.filter(u => u.org_id === o.id)
          const admins = members.filter(u => u.org_role === 'admin').map(u => u.display_name)
          return (
            <div key={o.id} className="flex flex-wrap items-start justify-between gap-3 px-4 py-3.5">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold">{o.name}</span>
                  <span className="text-xs text-[var(--ink-3)]">· {o.comp_name}</span>
                  {!o.joining_open && (
                    <span className="rounded-full bg-[var(--paper-3)] px-2 py-0.5 text-[11px] text-[var(--ink-2)]">joining closed</span>
                  )}
                </div>
                <p className="mt-0.5 text-xs text-[var(--ink-3)]">
                  {members.length} {members.length === 1 ? 'member' : 'members'} · admins: {admins.join(', ') || 'none'} ·{' '}
                  {o.entry_fee > 0 ? `${money(o.entry_fee)} entry, ${o.prize_split.join('/')}` : 'free'} · since{' '}
                  {new Date(o.created_at).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' })}
                </p>
                <a href={joinUrl(o.join_code)} className="mt-0.5 inline-block font-mono text-xs text-[var(--blue)]">/join/{o.join_code}</a>
              </div>
              <DeleteCompanyButton id={o.id} name={o.name} members={members.length} />
            </div>
          )
        })}
        {(orgs ?? []).length === 0 && <p className="px-4 py-6 text-sm text-[var(--ink-3)]">No companies yet.</p>}
      </div>
    </div>
  )
}
