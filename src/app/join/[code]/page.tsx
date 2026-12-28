import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { fetchMe } from '@/lib/org'
import SignupForm from '../../signup/SignupForm'
import { JoinCodeForm } from '../../onboarding/OnboardingForms'

interface Preview { name: string; comp_name: string; members: number }

export async function generateMetadata({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params
  const supabase = await createClient()
  const { data } = await supabase.rpc('org_preview', { p_code: code })
  const org = (data as Preview[] | null)?.[0]
  return org
    ? { title: `Join ${org.comp_name}`, description: `You've been invited to ${org.comp_name} — ${org.name}'s grand slam tipping comp.` }
    : { title: 'Join a comp' }
}

/**
 * A company's join link. Strangers get a sign-up form with the comp fixed;
 * people already signed in get a one-tap join (or a note if they're already in
 * a company).
 */
export default async function JoinPage({ params }: { params: Promise<{ code: string }> }) {
  const { code: rawCode } = await params
  const code = rawCode.toUpperCase()
  const supabase = await createClient()

  const [{ data: previewRows }, { data: { user } }, { data: teamRows }] = await Promise.all([
    supabase.rpc('org_preview', { p_code: code }),
    supabase.auth.getUser(),
    supabase.rpc('org_teams', { p_code: code }),
  ])
  const org = (previewRows as Preview[] | null)?.[0] ?? null

  if (!org) {
    return (
      <Shell>
        <div className="tp-eyebrow">Hmm</div>
        <h1 className="font-serif mt-1 text-[34px] font-bold uppercase leading-[1]">That link&apos;s gone cold</h1>
        <p className="mt-3 text-[14px] leading-[1.55] text-[var(--ink-2)]">
          The code <span className="font-mono">{code}</span> doesn&apos;t match an open comp. It may have been changed, or the comp
          may have closed its doors. Ask your organiser for a fresh link.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link href="/signup" className="tp-cta">Enter a code</Link>
          <Link href="/signup?mode=start" className="tp-cta-outline">Start your own comp</Link>
        </div>
      </Shell>
    )
  }

  if (!user) {
    return <SignupForm lockedOrg={{ code, ...org, teams: ((teamRows ?? []) as { name: string }[]).map(t => t.name) }} />
  }

  const me = await fetchMe(supabase, user.id)
  const lockedName = org.comp_name

  if (me?.org && me.org.join_code === code) {
    return (
      <Shell>
        <div className="tp-eyebrow tp-eyebrow--brick">Already in</div>
        <h1 className="font-serif mt-1 text-[34px] font-bold uppercase leading-[1]">You&apos;re in {lockedName}</h1>
        <p className="mt-3 text-[14px] text-[var(--ink-2)]">Nothing to do here. Go and file some picks.</p>
        <Link href="/dashboard" className="tp-cta mt-6">To the dashboard →</Link>
      </Shell>
    )
  }

  if (me?.org) {
    return (
      <Shell>
        <div className="tp-eyebrow">One comp at a time</div>
        <h1 className="font-serif mt-1 text-[34px] font-bold uppercase leading-[1]">You&apos;re already in {me.org.comp_name}</h1>
        <p className="mt-3 text-[14px] leading-[1.55] text-[var(--ink-2)]">
          Each person plays for one company, so you can&apos;t switch to {lockedName}. If you joined the wrong one by
          mistake and haven&apos;t filed any picks yet, ask an admin of your current comp to remove you, then use this link again.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link href="/company" className="tp-cta-outline">Company page</Link>
          <Link href="/dashboard" className="tp-cta">Back to my comp</Link>
        </div>
      </Shell>
    )
  }

  return (
    <Shell>
      <div className="tp-eyebrow tp-eyebrow--brick">You&apos;re invited</div>
      <h1 className="font-serif mt-1 text-[34px] font-bold uppercase leading-[1]">{lockedName}</h1>
      <p className="mt-2 text-[14px] text-[var(--ink-2)]">
        {org.name} · {org.members} {org.members === 1 ? 'tipper' : 'tippers'} in so far.
      </p>
      <div className="mt-6">
        <JoinCodeForm initialCode={code} compact />
      </div>
    </Shell>
  )
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[var(--paper)] p-4">
      <div className="tp-card w-full max-w-[520px] p-6 md:p-9" style={{ boxShadow: '0 30px 80px -45px rgba(0,48,143,0.55)' }}>
        <Link href="/" className="mb-7 flex items-center gap-2.5">
          <span aria-hidden className="size-[11px] rounded-full bg-[var(--spark)]" style={{ boxShadow: '0 0 0 3px rgba(217,236,60,0.25)' }} />
          <span className="font-serif text-[20px] font-bold uppercase tracking-[0.06em]">The Tipping Post</span>
        </Link>
        {children}
      </div>
    </main>
  )
}
