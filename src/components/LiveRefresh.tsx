'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'

/**
 * Refreshes the page's data every minute while something is on court. Only
 * while the tab is showing, and once more when someone comes back to it.
 */
export function LiveRefresh({ active }: { active: boolean }) {
  const router = useRouter()
  useEffect(() => {
    if (!active) return
    let last = Date.now()
    const tick = () => {
      if (document.visibilityState !== 'visible' || Date.now() - last < 55_000) return
      last = Date.now()
      router.refresh()
    }
    const id = window.setInterval(tick, 60_000)
    document.addEventListener('visibilitychange', tick)
    return () => { window.clearInterval(id); document.removeEventListener('visibilitychange', tick) }
  }, [active, router])
  return null
}
