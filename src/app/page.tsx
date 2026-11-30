import Link from 'next/link'
import { redirect } from 'next/navigation'
import { currentUserId } from '@/lib/current-user'

// Main draw of the next slam. Update each season (or once the AO 2027
// tournament row exists, read it from there instead).
const NEXT_SLAM = { name: 'Australian Open', short: 'AO', starts: '2027-01-17T11:00:00+11:00', city: 'Melbourne' }

function daysUntil(iso: string, now: Date) {
  return Math.max(0, Math.ceil((new Date(iso).getTime() - now.getTime()) / 86_400_000))
}

export default async function Home() {
  if (await currentUserId()) redirect('/dashboard')

  const days = daysUntil(NEXT_SLAM.starts, new Date())

  return (
    <main className="flex min-h-screen flex-col bg-[var(--paper)]">
      {/* Top bar */}
      <header className="flex items-center justify-between gap-4 border-b border-[var(--rule)] bg-[var(--paper-2)] px-5 py-4 md:px-8">
        <Link href="/" className="flex items-center gap-3">
          <span aria-hidden className="size-[11px] rounded-full bg-[var(--spark)]" style={{ boxShadow: '0 0 0 3px rgba(217,236,60,0.25)' }} />
          <span className="font-serif text-[20px] font-bold uppercase leading-none tracking-[0.06em] md:text-[22px]">The Tipping Post</span>
        </Link>
        <nav className="flex items-center gap-4 md:gap-6">
          <Link href="/login" className="whitespace-nowrap text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--ink-2)] hover:text-[var(--ink)]">Sign in</Link>
          {/* Wrapped: .tp-cta sets display outside Tailwind's layers, so `hidden` on it wouldn't stick. */}
          <span className="hidden sm:block"><Link href="/signup?mode=start" className="tp-cta">Start a comp</Link></span>
        </nav>
      </header>

      {/* Hero */}
      <section className="uso-hero relative overflow-hidden px-5 pb-12 pt-10 text-white md:px-8 md:pb-20 md:pt-16">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0"
          style={{
            backgroundImage:
              'linear-gradient(90deg, rgba(255,255,255,0.07) 1px, transparent 1px), linear-gradient(rgba(255,255,255,0.07) 1px, transparent 1px)',
            backgroundSize: '56px 56px',
            maskImage: 'linear-gradient(90deg, transparent 20%, #000 80%)',
            WebkitMaskImage: 'linear-gradient(90deg, transparent 20%, #000 80%)',
          }}
        />
        <div className="tp-wrap relative grid grid-cols-1 items-end gap-10 lg:grid-cols-[1.35fr_1fr]">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.14em]" style={{ background: 'var(--spark)', color: 'var(--spark-ink)' }}>
              <span aria-hidden className="size-[7px] rounded-full bg-[var(--spark-ink)]" />
              {NEXT_SLAM.name} · {days > 0 ? `${days} days to go` : 'on now'}
            </div>
            <h1 className="mt-5 font-serif text-[46px] font-bold uppercase leading-[0.92] tracking-[0.005em] md:text-[76px]">
              The office tipping comp,
              <br />
              <span style={{ color: 'var(--spark)' }}>for every slam.</span>
            </h1>
            <p className="mt-5 max-w-[560px] text-[16px] leading-[1.55] md:text-[17px]" style={{ color: '#C3CEEC' }}>
              Your company gets its own room: its own leaderboard, entry fee and bragging rights. Then the Company Cup
              puts every office on one ladder, so you finally find out who knows their tennis.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/signup?mode=start" className="tp-cta min-h-[48px] px-6 text-[11px]" style={{ display: 'inline-flex', alignItems: 'center', background: 'var(--spark)', color: 'var(--spark-ink)' }}>
                Start a comp for your office →
              </Link>
              <Link href="/signup" className="inline-flex min-h-[48px] items-center rounded-[12px] px-6 text-[11px] font-semibold uppercase tracking-[0.2em] text-white" style={{ border: '1px solid rgba(255,255,255,0.35)' }}>
                I have a join code
              </Link>
            </div>
          </div>

          {/* A taste of the Cup */}
          <div className="rounded-[20px] p-5 md:p-6" style={{ background: 'rgba(11,20,55,0.45)', border: '1px solid rgba(255,255,255,0.14)' }}>
            <div className="flex items-baseline justify-between border-b pb-3" style={{ borderColor: 'rgba(255,255,255,0.14)' }}>
              <span className="font-serif text-[20px] font-bold uppercase tracking-[0.04em]">The Company Cup</span>
              <span className="text-[10px] font-semibold uppercase tracking-[0.16em]" style={{ color: '#8DA0D8' }}>Avg pts / tipper</span>
            </div>
            {[
              { name: 'Your office', pts: '212.4', you: true },
              { name: 'The firm across the road', pts: '198.0' },
              { name: 'Head office', pts: '187.6' },
              { name: 'That consultancy', pts: '154.2' },
            ].map((r, i) => (
              <div key={r.name} className="flex items-center gap-3 border-b py-3 last:border-0" style={{ borderColor: 'rgba(255,255,255,0.08)' }}>
                <span className="w-6 font-serif text-[20px] font-bold italic tabular-nums" style={{ color: i === 0 ? 'var(--spark)' : '#8DA0D8' }}>{i + 1}</span>
                <span className="flex-1 text-[14px]" style={{ color: r.you ? '#fff' : '#C3CEEC', fontWeight: r.you ? 600 : 400 }}>{r.name}</span>
                <span className="font-serif text-[20px] font-bold tabular-nums">{r.pts}</span>
              </div>
            ))}
            <p className="mt-3 text-[12px]" style={{ color: '#8DA0D8' }}>Ranked on average, so a five-person team can beat a fifty-person firm.</p>
          </div>
        </div>
      </section>

      {/* How it works */}
      <section className="tp-wrap px-5 py-12 md:px-8 md:py-16">
        <div className="tp-eyebrow tp-eyebrow--brick">How it works</div>
        <h2 className="mt-2 font-serif text-[32px] font-bold uppercase leading-[1] md:text-[44px]">Up and running before the draw drops.</h2>
        <div className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-3">
          {[
            { n: '01', h: 'Start your comp', p: 'Name it (“The Acme Open” has a ring to it), set an entry fee and how the pool splits. Takes a minute.' },
            { n: '02', h: 'Send the link', p: 'You get a join link and a six-character code. Drop it in Teams or Slack. Nobody needs an invite email.' },
            { n: '03', h: 'Tip every match', p: 'The draw, results and scoring are handled for you. Picks lock at first serve and the leaderboard updates as results land.' },
          ].map(s => (
            <article key={s.n} className="tp-card p-6">
              <div className="font-serif text-[44px] font-bold leading-none tabular-nums text-[var(--blue)]">{s.n}</div>
              <h3 className="mt-4 font-serif text-[22px] font-bold uppercase leading-none">{s.h}</h3>
              <p className="mt-3 text-[14px] leading-[1.6] text-[var(--ink-2)]">{s.p}</p>
            </article>
          ))}
        </div>
      </section>

      {/* Features */}
      <section className="border-y border-[var(--rule)] bg-[var(--paper-2)] px-5 py-12 md:px-8 md:py-16">
        <div className="tp-wrap grid grid-cols-1 gap-x-10 gap-y-8 md:grid-cols-2 lg:grid-cols-3">
          {[
            { h: 'Your own room', p: 'Only your colleagues see your name and your picks. Your leaderboard, your banter, your prize pool.' },
            { h: 'The Company Cup', p: 'Every company on one ladder, ranked on average points per tipper. Individual picks never leave your company.' },
            { h: 'Admin tools that do the boring bits', p: 'Set the entry fee and prize split, tick off who’s paid, promote co-admins, refresh the join code.' },
            { h: 'No copying homework', p: 'Each match locks at its scheduled start. Picks stay hidden until then, and the lock is enforced by the database, not just the page.' },
            { h: 'Points that build', p: 'Each round is worth double the one before, so it stays alive until the final. Walkovers are voided fairly.' },
            { h: 'All four slams', p: 'Melbourne, Paris, London, New York. Each slam is a fresh table and a fresh shot at the pool.' },
          ].map(f => (
            <div key={f.h} className="border-t-2 border-[var(--ink)] pt-4">
              <h3 className="font-serif text-[21px] font-bold uppercase leading-[1.05]">{f.h}</h3>
              <p className="mt-2 text-[14px] leading-[1.6] text-[var(--ink-2)]">{f.p}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Closing CTA */}
      <section className="tp-wrap px-5 py-14 text-center md:px-8 md:py-20">
        <div className="tp-eyebrow">{NEXT_SLAM.name} · {NEXT_SLAM.city} · main draw from 17 January</div>
        <h2 className="mx-auto mt-3 max-w-[760px] font-serif text-[36px] font-bold uppercase leading-[0.98] md:text-[56px]">
          Get your office in before the first ball.
        </h2>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Link href="/signup?mode=start" className="tp-cta min-h-[48px] px-6 text-[11px]" style={{ display: 'inline-flex', alignItems: 'center' }}>Start a comp →</Link>
          <Link href="/signup" className="tp-cta-outline min-h-[48px] px-6 text-[11px]" style={{ display: 'inline-flex', alignItems: 'center' }}>Join with a code</Link>
        </div>
      </section>

      <footer className="border-t border-[var(--rule)] px-5 py-6 text-center text-[12px] text-[var(--ink-3)] md:px-8">
        The Tipping Post · a friendly tipping comp for workplaces. Not affiliated with any tournament.
      </footer>
    </main>
  )
}
