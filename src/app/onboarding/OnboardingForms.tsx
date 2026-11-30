'use client'

import { useActionState, useState } from 'react'
import { joinWithCode, startCompany, type FormState } from './actions'

export function JoinCodeForm({ initialCode = '', compact = false }: { initialCode?: string; compact?: boolean }) {
  const [state, action, pending] = useActionState<FormState, FormData>(joinWithCode, null)
  const [code, setCode] = useState(initialCode.toUpperCase())
  return (
    <form action={action} className="space-y-3">
      {!compact && <label htmlFor="code" className="tp-eyebrow block">Join code</label>}
      <div className="flex gap-2">
        <input
          id="code" name="code" value={code} required autoComplete="off" placeholder="ABC123"
          onChange={e => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))}
          className="block min-h-[48px] w-full min-w-0 rounded-[12px] px-3.5 font-mono text-[18px] tracking-[0.3em] text-[var(--ink)] placeholder:text-[var(--ink-3)] focus:border-[var(--brick)] focus:outline-none"
          style={{ background: 'var(--paper-2)', border: '1px solid #D6DEF0' }}
        />
        <button type="submit" disabled={pending || code.length !== 6} className="tp-cta min-h-[48px] shrink-0 disabled:cursor-not-allowed disabled:opacity-50">
          {pending ? 'Joining…' : 'Join →'}
        </button>
      </div>
      {state?.error && <p role="alert" className="m-0 text-[13px] text-[var(--down)]">{state.error}</p>}
    </form>
  )
}

export function StartCompanyForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(startCompany, null)
  const [company, setCompany] = useState('')
  return (
    <form action={action} className="space-y-3.5">
      <div className="space-y-1.5">
        <label htmlFor="company" className="tp-eyebrow block">Company name</label>
        <input
          id="company" name="company" required minLength={2} maxLength={60} value={company} onChange={e => setCompany(e.target.value)}
          placeholder="e.g. Acme Advisory"
          className="block min-h-[46px] w-full rounded-[12px] px-3.5 text-[15px] text-[var(--ink)] placeholder:text-[var(--ink-3)] focus:border-[var(--brick)] focus:outline-none"
          style={{ background: 'var(--paper-2)', border: '1px solid #D6DEF0' }}
        />
      </div>
      <div className="space-y-1.5">
        <label htmlFor="comp_name" className="tp-eyebrow block">Comp name (optional)</label>
        <input
          id="comp_name" name="comp_name" maxLength={60}
          placeholder={company.trim() ? `The ${company.trim()} Open` : 'e.g. The Acme Open'}
          className="block min-h-[46px] w-full rounded-[12px] px-3.5 text-[15px] text-[var(--ink)] placeholder:text-[var(--ink-3)] focus:border-[var(--brick)] focus:outline-none"
          style={{ background: 'var(--paper-2)', border: '1px solid #D6DEF0' }}
        />
      </div>
      {state?.error && <p role="alert" className="m-0 text-[13px] text-[var(--down)]">{state.error}</p>}
      <button type="submit" disabled={pending} className="tp-cta min-h-[48px] w-full disabled:cursor-not-allowed disabled:opacity-50">
        {pending ? 'Setting it up…' : 'Create my comp →'}
      </button>
    </form>
  )
}
