'use client'

import { useActionState } from 'react'
import { syncPlayers, type PlayerSync } from './player-actions'

export default function SyncPlayersForm({ slug, defaultUrl }: { slug: string; defaultUrl?: string }) {
  const [state, action, pending] = useActionState<PlayerSync | null, FormData>(syncPlayers, null)
  return (
    <form action={action} className="space-y-2 rounded-lg border border-[var(--rule)] bg-white p-4">
      <input type="hidden" name="slug" value={slug} />
      <div className="text-sm font-medium">Player photos and countries</div>
      <p className="m-0 text-xs text-[var(--ink-3)]">Reads them from the Wikipedia draw page. Run it once the draw is imported, and again if qualifiers are added.</p>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input name="url" aria-label="Wikipedia draw URL for players" defaultValue={defaultUrl} className="min-w-0 flex-1 rounded-md border border-[var(--rule)] px-3 py-1.5 text-sm" />
        <button type="submit" disabled={pending} className="tp-cta-outline disabled:opacity-50">{pending ? 'Fetching…' : 'Get photos and countries'}</button>
      </div>
      {state?.error && <p role="alert" className="m-0 text-sm text-[var(--down)]">{state.error}</p>}
      {state?.saved !== undefined && (
        <p role="status" className="m-0 text-sm text-[var(--olive)]">
          {state.saved} players saved, {state.photos} with a photo.
          {!!state.missing?.length && <span className="text-[var(--ink-2)]"> Not found: {state.missing.join(', ')}.</span>}
        </p>
      )}
    </form>
  )
}
