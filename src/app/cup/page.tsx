import Link from 'next/link'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { currentUserId } from '@/lib/current-user'
import { fetchMe, CUP_MIN_TIPPERS } from '@/lib/org'
import { AppHeader } from '@/components/company/AppHeader'
import { TabBar } from '@/components/TabBar'
import CupRaceChart, { type CupRaceRow, type CupRaceSeries } from '@/components/charts/CupRaceChart'

export const metadata = { title: 'The Company Cup' }

interface CupRow {
  org_id: string
  company: string
  comp_name: string
  members: number
  tippers: number
  total_points: number
  avg_points: number | string
  top_points: number
  top_tipper: string | null
  correct: number
  judged: number
  is_mine: boolean
}

interface RoundRow { org_id: string; round_name: string; sort_order: number; avg_points: number | string }

interface Tournament { id: string; name: string; slug: string; start_date: string; end_date: string; is_active: boolean }

const ROUND_SHORT: Record<string, string> = { R128: 'R128', R64: 'R64', R32: 'R32', R16: 'R16', QF: 'QF', SF: 'SF', F: 'Final' }

function rankCompanies(rows: CupRow[]) {
  return rows
    .filter(r => r.tippers > 0)
    .sort((a, b) => Number(b.avg_points) - Number(a.avg_points) || b.tippers - a.tippers || a.company.localeCompare(b.company))
}

function ordinal(n: number) {
  const v = n % 100
  if (v >= 11 && v <= 13) return `${n}th`
  return `${n}${['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`
}

