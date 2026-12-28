import Link from 'next/link'

interface Props {
  /** The company's comp, e.g. "The Scyne Open". */
  compName?: string | null
  tournamentName?: string | null
  isPlatformAdmin?: boolean
  hasCompany?: boolean
  homeHref?: string
}

/**
 * The masthead for the company-aware pages: wordmark, which comp you're in,
 * and the links that don't belong in the tab bar.
 */
export function AppHeader({ compName, tournamentName, isPlatformAdmin, hasCompany = true, homeHref = '/dashboard' }: Props) {
  return (
    <header className="flex items-center justify-between gap-3 border-b border-[var(--rule)] bg-[var(--paper-2)] px-5 py-4 md:px-8">
      <Link href={homeHref} className="flex min-w-0 items-center gap-3">
        <span aria-hidden className="size-[11px] shrink-0 rounded-full bg-[var(--spark)]" style={{ boxShadow: '0 0 0 3px rgba(217,236,60,0.25)' }} />
        <span className="min-w-0">
          <span className="block font-serif text-[16px] font-bold uppercase leading-[1.05] tracking-[0.04em] sm:text-[20px] sm:leading-none sm:tracking-[0.06em] md:text-[22px]">The Tipping Post</span>
          {compName && (
            <span className="mt-1 block truncate text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--blue)]">{compName}</span>
          )}
        </span>
        {tournamentName && (
          <span className="hidden shrink-0 rounded-full bg-[var(--brick-surface)] px-2.5 py-1 font-serif text-[12px] font-semibold uppercase leading-none tracking-[0.14em] text-[var(--brick)] lg:inline">
            {tournamentName}
          </span>
        )}
      </Link>
      <nav className="flex shrink-0 items-center gap-2.5 text-[10px] font-semibold uppercase tracking-[0.06em] sm:gap-4 sm:text-[11px] sm:tracking-[0.14em] md:gap-5">
        {hasCompany && <Link href="/cup" className="text-[var(--ink-2)] hover:text-[var(--ink)]">Cup</Link>}
        {hasCompany && <Link href="/company" className="text-[var(--ink-2)] hover:text-[var(--ink)]">Company</Link>}
        {isPlatformAdmin && <Link href="/admin" className="text-[var(--brick)]">Admin</Link>}
        <Link href="/profile" className="text-[var(--ink-2)] hover:text-[var(--ink)]">Profile</Link>
      </nav>
    </header>
  )
}
