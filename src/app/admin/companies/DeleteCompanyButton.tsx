'use client'

import { useState, useTransition } from 'react'
import { deleteCompany } from './actions'

export default function DeleteCompanyButton({ id, name, members }: { id: string; name: string; members: number }) {
  const [pending, start] = useTransition()
  const [error, setError] = useState('')
  return (
    <span>
      <button
        type="button"
        disabled={pending}
        onClick={() => {
          if (!window.confirm(`Delete ${name}? Its ${members} ${members === 1 ? 'member' : 'members'} keep their accounts and picks but drop out of any company until they join another. This can't be undone.`)) return
          setError('')
          start(async () => {
            const res = await deleteCompany(id)
            if ('error' in res) setError(res.error)
          })
        }}
        className="text-xs font-semibold uppercase tracking-[0.12em] text-[var(--down)] hover:opacity-80 disabled:opacity-50"
      >
        {pending ? 'Deleting…' : 'Delete'}
      </button>
      {error && <span className="ml-2 text-xs text-[var(--down)]">{error}</span>}
    </span>
  )
}
