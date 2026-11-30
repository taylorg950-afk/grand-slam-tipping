import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { currentUserId } from '@/lib/current-user'
import { fetchMe } from '@/lib/org'
import { AppHeader } from '@/components/company/AppHeader'
import { JoinCodeForm, StartCompanyForm } from './OnboardingForms'

export const metadata = { title: 'Find your comp' }

/**
 * Where someone lands when they have an account but no company — they signed
 * up before companies existed, left one, or were removed from one.
 */
export default async function OnboardingPage({
  searchParams,
}: {
  searchParams: Promise<{ code?: string }>
}) {
  const userId = await currentUserId()
  if (!userId) redirect('/login')
  const supabase = await createClient()
  const me = await fetchMe(supabase, userId)
  if (me?.org) redirect('/dashboard')
  const { code } = await searchParams

  const firstName = me?.display_name?.split(/[.\s@]/)[0] ?? 'mate'

  return (
    <main className="flex min-h-screen flex-col bg-[var(--paper)]">
      <AppHeader hasCompany={false} isPlatformAdmin={me?.is_admin} homeHref="/onboarding" />

      <section className="uso-hero px-5 py-9 text-white md:px-8 md:py-12">
        <div className="tp-wrap">
          <div className="text-[11px] font-semibold uppercase tracking-[0.2em]" style={{ color: '#B9CBF2' }}>One more step</div>
          <h1 className="mt-2 font-serif text-[32px] font-bold uppercase leading-[1] md:text-[48px]">
            G&apos;day {firstName}. <span style={{ color: 'var(--spark)' }}>Which comp are you in?</span>
          </h1>
          <p className="mt-3 max-w-[560px] text-[15px] leading-[1.5]" style={{ color: '#C3CEEC' }}>
            Every company runs its own room. Join yours with the code your organiser sent, or start one and invite the office.
          </p>
        </div>
      </section>

      <section className="tp-wrap grid flex-1 grid-cols-1 gap-4 px-5 py-7 md:grid-cols-2 md:px-8">
        <article className="tp-card p-5 md:p-7">
          <div className="tp-eyebrow tp-eyebrow--brick">Option one</div>
          <h2 className="mt-2 font-serif text-[24px] font-bold uppercase leading-none">I&apos;ve got a code</h2>
          <p className="mb-5 mt-2 text-[14px] leading-[1.55] text-[var(--ink-2)]">
            Six letters and numbers, usually at the end of a join link like <span className="font-mono text-[13px]">/join/ABC123</span>.
          </p>
          <JoinCodeForm initialCode={code ?? ''} />
        </article>

        <article className="tp-card p-5 md:p-7">
          <div className="tp-eyebrow tp-eyebrow--brick">Option two</div>
          <h2 className="mt-2 font-serif text-[24px] font-bold uppercase leading-none">Start one for my company</h2>
          <p className="mb-5 mt-2 text-[14px] leading-[1.55] text-[var(--ink-2)]">
            You&apos;ll be the comp admin: set the entry fee and prize split, send the link, and keep an eye on who&apos;s paid.
          </p>
          <StartCompanyForm />
        </article>
      </section>
    </main>
  )
}
