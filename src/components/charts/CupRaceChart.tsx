'use client'

import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts'

/** One row per scored round: each company's running average points per tipper. */
export interface CupRaceRow {
  round: string
  [orgId: string]: string | number
}

export interface CupRaceSeries {
  orgId: string
  name: string
  isMine: boolean
}

interface Props {
  data: CupRaceRow[]
  /** In current standing order, leader first. */
  series: CupRaceSeries[]
}

// Same validated palette and roles as RankChart: electric blue is reserved for
// your company, the leaders take a colour each in standing order, and the rest
// fold into a muted "+ N others" so the chart stays readable at 20 companies.
const MINE_COLOUR = '#1B4DD8'
const SERIES_COLOURS = ['#1C7A4B', '#6C5CE7', '#A9741F', '#1F9E8A', '#C24B2C']
const OTHERS_COLOUR = 'rgba(11,20,55,0.22)'

function configure(series: CupRaceSeries[]) {
  let i = 0
  return series.map(s => {
    if (s.isMine) return { ...s, colour: MINE_COLOUR, width: 3, dashed: false, dot: true, named: true }
    if (i < SERIES_COLOURS.length) return { ...s, colour: SERIES_COLOURS[i++], width: 2, dashed: false, dot: false, named: true }
    return { ...s, colour: OTHERS_COLOUR, width: 1, dashed: true, dot: false, named: false }
  })
}

function CupTooltip({ active, payload, label, names }: {
  active?: boolean
  payload?: Array<{ dataKey: string; value: number; stroke: string }>
  label?: string
  names: Record<string, string>
}) {
  if (!active || !payload?.length) return null
  const sorted = [...payload].sort((a, b) => b.value - a.value)
  return (
    <div style={{
      background: 'var(--paper-2)', border: '1px solid var(--rule)', borderRadius: 12,
      boxShadow: '0 14px 30px -20px rgba(0,48,143,0.4)', padding: '10px 14px', fontSize: 13, minWidth: 200,
    }}>
      <p style={{ color: 'var(--ink-2)', marginBottom: 6, fontSize: 12 }}>After {label}</p>
      {sorted.map((e, i) => (
        <div key={e.dataKey} style={{ display: 'flex', justifyContent: 'space-between', gap: 16, marginBottom: 3 }}>
          <span style={{ color: 'var(--ink-2)', display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ width: 10, height: 2, background: e.stroke, display: 'inline-block' }} />
            {i + 1}. {names[e.dataKey]}
          </span>
          <span style={{ fontWeight: 500, color: 'var(--ink)', fontVariantNumeric: 'tabular-nums' }}>{e.value.toFixed(1)}</span>
        </div>
      ))}
    </div>
  )
}

export default function CupRaceChart({ data, series }: Props) {
  const cfg = configure(series)
  const names = Object.fromEntries(series.map(s => [s.orgId, s.name]))
  const others = cfg.filter(s => !s.named).length
  // Draw the muted lines first so the named ones sit on top.
  const drawOrder = [...cfg].sort((a, b) => Number(a.named) - Number(b.named) || Number(a.isMine) - Number(b.isMine))

  return (
    <div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 16px', marginBottom: 16 }}>
        {cfg.filter(s => s.named).map(s => (
          <div key={s.orgId} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <div style={{ width: 16, height: s.isMine ? 3 : 2, borderRadius: 1, background: s.colour }} />
            <span style={{ fontSize: 13, color: s.isMine ? 'var(--ink)' : 'var(--ink-2)', fontWeight: s.isMine ? 600 : 400 }}>
              {s.name}{s.isMine ? ' · you' : ''}
            </span>
          </div>
        ))}
        {others > 0 && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <div style={{ width: 16, height: 1, background: OTHERS_COLOUR }} />
            <span style={{ fontSize: 13, color: 'var(--ink-3)' }}>+ {others} others</span>
          </div>
        )}
      </div>

      <ResponsiveContainer width="100%" height={280}>
        <LineChart data={data} margin={{ top: 12, right: 8, bottom: 0, left: -8 }}>
          <CartesianGrid vertical={false} stroke="rgba(11,20,55,0.08)" strokeOpacity={1} />
          <XAxis dataKey="round" tick={{ fontSize: 12, fill: 'var(--ink-2)' }} axisLine={false} tickLine={false} />
          <YAxis tick={{ fontSize: 12, fill: 'var(--ink-2)' }} axisLine={false} tickLine={false} width={42} allowDecimals={false} />
          <Tooltip content={<CupTooltip names={names} />} />
          {drawOrder.map(s => (
            <Line
              key={s.orgId}
              type="linear"
              dataKey={s.orgId}
              name={s.name}
              stroke={s.colour}
              strokeWidth={s.width}
              strokeDasharray={s.dashed ? '4 3' : undefined}
              dot={s.dot ? { r: 4, fill: s.colour, strokeWidth: 2, stroke: 'var(--paper-2)' } : false}
              activeDot={{ r: 5, strokeWidth: 2, stroke: 'var(--paper-2)' }}
              isAnimationActive={false}
            />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}
