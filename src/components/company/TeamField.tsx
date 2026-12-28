'use client'

import { useState } from 'react'

const NEW = '__new__'
const box = 'block min-h-[46px] w-full rounded-[12px] px-3.5 py-2.5 text-[15px] text-[var(--ink)] placeholder:text-[var(--ink-3)] focus:border-[var(--brick)] focus:outline-none'
const boxStyle = { background: 'var(--paper-2)', border: '1px solid #D6DEF0' }

/** Pick one of the company's teams or name a new one. Optional. */
export function TeamField({ teams, value, onChange, id = 'team', label = 'Your team (optional)' }: {
  teams: string[]; value: string; onChange: (v: string) => void; id?: string; label?: string
}) {
  const [adding, setAdding] = useState(false)
  const typing = adding || teams.length === 0
  return (
    <div className="space-y-1.5">
      <label htmlFor={typing && teams.length > 0 ? `${id}-new` : id} className="tp-eyebrow block">{label}</label>
      {teams.length > 0 && (
        <select
          id={id} value={adding ? NEW : value} className={box} style={boxStyle}
          onChange={e => {
            const isNew = e.target.value === NEW
            setAdding(isNew)
            onChange(isNew ? '' : e.target.value)
          }}
        >
          <option value="">No team</option>
          {teams.map(t => <option key={t} value={t}>{t}</option>)}
          <option value={NEW}>Add a new team…</option>
        </select>
      )}
      {typing && (
        <input
          id={teams.length > 0 ? `${id}-new` : id} type="text" value={value} maxLength={40} autoComplete="off"
          onChange={e => onChange(e.target.value)} placeholder="e.g. Transport, or Sam's team" className={box} style={boxStyle}
        />
      )}
    </div>
  )
}
