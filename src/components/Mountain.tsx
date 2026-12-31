import { CAMPS } from '../lib/yearGoals'

const W = 400
const H = 170
const BASE = 150
const START_X = 24
const TOP_X = 330
const TOP_Y = 34

/** Gleiches Ziel = gleicher Berg: kleiner Zufallsgenerator aus der ID */
function seeded(id: string) {
  let s = [...id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7)
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 2 ** 32
  }
}

type Pt = [number, number]

function ridge(id: string): Pt[] {
  const rnd = seeded(id)
  const n = 9
  return Array.from({ length: n + 1 }, (_, i): Pt => {
    const t = i / n
    const jitter = i === 0 || i === n ? 0 : (rnd() - 0.5) * 16
    return [START_X + t * (TOP_X - START_X), BASE - 6 - t ** 1.25 * (BASE - 6 - TOP_Y) + jitter]
  })
}

function pointAt(pts: Pt[], f: number): Pt {
  const x = START_X + Math.min(1, Math.max(0, f)) * (TOP_X - START_X)
  const i = Math.max(1, pts.findIndex((p) => p[0] >= x - 0.001))
  const [a, b] = [pts[i - 1], pts[i]]
  return [x, a[1] + ((x - a[0]) / (b[0] - a[0])) * (b[1] - a[1])]
}

const line = (pts: Pt[]) => pts.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ')

/** Berg mit Camps; das Emoji steht beim aktuellen Stand, die gestrichelte Linie beim Soll von heute */
export function Mountain({ id, color, emoji, fraction, expected }: { id: string; color: string; emoji: string; fraction: number; expected: number | null }) {
  const pts = ridge(id)
  const f = Math.min(1, Math.max(0, fraction))
  const here = pointAt(pts, f)
  const climbed: Pt[] = [...pts.filter((p) => p[0] < here[0]), here]
  const ghost = expected !== null && f < 1 ? pointAt(pts, expected) : null
  const summit = pts[pts.length - 1]

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="block w-full" role="img" aria-label={`${Math.round(fraction * 100)} Prozent geschafft`}>
      <polygon points={`0,${BASE} 60,96 118,122 190,62 252,108 306,74 ${W},128 ${W},${BASE}`} fill="#fff" opacity={0.025} />
      <polygon points={`${START_X},${BASE} ${line(pts)} 362,92 ${W},${BASE}`} fill="#fff" opacity={0.06} />
      <polygon points={`${START_X},${BASE} ${line(climbed)} ${here[0]},${BASE}`} fill={color} opacity={0.2} />
      <polyline points={line(pts)} fill="none" stroke="#fff" strokeOpacity={0.22} strokeWidth={1.5} strokeDasharray="2 5" strokeLinecap="round" />
      <polyline points={line(climbed)} fill="none" stroke={color} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
      <line x1={0} x2={W} y1={BASE} y2={BASE} stroke="#fff" strokeOpacity={0.1} />

      {CAMPS.slice(0, 3).map((c, i) => {
        const [x, y] = pointAt(pts, c.at)
        const on = f >= c.at
        return (
          <g key={c.name}>
            <path d={`M${x - 7},${y + 1} L${x},${y - 10} L${x + 7},${y + 1} Z`} fill={on ? color : '#26262b'} stroke={on ? color : '#5b5b63'} strokeWidth={1.2} strokeLinejoin="round" />
            <text x={x} y={BASE + 14} textAnchor="middle" fontSize={11} fill={on ? color : '#8a8a93'}>
              {`C${i + 1}`}
            </text>
          </g>
        )
      })}

      <g>
        <line x1={summit[0]} x2={summit[0]} y1={summit[1]} y2={summit[1] - 26} stroke={f >= 1 ? color : '#8a8a93'} strokeWidth={2} strokeLinecap="round" />
        <path d={`M${summit[0]},${summit[1] - 26} l17,6 l-17,6 Z`} fill={f >= 1 ? color : '#5b5b63'} />
      </g>

      {ghost && (
        <g>
          <line x1={ghost[0]} x2={ghost[0]} y1={ghost[1]} y2={BASE} stroke="#fff" strokeOpacity={0.55} strokeWidth={1.3} strokeDasharray="3 3" />
          <circle cx={ghost[0]} cy={ghost[1]} r={3.5} fill="#121215" stroke="#fff" strokeOpacity={0.8} strokeWidth={1.4} />
        </g>
      )}

      <g className="mq-climber" style={{ transform: `translate(${here[0]}px, ${here[1]}px)` }}>
        <circle cy={-15} r={14} fill="#121215" stroke={color} strokeWidth={2} />
        <text y={-14.5} textAnchor="middle" dominantBaseline="central" fontSize={15}>
          {emoji}
        </text>
      </g>
    </svg>
  )
}