export default async function CupPage({ searchParams }: { searchParams: Promise<{ t?: string }> }) {
  const userId = await currentUserId()
  if (!userId) redirect('/login')
  const supabase = await createClient()
  const { t } = await searchParams

  const [me, { data: tournamentRows }] = await Promise.all([
    fetchMe(supabase, userId),
    supabase.from('tournaments').select('id, name, slug, start_date, end_date, is_active').order('start_date', { ascending: false }),
  ])
  if (!me?.org) redirect('/onboarding')
  const org = me.org

  // Practice runs aren't real slams, so they stay out of the Cup.
  const tournaments = ((tournamentRows ?? []) as Tournament[]).filter(x => !/practice/i.test(x.slug))
  const active = tournaments.find(x => x.is_active) ?? null
  const tournament = tournaments.find(x => x.slug === t) ?? active ?? tournaments[0] ?? null

  if (!tournament) {
    return (
      <main className="flex min-h-screen flex-col bg-[var(--paper)]">
        <AppHeader compName={org.comp_name} isPlatformAdmin={me.is_admin} />
        <section className="mx-auto max-w-2xl flex-1 px-5 py-20 text-center">
          <h1 className="font-serif text-[40px] font-bold uppercase leading-none">No slams loaded yet</h1>
          <p className="mt-3 text-[var(--ink-2)]">The Company Cup starts with the first ball of the next slam.</p>
        </section>
        <TabBar />
      </main>
    )
  }

  const today = new Date().toISOString().slice(0, 10)
  const past = tournaments.filter(x => x.id !== tournament.id && x.end_date < today).slice(0, 6)

  const [{ data: cupData }, { data: roundData }, ...pastResults] = await Promise.all([
    supabase.rpc('company_cup', { p_tournament: tournament.id }),
    supabase.rpc('company_cup_rounds', { p_tournament: tournament.id }),
    ...past.map(p => supabase.rpc('company_cup', { p_tournament: p.id })),
  ])

  const all = rankCompanies((cupData ?? []) as CupRow[])
  const ranked = all.filter(r => r.tippers >= CUP_MIN_TIPPERS)
  const provisional = all.filter(r => r.tippers < CUP_MIN_TIPPERS)
  const mine = all.find(r => r.is_mine) ?? null
  const myRank = ranked.findIndex(r => r.is_mine)
  const leader = ranked[0] ?? null
  const totalTippers = all.reduce((a, r) => a + r.tippers, 0)

  // Race chart: running average per company across scored rounds.
  const rounds = (roundData ?? []) as RoundRow[]
  const roundOrder = [...new Map(rounds.map(r => [r.sort_order, r.round_name])).entries()].sort((a, b) => a[0] - b[0])
  const chartOrgs = ranked.length ? ranked : all
  const running: Record<string, number> = {}
  const raceData: CupRaceRow[] = roundOrder.map(([sort, name]) => {
    const row: CupRaceRow = { round: ROUND_SHORT[name] ?? name }
    for (const o of chartOrgs) {
      const r = rounds.find(x => x.org_id === o.org_id && x.sort_order === sort)
      running[o.org_id] = (running[o.org_id] ?? 0) + Number(r?.avg_points ?? 0)
      row[o.org_id] = Math.round(running[o.org_id] * 10) / 10
    }
    return row
  })
  const raceSeries: CupRaceSeries[] = chartOrgs.map(o => ({ orgId: o.org_id, name: o.company, isMine: o.is_mine }))

  const champions = past.map((p, i) => {
    const rows = rankCompanies(((pastResults[i]?.data ?? []) as CupRow[])).filter(r => r.tippers >= CUP_MIN_TIPPERS)
    return { tournament: p, winner: rows[0] ?? null, field: rows.length }
  }).filter(c => c.winner)

  const headline = !mine || mine.tippers === 0
    ? { a: `${org.name} haven’t`, b: 'filed a pick yet' }
    : myRank === 0
      ? { a: `${org.name}`, b: ranked.length > 1 ? `lead all ${ranked.length} companies` : 'are out on their own' }
      : myRank > 0
        ? { a: `${org.name} sit ${ordinal(myRank + 1)}`, b: `${(Number(leader!.avg_points) - Number(mine.avg_points)).toFixed(1)} pts off ${leader!.company}` }
        : { a: `${org.name} need`, b: `${CUP_MIN_TIPPERS - mine.tippers} more ${CUP_MIN_TIPPERS - mine.tippers === 1 ? 'tipper' : 'tippers'} to be ranked` }

  return (
    <main className="flex min-h-screen flex-col bg-[var(--paper)]">
      <AppHeader compName={org.comp_name} tournamentName={tournament.name} isPlatformAdmin={me.is_admin} />

      {/* Hero */}
      <section className="uso-hero relative overflow-hidden px-5 py-8 text-white md:px-8 md:py-11">
        <span aria-hidden className="pointer-events-none absolute -top-6 right-0 select-none whitespace-nowrap font-serif font-bold leading-none"
              style={{ fontSize: 'clamp(120px, 22vw, 200px)', color: '#fff', opacity: 0.07, letterSpacing: '-0.03em' }}>
          CUP
        </span>
        <div className="tp-wrap relative">
          <div className="text-[11px] font-semibold uppercase tracking-[0.2em]" style={{ color: '#B9CBF2' }}>
            The Company Cup · {tournament.name}
          </div>
          <h1 className="mt-2 font-serif text-[34px] font-bold uppercase leading-[0.98] md:text-[54px]">
            {headline.a}
            <br />
            <span style={{ color: 'var(--spark)' }}>{headline.b}</span>
          </h1>
          <div className="mt-6 flex flex-wrap gap-x-10 gap-y-3">
            <HeroStat label="Companies" value={String(all.length)} />
            <HeroStat label="Tippers" value={String(totalTippers)} />
            {mine && mine.tippers > 0 && <HeroStat label="Your avg" value={Number(mine.avg_points).toFixed(1)} />}
            {leader && <HeroStat label="Leading avg" value={Number(leader.avg_points).toFixed(1)} />}
          </div>
        </div>
      </section>

      {/* Slam switcher */}
      {tournaments.length > 1 && (
        <nav aria-label="Choose a slam" className="tp-wrap flex gap-2 overflow-x-auto px-5 pt-5 md:px-8">
          {tournaments.map(x => {
            const on = x.id === tournament.id
            return (
              <Link
                key={x.id}
                href={x.is_active && !t ? '/cup' : `/cup?t=${x.slug}`}
                className="inline-flex min-h-[40px] shrink-0 items-center rounded-full px-4 text-[11px] font-semibold uppercase tracking-[0.12em]"
                style={on
                  ? { background: 'var(--brick)', color: '#fff' }
                  : { background: 'var(--paper-2)', color: 'var(--ink-2)', border: '1px solid var(--rule)' }}
              >
                {x.name}{x.is_active ? ' · live' : ''}
              </Link>
            )
          })}
        </nav>
      )}

      <div className="tp-wrap grid flex-1 grid-cols-1 gap-4 px-5 py-5 md:px-8 lg:grid-cols-[1.25fr_1fr]">
        {/* Ladder */}
        <article className="tp-card p-5 md:p-6">
          <div className="mb-1 flex items-baseline justify-between border-b border-[var(--rule)] pb-3">
            <h2 className="m-0 font-serif text-[20px] font-bold uppercase tracking-[0.04em]">The ladder</h2>
            <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--blue)]">Avg pts per tipper</span>
          </div>

          {ranked.length === 0 ? (
            <p className="py-6 text-[14px] text-[var(--ink-2)]">
              Nobody&apos;s ranked yet. A company joins the ladder once {CUP_MIN_TIPPERS} of its people have filed picks.
            </p>
          ) : (
            <ol className="m-0 list-none p-0">
              {ranked.map((r, i) => <LadderRow key={r.org_id} r={r} rank={i + 1} />)}
            </ol>
          )}

          {provisional.length > 0 && (
            <div className="mt-5">
              <div className="tp-eyebrow mb-1">Waiting on numbers · fewer than {CUP_MIN_TIPPERS} tippers</div>
              <ol className="m-0 list-none p-0">
                {provisional.map(r => <LadderRow key={r.org_id} r={r} rank={null} />)}
              </ol>
            </div>
          )}
        </article>

        <div className="space-y-4">
          {raceData.length > 0 && raceSeries.length > 0 && (
            <article className="tp-card p-5 md:p-6">
              <div className="mb-4 flex items-baseline justify-between border-b border-[var(--rule)] pb-3">
                <h2 className="m-0 font-serif text-[20px] font-bold uppercase tracking-[0.04em]">The race</h2>
                <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--ink-3)]">Running avg, by round</span>
              </div>
              <CupRaceChart data={raceData} series={raceSeries} />
            </article>
          )}

          <article className="tp-card p-5 md:p-6">
            <div className="mb-3 border-b border-[var(--rule)] pb-3">
              <h2 className="m-0 font-serif text-[20px] font-bold uppercase tracking-[0.04em]">How the Cup works</h2>
            </div>
            <ul className="m-0 space-y-2.5 pl-0 text-[14px] leading-[1.55] text-[var(--ink-2)] [&>li]:list-none">
              <li><b className="text-[var(--ink)]">Averages, not totals.</b> Each company scores the average points of everyone who&apos;s filed a pick, so a small team can beat a big one.</li>
              <li><b className="text-[var(--ink)]">Same draw, same points.</b> Every company tips the same matches under the same scoring as your own comp.</li>
              <li><b className="text-[var(--ink)]">Picks stay home.</b> Only company totals cross the fence. Nobody outside {org.name} sees your picks.</li>
              <li><b className="text-[var(--ink)]">{CUP_MIN_TIPPERS} to qualify.</b> A company needs at least {CUP_MIN_TIPPERS} tippers to be ranked, so one lucky punter can&apos;t top the ladder alone.</li>
            </ul>
          </article>

          {champions.length > 0 && (
            <article className="tp-card p-5 md:p-6">
              <div className="mb-2 border-b border-[var(--rule)] pb-3">
                <h2 className="m-0 font-serif text-[20px] font-bold uppercase tracking-[0.04em]">Past champions</h2>
              </div>
              {champions.map(c => (
                <Link key={c.tournament.id} href={`/cup?t=${c.tournament.slug}`} className="flex items-baseline justify-between gap-3 border-b border-dotted border-[var(--rule)] py-2.5 last:border-0">
                  <span className="text-[13px] text-[var(--ink-2)]">{c.tournament.name}</span>
                  <span className="text-right">
                    <span className="font-serif text-[17px] font-bold uppercase">{c.winner!.company}</span>
                    <span className="ml-2 text-[12px] tabular-nums text-[var(--ink-3)]">{Number(c.winner!.avg_points).toFixed(1)}</span>
                  </span>
                </Link>
              ))}
            </article>
          )}

          <Link href="/company" className="tp-card flex items-center justify-between gap-3 p-5 hover:border-[var(--blue)]">
            <span className="text-[14px] text-[var(--ink-2)]">More tippers means a steadier average. <b className="text-[var(--ink)]">Bring in the office.</b></span>
            <span className="shrink-0 text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--blue)]">Invite →</span>
          </Link>
        </div>
      </div>

      <TabBar tournamentSlug={active?.slug} />
    </main>
  )
}

