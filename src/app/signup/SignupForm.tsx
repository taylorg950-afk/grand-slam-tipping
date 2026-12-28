'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { TeamField } from '@/components/company/TeamField'
import SlamShowcase, { usFont } from '../SlamShowcase'

export type SignupMode = 'join' | 'start'

export interface LockedOrg {
  code: string
  name: string
  comp_name: string
  members: number
  teams?: string[]
}

interface Props {
  initialMode?: SignupMode
  initialCode?: string
  /** Set when arriving from a join link — the comp is fixed and shown up top. */
  lockedOrg?: LockedOrg
}

const CODE_RE = /^[A-Z0-9]{6}$/

export default function SignupForm({ initialMode = 'join', initialCode = '', lockedOrg }: Props) {
  const router = useRouter()
  const [mode, setMode] = useState<SignupMode>(lockedOrg ? 'join' : initialMode)
  const [code, setCode] = useState((lockedOrg?.code ?? initialCode).toUpperCase())
  const [company, setCompany] = useState('')
  const [compName, setCompName] = useState('')
  const [teams, setTeams] = useState<string[]>(lockedOrg?.teams ?? [])
  const [team, setTeam] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [verifySent, setVerifySent] = useState(false)

  const compPlaceholder = company.trim() ? `The ${company.trim()} Open` : 'e.g. The Acme Open'

  // A full code is enough to look up which teams already exist.
  async function changeCode(raw: string) {
    const clean = raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6)
    setCode(clean)
    setTeams([])
    if (!CODE_RE.test(clean)) return
    const { data } = await createClient().rpc('org_teams', { p_code: clean })
    setTeams(((data ?? []) as { name: string }[]).map(t => t.name))
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError('')

    if (password !== confirm) return setError('Passwords do not match.')
    if (password.length < 6) return setError('Password must be at least 6 characters.')

    const supabase = createClient()
    const metadata: Record<string, string> = {
      display_name: displayName.trim() || email.split('@')[0],
    }

    const teamName = team.trim()
    if (teamName && (teamName.length < 2 || teamName.length > 40)) return setError('Team names need 2 to 40 characters.')
    if (teamName) metadata.team_name = teamName

    setLoading(true)

    if (mode === 'join') {
      const clean = code.trim().toUpperCase()
      if (!CODE_RE.test(clean)) {
        setLoading(false)
        return setError('Join codes are six letters and numbers — check the one you were sent.')
      }
      // Check the code before creating the account, so nobody ends up with a
      // login that isn't attached to any comp.
      const { data: preview } = await supabase.rpc('org_preview', { p_code: clean })
      if (!preview || (Array.isArray(preview) && preview.length === 0)) {
        setLoading(false)
        return setError('That code doesn’t match an open comp. Check it with whoever sent it.')
      }
      metadata.join_code = clean
    } else {
      const name = company.trim()
      if (name.length < 2 || name.length > 60) {
        setLoading(false)
        return setError('Company name needs 2 to 60 characters.')
      }
      metadata.create_company = name
      metadata.comp_name = compName.trim() || `The ${name} Open`
    }

    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: `${window.location.origin}/auth/callback`,
        data: metadata,
      },
    })

    if (error) {
      setError(error.message)
      setLoading(false)
      return
    }

    if (data.session) {
      router.push(mode === 'start' ? '/company?welcome=1' : '/dashboard')
      router.refresh()
    } else {
      setVerifySent(true)
      setLoading(false)
    }
  }

  const heading = lockedOrg
    ? { eyebrow: 'You’re invited', title: lockedOrg.comp_name, sub: `${lockedOrg.name} · ${lockedOrg.members} ${lockedOrg.members === 1 ? 'tipper' : 'tippers'} in so far. Make an account and you’re in.` }
    : mode === 'join'
      ? { eyebrow: 'Join the room', title: 'Pull up a chair', sub: 'Got a join code from your office comp? Pop it in and make an account.' }
      : { eyebrow: 'Start a comp', title: 'Run one for your office', sub: 'Set up your company’s comp in a minute. You’ll get a link to send around.' }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[var(--paper)] p-4 md:p-8">
      <div
        className="login-shell w-full overflow-hidden rounded-[28px] bg-[var(--paper-2)]"
        style={{ maxWidth: 1140, boxShadow: '0 30px 80px -45px rgba(0,48,143,0.55)' }}
      >
        <SlamShowcase />

        <div className="px-6 py-9 md:px-10 md:py-12">
          <Link href="/" className="login-mobilebrand mb-7 items-center gap-2.5">
            <span aria-hidden className="size-[11px] rounded-full bg-[var(--spark)]" style={{ boxShadow: '0 0 0 3px rgba(217,236,60,0.25)' }} />
            <span className={`${usFont.className} text-[20px] font-bold uppercase tracking-[0.06em]`}>The Tipping Post</span>
          </Link>

          {!lockedOrg && (
            <div role="tablist" aria-label="How are you joining?" className="mb-7 grid grid-cols-2 gap-1 rounded-[14px] p-1" style={{ background: 'var(--paper-3)', border: '1px solid var(--rule)' }}>
              {(['join', 'start'] as const).map(m => (
                <button
                  key={m}
                  type="button"
                  role="tab"
                  aria-selected={mode === m}
                  onClick={() => { setMode(m); setTeam(''); setError('') }}
                  className="min-h-[44px] rounded-[10px] text-[12px] font-semibold uppercase tracking-[0.12em] transition-colors"
                  style={mode === m
                    ? { background: 'var(--brick)', color: '#fff' }
                    : { background: 'transparent', color: 'var(--ink-2)' }}
                >
                  {m === 'join' ? 'I have a code' : 'Start a comp'}
                </button>
              ))}
            </div>
          )}

          <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--ink-3)]">{heading.eyebrow}</div>
          <h1 className={`${usFont.className} mt-1 text-[32px] font-bold uppercase leading-[1] tracking-[0.01em] md:text-[36px]`}>{heading.title}</h1>
          <p className="mt-2 text-[14px] leading-[1.5] text-[var(--ink-2)]">{heading.sub}</p>

          {verifySent ? (
            <div className="mt-7 rounded-[16px] p-5 text-center" style={{ background: 'var(--paper-3)' }}>
              <div className="mb-1.5 font-serif text-[22px] font-bold text-[var(--ink)]">Almost there.</div>
              <p className="m-0 text-[14px] text-[var(--ink-2)]">
                We sent a verification link to <b className="font-semibold text-[var(--ink)]">{email}</b>. Click it to finish signing up.
              </p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="mt-7 space-y-4">
              {mode === 'join' && !lockedOrg && (
                <Field
                  id="code" label="Join code" type="text" value={code}
                  onChange={changeCode}
                  placeholder="ABC123" required autoFocus mono
                />
              )}
              {mode === 'start' && (
                <>
                  <Field id="company" label="Company name" type="text" value={company} onChange={setCompany} placeholder="e.g. Acme Advisory" required autoFocus />
                  <Field id="compName" label="Comp name (optional)" type="text" value={compName} onChange={setCompName} placeholder={compPlaceholder} />
                </>
              )}
              <Field id="email" label="Work email" type="email" value={email} onChange={setEmail} placeholder="you@company.com" required autoFocus={!!lockedOrg} />
              <Field id="displayName" label="Your name" type="text" value={displayName} onChange={setDisplayName} placeholder="how you'll appear on the leaderboard" />
              <TeamField teams={mode === 'join' ? teams : []} value={team} onChange={setTeam} />
              <Field id="password" label="Password" type="password" value={password} onChange={setPassword} required minLength={6} />
              <Field id="confirm" label="Confirm password" type="password" value={confirm} onChange={setConfirm} required minLength={6} />

              {error && <p role="alert" className="m-0 text-[13px] text-[var(--down)]">{error}</p>}

              <button type="submit" disabled={loading} className="tp-cta min-h-[48px] w-full disabled:cursor-not-allowed disabled:opacity-50">
                {loading
                  ? 'Setting you up…'
                  : mode === 'start' ? 'Create my comp →' : lockedOrg ? `Join ${lockedOrg.comp_name} →` : 'Join the comp →'}
              </button>
            </form>
          )}

          <p className="mt-6 text-center text-[13px] text-[var(--ink-2)]">
            Already have an account?{' '}
            <Link href={lockedOrg ? `/login?next=/join/${lockedOrg.code}` : '/login'} className="font-semibold text-[var(--blue)] hover:text-[var(--brick)]">Sign in</Link>.
          </p>
        </div>
      </div>
    </main>
  )
}

interface FieldProps {
  id: string
  label: string
  type: string
  value: string
  onChange: (v: string) => void
  placeholder?: string
  required?: boolean
  autoFocus?: boolean
  minLength?: number
  mono?: boolean
}

function Field({ id, label, type, value, onChange, placeholder, required, autoFocus, minLength, mono }: FieldProps) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="tp-eyebrow block">{label}</label>
      <input
        id={id} type={type} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} required={required} autoFocus={autoFocus} minLength={minLength}
        autoComplete={type === 'password' ? 'new-password' : id === 'email' ? 'email' : id === 'code' ? 'off' : undefined}
        className={`block min-h-[46px] w-full rounded-[12px] px-3.5 py-2.5 text-[15px] text-[var(--ink)] placeholder:text-[var(--ink-3)] focus:border-[var(--brick)] focus:outline-none ${mono ? 'font-mono text-[18px] tracking-[0.3em]' : ''}`}
        style={{ background: 'var(--paper-2)', border: '1px solid #D6DEF0' }}
      />
    </div>
  )
}
