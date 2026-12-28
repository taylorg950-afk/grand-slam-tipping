'use client'

import { useCallback, useState } from 'react'
import { countryName } from '@/lib/countries'
import type { PlayerInfo } from '@/lib/players'

/** Round photo with the player's flag tucked into the corner. Falls back to an initial. */
export function PlayerFace({ name, player, size = 44, tint = '#1B4DD8' }: {
  name: string; player?: PlayerInfo; size?: number; tint?: string
}) {
  const [broken, setBroken] = useState(false)
  // A photo can fail before React is listening, so check once on arrival too.
  const check = useCallback((img: HTMLImageElement | null) => {
    if (img?.complete && img.naturalWidth === 0) setBroken(true)
  }, [])
  const photo = player?.photo_url && !broken ? player.photo_url : null
  const flag = Math.round(size * 0.46)
  return (
    <span className="relative shrink-0" style={{ width: size, height: size }}>
      {photo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          ref={check} src={photo} alt="" loading="lazy" decoding="async" onError={() => setBroken(true)}
          className="size-full rounded-full object-cover" style={{ objectPosition: '50% 15%', background: 'var(--paper-3)' }}
        />
      ) : (
        <span aria-hidden className="flex size-full items-center justify-center rounded-full font-semibold text-white" style={{ background: tint, fontSize: size * 0.42 }}>
          {name.trim()[0] ?? '?'}
        </span>
      )}
      {player?.country && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={`/flags/${player.country}.svg`} alt="" title={countryName(player.country)}
          className="absolute rounded-[3px]" width={flag} height={Math.round(flag * 0.75)}
          style={{ right: -4, bottom: -2, boxShadow: '0 0 0 1.5px #fff' }}
        />
      )}
    </span>
  )
}

/** "Australia", in small print, for under or beside a name. */
export function PlayerCountry({ player }: { player?: PlayerInfo }) {
  if (!player?.country) return null
  return <span className="block text-[12px] font-normal leading-[1.3] text-[var(--ink-3)]">{countryName(player.country)}</span>
}