function LadderRow({ r, rank }: { r: CupRow; rank: number | null }) {
  const accuracy = r.judged > 0 ? Math.round((r.correct / r.judged) * 100) : null
  return (
    <li
      className="flex items-center gap-3 border-b border-[var(--rule)] py-3 last:border-0"
      style={r.is_mine ? { background: 'var(--you-bg)', boxShadow: 'inset 3px 0 0 var(--you-line)', marginInline: -12, paddingInline: 12, borderRadius: 8 } : undefined}
    >
      <span className="w-8 shrink-0 text-center font-serif text-[22px] font-bold italic tabular-nums"
            style={{ color: rank === 1 ? 'var(--brick)' : 'var(--ink-3)' }}>
        {rank ?? '–'}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="truncate text-[15px] font-semibold text-[var(--ink)]">{r.company}</span>
          {r.is_mine && <span className="shrink-0 text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--blue)]">· you</span>}
        </div>
        <div className="mt-0.5 truncate text-[12px] text-[var(--ink-3)]">
          {r.tippers} {r.tippers === 1 ? 'tipper' : 'tippers'}
          {accuracy !== null ? ` · ${accuracy}% right` : ''}
          {r.top_tipper && r.top_points > 0 ? ` · best: ${r.top_tipper} (${r.top_points})` : ''}
        </div>
      </div>
      <span className="font-serif text-[26px] font-bold leading-none tabular-nums" style={{ color: rank === 1 ? 'var(--brick)' : 'var(--ink)' }}>
        {Number(r.avg_points).toFixed(1)}
      </span>
    </li>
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
