'use client'

import { useState, useTransition } from 'react'
import { AEST_TZ } from '@/lib/time'
import type { FeedTournament } from '@/lib/results/api-tennis'
import type { FeedComparison, FeedReport } from '@/lib/results/feed-sync'
import { checkFeedNow, saveFeed, searchFeed, testFeed } from './feed-actions'

export interface FeedState {
  feed_key: string | null; feed_name: string | null; feed_on: boolean; feed_auto_email: boolean
  feed_synced_at: string | null; feed_report: FeedReport | null
}

export default function FeedPanel({ tournamentId, slug, name, state }: { tournamentId: string; slug: string; name: string; state: FeedState }) {
  const [pending, start] = useTransition()
  const [error, setError] = useState('')
  const [search, setSearch] = useState(name.replace(/\b\d{4}\b/, '').trim())
  const [found, setFound] = useState<FeedTournament[] | null>(null)
  const [report, setReport] = useState<FeedReport | null>(state.feed_report)

  const [test, setTest] = useState<FeedComparison | null>(null)

  const save = (change: Parameters<typeof saveFeed>[2]) => {
    setError('')
    start(async () => { const r = await saveFeed(tournamentId, slug, change); if (r.error) setError(r.error) })
  }
  const when = (iso: string) => new Date(iso).toLocaleString('en-AU', { timeZone: AEST_TZ, weekday: 'short', hour: 'numeric', minute: '2-digit' })

  return (
    <div className="space-y-3 rounded-lg border border-[var(--rule)] bg-white p-4 text-sm">
      <div className="font-medium">Live results</div>
      <p className="m-0 text-xs text-[var(--ink-3)]">Checks every 2 minutes while matches are on, and every 10 otherwise, for scores, results, start times and qualifiers&apos; names. Results you enter yourself are never overwritten.</p>

      <div className="flex flex-col gap-2 sm:flex-row">
        <input value={search} onChange={e => setSearch(e.target.value)} aria-label="Tournament to find in the feed" className="min-w-0 flex-1 rounded-md border border-[var(--rule)] px-3 py-1.5" />
        <button
          type="button" disabled={pending} className="tp-cta-outline disabled:opacity-50"
          onClick={() => { setError(''); start(async () => { const r = await searchFeed(search); if (r.error) setError(r.error); setFound(r.found ?? null) }) }}
        >Find tournament</button>
      </div>
      {found && (found.length === 0
        ? <p className="m-0 text-xs text-[var(--ink-3)]">Nothing found. Try fewer words.</p>
        : <div className="flex flex-wrap gap-2">
            {found.map(t => (
              <button key={t.key} type="button" disabled={pending} onClick={() => { save({ feed_key: t.key, feed_name: t.name }); setFound(null) }}
                className="rounded-md border border-[var(--rule)] px-3 py-1.5 hover:border-[var(--brick)]">{t.name} · {t.type}</button>
            ))}
          </div>)}

      {state.feed_key && (
        <>
          <div>Following <b>{state.feed_name}</b></div>
          <label className="flex min-h-[32px] items-center gap-2">
            <input type="checkbox" checked={state.feed_on} disabled={pending} onChange={e => save({ feed_on: e.target.checked })} className="size-4 accent-[var(--brick)]" />
            Check automatically
          </label>
          <label className="flex min-h-[32px] items-center gap-2">
            <input type="checkbox" checked={state.feed_auto_email} disabled={pending} onChange={e => save({ feed_auto_email: e.target.checked })} className="size-4 accent-[var(--brick)]" />
            Email everyone when a round opens for tips
          </label>
          <button
            type="button" disabled={pending} className="tp-cta-outline disabled:opacity-50"
            onClick={() => { setError(''); start(async () => { const r = await checkFeedNow(tournamentId, slug); if ('at' in r) setReport(r); else setError(r.error) }) }}
          >{pending ? 'Checking…' : 'Check now'}</button>
        </>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button" disabled={pending} className="tp-cta-outline disabled:opacity-50"
          onClick={() => { setError(''); setTest(null); start(async () => { const r = await testFeed(tournamentId); if ('ours' in r && !r.error) setTest(r); else setError(r.error ?? 'The comparison failed.') }) }}
        >{pending ? 'Working…' : 'Test against past results'}</button>
        <span className="text-xs text-[var(--ink-3)]">Only compares. Changes nothing.</span>
      </div>
      {test && (
        <div role="status" className="space-y-2 border-t border-[var(--rule)] pt-3 text-xs text-[var(--ink-2)]">
          <div><b>{test.feed}</b>: {test.found} of {test.ours} matches found, {test.sameWinner} winners agree, {test.sameScore} scores agree.</div>
          <div><b>How the feed labels matches</b>
            <ul className="m-0 pl-4">{test.labels.map(l => <li key={l.label}>{l.label}: {l.count} (e.g. {l.example})</li>)}</ul>
          </div>
          {test.differences.length > 0 && (
            <div><b>Differences ({test.differences.length})</b><ul className="m-0 pl-4">{test.differences.map(x => <li key={x}>{x}</li>)}</ul></div>
          )}
          {test.spare.length > 0 && (
            <div><b>In the feed but not matched ({test.spare.length})</b><ul className="m-0 pl-4">{test.spare.map((x, i) => <li key={i}>{x}</li>)}</ul></div>
          )}
        </div>
      )}
      {error && <p role="alert" className="m-0 text-[var(--down)]">{error}</p>}
      {report && (
        <div role="status" className="space-y-1 border-t border-[var(--rule)] pt-3 text-xs text-[var(--ink-2)]">
          <div>Last check {when(report.at)} AEST: {report.error
            ? <span className="text-[var(--down)]">{report.error}</span>
            : `${report.matched} matches found, ${report.results.length} new results, ${report.live} on court, ${report.times} times updated.`}</div>
          {!!report.log?.length && (
            <details><summary className="cursor-pointer">Recent changes ({report.log.length})</summary>
              <ul className="m-0 max-h-[220px] overflow-y-auto pl-4">{report.log.map((l, i) => <li key={i}>{when(l.at)}: {l.text}</li>)}</ul>
            </details>
          )}
          {report.attention.length > 0 && (
            <div className="text-[var(--down)]"><b>Needs you:</b><ul className="m-0 pl-4">{report.attention.map(a => <li key={a}>{a}</li>)}</ul></div>
          )}
        </div>
      )}
    </div>
  )
}
