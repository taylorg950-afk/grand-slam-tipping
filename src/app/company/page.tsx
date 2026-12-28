import { redirect } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { currentUserId } from '@/lib/current-user'
import { fetchMe, joinUrl } from '@/lib/org'
import { fetchFiledCounts } from '@/lib/tips'
import { prizes, money, PLACE_LABELS } from '@/lib/prize'
import { AppHeader } from '@/components/company/AppHeader'
import { TabBar } from '@/components/TabBar'
import { InviteBox, SettingsForm, MemberControls, TeamPicker, type MemberView } from './CompanyClient'

export const metadata = { title: 'Company' }

interface MemberRow {
  id: string
  display_name: string
  avatar_url: string | null
  org_role: 'member' | 'admin'
  team_id: string | null
}

export default async function CompanyPage({
  searchParams,
}: {
  searchParams: Promise<{ welcome?: string }>
}) {
  const userId = await currentUserId()
  if (!userId) redirect('/login')
  const supabase = await createClient()
  const { welcome } = await searchParams

  const [me, { data: tournament }, { data: memberRows }, { data: teamRows }] = await Promise.all([
    fetchMe(supabase, userId),
    supabase.from('tournaments').select('id, name, slug').eq('is_active', true).maybeSingle(),
    // RLS scopes users to your own company, so this is exactly the room.
    supabase.from('users').select('id, display_name, avatar_url, org_role, team_id').order('display_name'),
    supabase.from('teams').select('id, name').order('name'),
  ])
  if (!me?.org) redirect('/onboarding')
  const org = me.org
  const isAdmin = me.org_role === 'admin'
  const members = (memberRows ?? []) as MemberRow[]

  // Picks filed this slam, per member — a count, never a pick (see fetchFiledCounts).
  let filedCounts = new Map<string, number>()
  let tippableMatches = 0
  if (tournament) {
    const { data: matchRows } = await supabase
      .from('matches')
      .select('id, rounds!inner(tournament_id, points_per_correct_tip)')
      .eq('rounds.tournament_id', tournament.id)
      .gt('rounds.points_per_correct_tip', 0)
    const ids = (matchRows ?? []).map(m => m.id as string)
    tippableMatches = ids.length
    if (ids.length) filedCounts = await fetchFiledCounts(createAdminClient(), ids, org.id)
  }

  const { data: paymentRows } = tournament
    ? await supabase.from('entry_payments').select('user_id').eq('tournament_id', tournament.id).eq('org_id', org.id)
    : { data: [] as { user_id: string }[] }
  const paidSet = new Set((paymentRows ?? []).map(p => p.user_id))

  const teamName = new Map((teamRows ?? []).map(t => [t.id as string, t.name as string]))
  const teams = [...teamName.values()]
  const views: MemberView[] = members.map(m => ({
    id: m.id,
    name: m.display_name,
    role: m.org_role,
    isMe: m.id === userId,
    filed: tournament ? filedCounts.get(m.id) ?? 0 : null,
    paid: paidSet.has(m.id),
    team: m.team_id ? teamName.get(m.team_id) ?? null : null,
  }))
  // Admins first, then alphabetical.
  views.sort((a, b) => (a.role === b.role ? a.name.localeCompare(b.name) : a.role === 'admin' ? -1 : 1))

  const showPaid = org.entry_fee > 0 && !!tournament
  const pot = prizes(members.length, org.entry_fee, org.prize_split)
  const paidCount = views.filter(v => v.paid).length
  const url = joinUrl(org.join_code)

  return (
    <main className="flex min-h-screen flex-col bg-[var(--paper)]">
      <AppHeader compName={org.comp_name} tournamentName={tournament?.name} isPlatformAdmin={me.is_admin} />

      <section className="uso-hero relative overflow-hidden px-5 py-8 text-white md:px-8 md:py-10">
        <span aria-hidden className="pointer-events-none absolute -top-5 right-0 select-none whitespace-nowrap font-serif font-bold leading-none"
              style={{ fontSize: 'clamp(110px, 20vw, 170px)', color: '#fff', opacity: 0.08, letterSpacing: '-0.03em' }}>
          {org.slug.slice(0, 8).toUpperCase()}
        </span>
        <div className="tp-wrap relative">
          <div className="text-[11px] font-semibold uppercase tracking-[0.2em]" style={{ color: '#B9CBF2' }}>
            {org.name} · {isAdmin ? 'You’re an admin' : 'Member'}
          </div>
          <h1 className="mt-2 font-serif text-[34px] font-bold uppercase leading-[1] md:text-[52px]">{org.comp_name}</h1>
          <div className="mt-5 flex flex-wrap gap-x-9 gap-y-3">
            <HeroStat label="Tippers" value={String(members.length)} />
            <HeroStat label="Entry" value={org.entry_fee > 0 ? money(org.entry_fee) : 'Free'} />
            {org.entry_fee > 0 && <HeroStat label="Pool" value={money(pot.pool)} />}
            {showPaid && <HeroStat label="Paid up" value={`${paidCount}/${members.length}`} />}
          </div>
        </div>
      </section>

      {welcome && (
        <section className="tp-wrap px-5 pt-5 md:px-8">
          <div className="rounded-[16px] p-5 md:p-6" style={{ background: 'var(--you-bg)', borderLeft: '4px solid var(--you-line)' }}>
            <div className="font-serif text-[22px] font-bold uppercase leading-none">Your comp is live.</div>
            <p className="mt-2 text-[14px] leading-[1.55] text-[var(--ink-2)]">
              Next: send the link below to the office, then set your entry fee and prize split. You can make a
              colleague a co-admin once they&apos;ve joined.
            </p>
          </div>
        </section>
      )}

      <div className="tp-wrap grid flex-1 grid-cols-1 gap-4 px-5 py-5 md:px-8 lg:grid-cols-[1.1fr_1fr]">
        <div className="space-y-4">
          <Card title="Invite the office" eyebrow={org.joining_open ? 'Link is live' : 'Link is off'}>
            <p className="mb-4 mt-0 text-[14px] leading-[1.55] text-[var(--ink-2)]">
              Anyone with this link can make an account and land straight in {org.comp_name}. No invite emails needed.
            </p>
            <InviteBox url={url} code={org.join_code} compName={org.comp_name} isAdmin={isAdmin} joiningOpen={org.joining_open} />
          </Card>

          <Card title="Your team" eyebrow={teams.length ? `${teams.length} ${teams.length === 1 ? 'team' : 'teams'} so far` : 'Optional'}>
            <p className="mb-4 mt-0 text-[14px] leading-[1.55] text-[var(--ink-2)]">
              Group up inside {org.name}. Teams get their own table on the standings page.
            </p>
            <TeamPicker key={views.find(v => v.isMe)?.team ?? ''} userId={userId} teams={teams} current={views.find(v => v.isMe)?.team ?? null} />
          </Card>

          {isAdmin ? (
            <Card title="Comp settings" eyebrow="Admins only">
              <SettingsForm name={org.name} compName={org.comp_name} entryFee={org.entry_fee} split={org.prize_split} players={members.length} />
            </Card>
          ) : (
            <Card title="The money" eyebrow="Set by your admin">
              {org.entry_fee > 0 ? (
                <div>
                  <p className="mt-0 text-[14px] text-[var(--ink-2)]">{money(org.entry_fee)} a head, per slam. Pool so far: <b className="text-[var(--ink)]">{money(pot.pool)}</b>.</p>
                  {pot.payouts.map((amt, i) => (
                    <div key={i} className="flex justify-between border-b border-dotted border-[var(--rule)] py-1.5 last:border-0">
                      <span className="text-[14px] text-[var(--ink-2)]">{PLACE_LABELS[i]} · {org.prize_split[i]}%</span>
                      <span className="font-serif text-[18px] font-bold tabular-nums">{money(amt)}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="m-0 text-[14px] text-[var(--ink-2)]">No entry fee. This one&apos;s for bragging rights.</p>
              )}
            </Card>
          )}
        </div>

        <Card
          title={`The room · ${members.length}`}
          eyebrow={tournament ? `${tournament.name}${tippableMatches ? ` · ${tippableMatches} matches loaded` : ''}` : 'Off-season'}
        >
          <ul className="m-0 list-none p-0">
            {views.map(v => (
              <li key={v.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-[var(--rule)] py-2.5 last:border-0">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-[15px] font-semibold text-[var(--ink)]">{v.name}</span>
                    {v.isMe && <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--blue)]">· you</span>}
                    {v.role === 'admin' && (
                      <span className="rounded-full bg-[var(--brick-surface)] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--brick)]">Admin</span>
                    )}
                  </div>
                  {(v.team || (v.filed !== null && tippableMatches > 0)) && (
                    <div className="mt-0.5 text-[12px] text-[var(--ink-3)]">
                      {[v.team, v.filed !== null && tippableMatches > 0 ? `${v.filed} picks filed` : null].filter(Boolean).join(' · ')}
                    </div>
                  )}
                </div>
                <MemberControls member={v} isAdmin={isAdmin} tournamentId={tournament?.id ?? null} showPaid={showPaid} teams={teams} />
              </li>
            ))}
          </ul>
          {members.length === 1 && (
            <p className="mb-0 mt-3 text-[13px] text-[var(--ink-3)]">Just you so far. Send the link around.</p>
          )}
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--rule)] pt-4">
            <Link href="/cup" className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--blue)] hover:text-[var(--brick)]">
              How {org.name} stacks up in the Company Cup →
            </Link>
          </div>
        </Card>
      </div>

      <TabBar tournamentSlug={tournament?.slug} />
    </main>
  )
}

function HeroStat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-[10px] font-semibold uppercase tracking-[0.18em]" style={{ color: '#8DA0D8' }}>{label}</div>
      <div className="mt-1 font-serif text-[30px] font-bold leading-none tabular-nums md:text-[34px]">{value}</div>
    </div>
  )
}

function Card({ title, eyebrow, children }: { title: string; eyebrow?: string; children: React.ReactNode }) {
  return (
    <article className="tp-card p-5 md:p-6">
      <div className="mb-4 flex items-baseline justify-between gap-3 border-b border-[var(--rule)] pb-3">
        <h2 className="m-0 font-serif text-[20px] font-bold uppercase tracking-[0.03em]">{title}</h2>
        {eyebrow && <span className="truncate text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--blue)]">{eyebrow}</span>}
      </div>
      {children}
    </article>
  )
}
