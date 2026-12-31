import { addDays, dayKey, parseDay } from './time'

export type Pace = 'even' | 'ramp' | 'none'

export interface YearGoal {
  id: string
  year: number
  title: string
  emoji: string
  unit: string
  color: string
  target: number
  pace: Pace
  starts_on: string
  ends_on: string
  reward: string | null
  created_at: string
}

export type YearGoalInput = Omit<YearGoal, 'id' | 'created_at'>

export interface YearGoalLog {
  id: string
  goal_id: string
  logged_on: string
  amount: number
  created_at: string
}

/** Sanfter Start: beim Ziel "100 Mal" etwa 1x pro Woche im Januar, 2 bis 3x pro Woche im Herbst */
const RAMP_EXPONENT = 1.3

const days = (a: Date, b: Date) => Math.round((b.getTime() - a.getTime()) / 86400_000)

/** Summe ohne Gleitkomma-Reste (0.1 + 0.2) */
export const sumLogs = (logs: YearGoalLog[]) => Math.round(logs.reduce((s, l) => s + l.amount, 0) * 100) / 100

/** Soll-Fortschritt (0..1) bis einschließlich heute, null ohne Soll-Tempo */
export function expectedFraction(g: YearGoal, today = parseDay(dayKey())): number | null {
  if (g.pace === 'none') return null
  const start = parseDay(g.starts_on)
  const total = days(start, addDays(parseDay(g.ends_on), 1))
  const t = Math.min(1, Math.max(0, days(start, addDays(today, 1)) / total))
  return g.pace === 'ramp' ? t ** RAMP_EXPONENT : t
}

export const fmtNum = (n: number) => n.toLocaleString('de-DE', { maximumFractionDigits: 2 })

/** Camps auf dem Weg zum Gipfel */
export const CAMPS = [
  { at: 0.25, name: 'Camp 1' },
  { at: 0.5, name: 'Camp 2' },
  { at: 0.75, name: 'Camp 3' },
  { at: 1, name: 'Gipfel' },
]

/** Zuletzt erreichte Station: 0 = Basislager … 4 = Gipfel */
export const stationIndex = (fraction: number) => CAMPS.filter((c) => fraction >= c.at).length
