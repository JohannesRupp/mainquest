import { useMemo, useState, type ReactNode } from 'react'
import migrationSql from '../../supabase/migrations/005_year_goals.sql?raw'
import { Mountain } from '../components/Mountain'
import { Button, Card, Icon, Modal, QUEST_COLORS, inputBase, inputCls } from '../components/ui'
import { addDays, dayKey, parseDay, startOfWeek } from '../lib/time'
import { useLocalState } from '../lib/useLocalState'
import { useYearGoals } from '../lib/useYearGoals'
import { CAMPS, expectedFraction, fmtNum, stationIndex, sumLogs, type Pace, type YearGoal, type YearGoalInput, type YearGoalLog } from '../lib/yearGoals'

const SUMMIT_METERS = 1000

type Draft = Omit<YearGoalInput, 'target'> & { target: number | null; hint?: string }

/** Im Dezember plant man schon das nächste Jahr */
const defaultYear = () => {
  const d = new Date()
  return d.getMonth() === 11 ? d.getFullYear() + 1 : d.getFullYear()
}

const blank = (year: number, color: string): Draft => ({
  year,
  title: '',
  emoji: '🎯',
  unit: 'Mal',
  color,
  target: null,
  pace: 'even',
  starts_on: `${year}-01-01`,
  ends_on: `${year}-12-31`,
  reward: null,
})

/** Startvorschläge, werden vor dem Anlegen im Editor geöffnet */
const suggestions = (year: number): Draft[] => [
  { ...blank(year, '#4ade80'), title: 'Sport machen', emoji: '🏃', unit: 'Einheiten', target: 100, pace: 'ramp' },
  { ...blank(year, '#60a5fa'), title: 'Prüfungen bestehen', emoji: '🎓', unit: 'Prüfungen', pace: 'none', hint: 'Wie viele Prüfungen hast du angemeldet?' },
  { ...blank(year, '#f472b6'), title: 'Etwas nur zum Spaß machen', emoji: '🏐', target: 22, starts_on: `${year}-02-01` },
  { ...blank(year, '#f5b942'), emoji: '🚀', hint: 'Was würdest du angehen, wenn du keine Angst hättest zu scheitern?' },
]

export function YearGoalsView() {
  const store = useYearGoals()
  const { status, error, clearError, logs } = store
  const [year, setYear] = useState(defaultYear)
  const [editing, setEditing] = useState<{ draft: Draft; id?: string } | null>(null)
  const [layout, setLayout] = useLocalState<'list' | 'mountains'>('mainquest.goalsLayout', 'list')
  const [openId, setOpenId] = useState<string | null>(null)
  const [loggingId, setLoggingId] = useState<string | null>(null)

  const goals = useMemo(() => store.goals.filter((g) => g.year === year), [store.goals, year])
  const logsOf = useMemo(() => {
    const m = new Map<string, YearGoalLog[]>()
    for (const l of logs) m.set(l.goal_id, [...(m.get(l.goal_id) ?? []), l])
    return m
  }, [logs])

  if (status === 'loading') return <p className="text-muted">Lade…</p>
  if (status === 'missing') return <SetupCard onRetry={store.load} />

  const stats = goals.map((g) => {
    const fraction = sumLogs(logsOf.get(g.id) ?? []) / g.target
    return { fraction, expected: expectedFraction(g) }
  })
  const meters = Math.round(stats.reduce((s, x) => s + Math.min(1, x.fraction), 0) * SUMMIT_METERS)
  const nextColor = QUEST_COLORS.find((c) => !goals.some((g) => g.color === c)) ?? QUEST_COLORS[goals.length % QUEST_COLORS.length]
  const newGoal = () => setEditing({ draft: blank(year, nextColor) })
  const logging = goals.find((g) => g.id === loggingId)

  return (
    <div>
      <div className="mb-4 flex items-end justify-between gap-4 md:mb-8">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-medium tracking-tight md:text-4xl">Jahresziele</h1>
            <div className="flex items-center rounded-xl border border-line bg-panel">
              <button aria-label="Vorheriges Jahr" onClick={() => setYear(year - 1)} className="p-2.5 text-muted hover:text-white">
                <Icon.left className="h-4 w-4" />
              </button>
              <span className="tabular text-[15px]">{year}</span>
              <button aria-label="Nächstes Jahr" onClick={() => setYear(year + 1)} className="p-2.5 text-muted hover:text-white">
                <Icon.chevron className="h-4 w-4" />
              </button>
            </div>
          </div>
          <p className={`mt-2 text-white/50 ${goals.length ? 'hidden md:block' : ''}`}>Jedes Ziel ist ein Berg. Jeder Eintrag bringt dich höher.</p>
        </div>
        {goals.length > 0 && (
          <Button variant="primary" className="px-3 py-2.5 md:px-5" aria-label="Neues Ziel" onClick={newGoal}>
            <Icon.plus className="h-4 w-4" /> <span className="hidden md:inline">Neues Ziel</span>
          </Button>
        )}
      </div>

      {error && (
        <div className="mb-4 flex items-start justify-between gap-3 rounded-xl border border-bad/40 bg-bad/10 p-3 text-sm text-bad">
          <span>{error}</span>
          <button aria-label="Meldung schließen" onClick={clearError}>✕</button>
        </div>
      )}

      {goals.length > 0 && (
        <div className="mb-4 grid grid-cols-3 overflow-hidden rounded-2xl border border-line bg-panel md:mb-8">
          <Stat label="Höhenmeter" value={fmtNum(meters)} sub={`von ${fmtNum(goals.length * SUMMIT_METERS)}`} />
          <Stat label="Gipfel" value={String(stats.filter((s) => s.fraction >= 1).length)} sub={`von ${goals.length}`} />
          <YearStat year={year} />
        </div>
      )}

      {goals.length === 0 ? (
        <Suggestions year={year} onPick={(draft) => setEditing({ draft })} onBlank={newGoal} />
      ) : (
        <>
          <div className="mb-4 flex w-fit rounded-xl border border-line bg-panel p-1 text-[15px]">
            {(
              [
                ['list', 'Liste'],
                ['mountains', 'Berge'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                aria-pressed={layout === id}
                onClick={() => setLayout(id)}
                className={`rounded-lg px-4 py-1.5 transition ${layout === id ? 'bg-panel-2 text-white' : 'text-white/45 hover:text-white'}`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className={layout === 'list' ? 'grid grid-cols-1 items-start gap-2 lg:grid-cols-2 lg:gap-3' : 'grid gap-5 lg:grid-cols-2 2xl:grid-cols-3'}>
            {goals.map((g) => {
              const props = {
                goal: g,
                logs: logsOf.get(g.id) ?? [],
                onPlus: () => store.addLog(g.id, 1),
                onLog: () => setLoggingId(g.id),
                onEdit: () => setEditing({ draft: g, id: g.id }),
              }
              if (layout === 'mountains') return <GoalCard key={g.id} {...props} />
              const open = openId === g.id
              return (
                <div key={g.id} className="min-w-0">
                  <GoalRow {...props} open={open} onToggle={() => setOpenId(open ? null : g.id)} />
                  {open && (
                    <div className="mt-2">
                      <GoalCard {...props} />
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </>
      )}

      {goals.length > 0 && goals.length < 4 && (
        <div className="mt-8">
          <Suggestions year={year} taken={goals.map((g) => g.emoji)} onPick={(draft) => setEditing({ draft })} />
        </div>
      )}

      {editing && (
        <GoalEditor
          draft={editing.draft}
          onClose={() => setEditing(null)}
          onSave={async (input) => {
            if (await store.saveGoal(input, editing.id)) setEditing(null)
          }}
          onDelete={
            editing.id
              ? async () => {
                  if (!confirm(`„${editing.draft.title}“ mit allen Einträgen löschen?`)) return
                  await store.deleteGoal(editing.id!)
                  setEditing(null)
                }
              : undefined
          }
        />
      )}
      {logging && (
        <LogModal
          goal={logging}
          logs={logsOf.get(logging.id) ?? []}
          onAdd={(amount, day) => store.addLog(logging.id, amount, day)}
          onDelete={store.deleteLog}
          onClose={() => setLoggingId(null)}
        />
      )}
    </div>
  )
}

function Stat({ label, value, sub }: { label: ReactNode; value: string; sub?: string }) {
  return (
    <div className="min-w-0 border-l border-line px-3 py-4 first:border-l-0 md:px-7 md:py-6">
      <div className="truncate text-xs text-white/50 md:text-[15px]">{label}</div>
      <div className="mt-1.5 flex flex-wrap items-baseline gap-x-2 md:mt-2">
        <span className="tabular text-xl font-medium md:text-3xl">{value}</span>
        {sub && <span className="tabular text-xs text-white/40 md:text-sm">{sub}</span>}
      </div>
    </div>
  )
}

function YearStat({ year }: { year: number }) {
  const today = parseDay(dayKey())
  const start = new Date(year, 0, 1)
  const diff = (a: Date, b: Date) => Math.round((b.getTime() - a.getTime()) / 86400_000)
  const until = diff(today, start)
  if (until > 0) return <Stat label="Start in" value={String(until)} sub={until === 1 ? 'Tag' : 'Tagen'} />
  const left = diff(today, new Date(year + 1, 0, 1)) - 1
  return <Stat label="Tage übrig" value={String(Math.max(0, left))} sub={`von ${diff(start, new Date(year + 1, 0, 1))}`} />
}

/** Text und Farbe zum Vergleich mit dem Soll von heute */
function paceStatus(goal: YearGoal, value: number, expected: number | null): { text: string; cls: string } {
  if (value >= goal.target) return { text: 'Gipfel erreicht', cls: 'text-good' }
  if (dayKey() < goal.starts_on)
    return { text: `Startet am ${parseDay(goal.starts_on).toLocaleDateString('de-DE', { day: 'numeric', month: 'long' })}`, cls: 'text-white/50' }
  if (dayKey() > goal.ends_on) return { text: 'Zeitraum vorbei', cls: 'text-white/50' }
  if (expected === null)
    return { text: `Bis ${parseDay(goal.ends_on).toLocaleDateString('de-DE', { day: 'numeric', month: 'long' })}`, cls: 'text-white/50' }
  const gap = value - Math.floor(expected * goal.target)
  if (gap > 0) return { text: `${fmtNum(gap)} vor Plan`, cls: 'text-good' }
  if (gap < 0) return { text: `${fmtNum(-gap)} hinter Plan`, cls: 'text-accent' }
  return { text: 'Genau im Plan', cls: 'text-good' }
}

interface GoalProps {
  goal: YearGoal
  logs: YearGoalLog[]
  onPlus: () => void
  onLog: () => void
  onEdit: () => void
}

/** Kompakte Zeile: Stand, Balken mit Soll-Strich und +1. Antippen klappt den Berg auf */
function GoalRow({ goal, logs, onPlus, open, onToggle }: GoalProps & { open: boolean; onToggle: () => void }) {
  const value = sumLogs(logs)
  const expected = expectedFraction(goal)
  const status = paceStatus(goal, value, expected)
  const today = sumLogs(logs.filter((l) => l.logged_on === dayKey()))

  return (
    <div className={`flex items-center gap-3 rounded-2xl border bg-panel p-2.5 pl-3 ${open ? 'border-white/25' : 'border-line'}`}>
      <button onClick={onToggle} aria-expanded={open} className="flex min-w-0 flex-1 items-center gap-3 text-left">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full border-2 text-lg" style={{ borderColor: goal.color }}>
          {goal.emoji}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-3">
            <span className="line-clamp-2 text-[15px] leading-snug">{goal.title}</span>
            <span className="tabular shrink-0 text-[15px]">
              {fmtNum(value)}
              <span className="text-white/40"> / {fmtNum(goal.target)}</span>
            </span>
          </span>
          <span className="relative mt-1.5 block h-1.5 rounded-full bg-white/[0.08]">
            <span className="block h-full rounded-full transition-[width] duration-500" style={{ width: `${Math.min(100, (value / goal.target) * 100)}%`, background: goal.color }} />
            {expected !== null && expected > 0 && value < goal.target && (
              <span className="absolute -top-0.5 h-2.5 w-0.5 -translate-x-1/2 rounded-full bg-white" style={{ left: `${expected * 100}%` }} />
            )}
          </span>
          <span className="mt-1 flex justify-between gap-3 text-xs">
            <span className={`truncate ${status.cls}`}>{status.text}</span>
            {today > 0 && <span className="shrink-0 text-good">heute +{fmtNum(today)}</span>}
          </span>
        </span>
      </button>
      <button
        onClick={onPlus}
        aria-label={`${goal.title}: 1 eintragen`}
        className="h-12 w-12 shrink-0 rounded-xl font-semibold text-black transition hover:brightness-110 active:scale-95"
        style={{ background: goal.color }}
      >
        +1
      </button>
    </div>
  )
}

function GoalCard({ goal, logs, onPlus, onLog, onEdit }: GoalProps) {
  const value = sumLogs(logs)
  const fraction = value / goal.target
  const expected = expectedFraction(goal)
  const status = paceStatus(goal, value, expected)
  const station = stationIndex(fraction)
  const next = CAMPS[station]
  // Feier nur, wenn eine Station in dieser Ansicht neu erreicht wurde, nicht beim Öffnen
  const [seen, setSeen] = useState(station)
  const [party, setParty] = useState<string | null>(null)
  if (station !== seen) {
    setSeen(station)
    setParty(station > seen ? CAMPS[station - 1].name : null)
  }

  return (
    <div className="relative flex flex-col overflow-hidden rounded-2xl border border-line bg-panel p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-lg leading-snug">{goal.title}</h3>
          <p className={`mt-0.5 text-sm ${status.cls}`}>{status.text}</p>
        </div>
        <button onClick={onEdit} aria-label={`${goal.title} bearbeiten`} className="-mr-2 -mt-2 rounded-lg p-3 text-muted hover:bg-panel-2 hover:text-white">
          <Icon.pencil className="h-4 w-4" />
        </button>
      </div>

      <div className="mt-3 flex items-baseline gap-2">
        <span className="tabular text-5xl font-medium tracking-tight" style={{ color: goal.color }}>
          {fmtNum(value)}
        </span>
        <span className="tabular text-white/45">
          / {fmtNum(goal.target)} {goal.unit}
        </span>
      </div>

      <div className="relative -mx-1 mt-1">
        <Mountain id={goal.id} color={goal.color} emoji={goal.emoji} fraction={fraction} expected={expected} />
        {party && (
          <div key={party} onAnimationEnd={() => setParty(null)} className="mq-party pointer-events-none absolute inset-x-0 top-1/3 text-center" role="status">
            <span className="rounded-full px-4 py-2 font-semibold text-black" style={{ background: goal.color }}>
              {party} erreicht!
            </span>
          </div>
        )}
      </div>

      <p className="mt-2 min-h-5 text-sm text-white/55">
        {next ? `Noch ${fmtNum(Math.round((Math.ceil(next.at * goal.target) - value) * 100) / 100)} bis ${next.name}` : 'Oben angekommen. Alles Weitere ist Bonus.'}
        {goal.reward && ` · Belohnung: ${goal.reward}`}
      </p>

      <WeekStrip goal={goal} logs={logs} />

      <div className="mt-5 flex gap-2">
        <button
          onClick={onPlus}
          className="flex-1 rounded-xl py-3 text-base font-semibold text-black transition hover:brightness-110 active:scale-[0.98]"
          style={{ background: goal.color }}
        >
          +1
        </button>
        <Button className="border border-line px-4" onClick={onLog}>
          Andere Zahl
        </Button>
      </div>
    </div>
  )
}

/** Ein Kästchen pro Woche, je mehr eingetragen, desto kräftiger */
function WeekStrip({ goal, logs }: { goal: YearGoal; logs: YearGoalLog[] }) {
  const weeks = useMemo(() => {
    const sums = new Map<string, number>()
    for (const l of logs) {
      const k = dayKey(startOfWeek(parseDay(l.logged_on)))
      sums.set(k, (sums.get(k) ?? 0) + l.amount)
    }
    const max = Math.max(...sums.values(), 1)
    const out: { key: string; level: number; sum: number }[] = []
    const end = parseDay(goal.ends_on)
    for (let d = startOfWeek(parseDay(goal.starts_on)); d <= end; d = addDays(d, 7)) {
      const key = dayKey(d)
      const sum = sums.get(key) ?? 0
      out.push({ key, sum, level: sum / max })
    }
    return out
  }, [goal.starts_on, goal.ends_on, logs])
  const thisWeek = dayKey(startOfWeek())

  return (
    <div className="mt-3">
      <div className="flex gap-[2px]">
        {weeks.map((w) => (
          <span
            key={w.key}
            title={`Woche ab ${parseDay(w.key).toLocaleDateString('de-DE')}: ${fmtNum(w.sum)}`}
            className={`h-3 min-w-0 flex-1 rounded-[2px] ${w.key === thisWeek ? 'outline outline-1 outline-white/60' : ''}`}
            style={{ background: w.sum ? goal.color : 'rgb(255 255 255 / 0.07)', opacity: w.sum ? 0.45 + 0.55 * w.level : 1 }}
          />
        ))}
      </div>
      <div className="mt-1 text-xs text-white/40">Deine Wochen</div>
    </div>
  )
}

function Suggestions({ year, taken = [], onPick, onBlank }: { year: number; taken?: string[]; onPick: (d: Draft) => void; onBlank?: () => void }) {
  const list = suggestions(year).filter((s) => !taken.includes(s.emoji))
  if (!list.length) return null
  return (
    <div>
      <p className="mb-4 text-white/60">{onBlank ? 'Such dir deinen ersten Berg aus. Zahlen kannst du gleich noch ändern.' : 'Weitere Vorschläge'}</p>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {list.map((s) => (
          <button key={s.emoji} onClick={() => onPick(s)} className="flex items-center gap-4 rounded-2xl border border-line bg-panel p-4 text-left transition hover:border-white/25">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full border-2 text-xl" style={{ borderColor: s.color }}>
              {s.emoji}
            </span>
            <span className="min-w-0">
              <span className="block">{s.title || 'Dein großes Ziel'}</span>
              <span className="block text-sm text-white/45">{s.target ? `${s.target} ${s.unit}` : 'Zahl festlegen'}</span>
            </span>
          </button>
        ))}
      </div>
      {onBlank && (
        <Button className="mt-4 border border-line" onClick={onBlank}>
          <Icon.plus className="h-4 w-4" /> Eigenes Ziel
        </Button>
      )}
    </div>
  )
}

const PACES: { id: Pace; label: string; hint: string }[] = [
  { id: 'even', label: 'Gleichmäßig', hint: 'Jede Woche gleich viel.' },
  { id: 'ramp', label: 'Sanfter Start', hint: 'Am Anfang wenig, später mehr.' },
  { id: 'none', label: 'Ohne Tempo', hint: 'Nur das Ergebnis zählt.' },
]

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block min-w-0 text-sm text-muted">
      <span className="mb-1.5 block">{label}</span>
      {children}
    </label>
  )
}

function GoalEditor({ draft, onSave, onDelete, onClose }: { draft: Draft; onSave: (g: YearGoalInput) => Promise<void>; onDelete?: () => void; onClose: () => void }) {
  const [title, setTitle] = useState(draft.title)
  const [emoji, setEmoji] = useState(draft.emoji)
  const [target, setTarget] = useState(draft.target ? String(draft.target) : '')
  const [unit, setUnit] = useState(draft.unit)
  const [color, setColor] = useState(draft.color)
  const [pace, setPace] = useState<Pace>(draft.pace)
  const [start, setStart] = useState(draft.starts_on)
  const [end, setEnd] = useState(draft.ends_on)
  const [reward, setReward] = useState(draft.reward ?? '')
  const [saving, setSaving] = useState(false)
  const datesOk = Boolean(start && end && end > start)
  const valid = title.trim() && Number(target) > 0 && datesOk

  return (
    <Modal title={onDelete ? 'Ziel bearbeiten' : 'Neues Jahresziel'} icon={<Icon.target className="h-5 w-5" />} onClose={onClose}>
      <form
        className="flex flex-col gap-4"
        onSubmit={async (e) => {
          e.preventDefault()
          if (!valid || saving) return
          setSaving(true)
          await onSave({
            year: draft.year,
            title: title.trim(),
            emoji: emoji.trim() || '🎯',
            unit: unit.trim() || 'Mal',
            color,
            target: Number(target),
            pace,
            starts_on: start,
            ends_on: end,
            reward: reward.trim() || null,
          })
          setSaving(false)
        }}
      >
        {draft.hint && <p className="text-[15px] text-white/75">{draft.hint}</p>}
        <div className="grid grid-cols-[4rem_1fr] gap-3">
          <Field label="Emoji">
            <input value={emoji} onChange={(e) => setEmoji(e.target.value)} maxLength={12} className={`${inputCls} text-center`} />
          </Field>
          <Field label="Ich werde …">
            <input autoFocus={!draft.title} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Romane lesen" className={inputCls} />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Zielzahl">
            <input type="number" inputMode="decimal" min={0} step="any" autoFocus={Boolean(draft.title) && !draft.target} value={target} onChange={(e) => setTarget(e.target.value)} placeholder="12" className={inputCls} />
          </Field>
          <Field label="Einheit">
            <input value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="Bücher" className={inputCls} />
          </Field>
        </div>
        <div>
          <div className="mb-1.5 text-sm text-muted">Tempo</div>
          <div className="grid grid-cols-3 rounded-xl border border-line bg-panel-2 p-1 text-sm">
            {PACES.map((p) => (
              <button key={p.id} type="button" aria-pressed={pace === p.id} onClick={() => setPace(p.id)} className={`rounded-lg px-1 py-2 transition ${pace === p.id ? 'bg-line text-white' : 'text-white/50 hover:text-white'}`}>
                {p.label}
              </button>
            ))}
          </div>
          <p className="mt-1.5 text-sm text-white/45">{PACES.find((p) => p.id === pace)!.hint}</p>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Von">
            <input type="date" value={start} onChange={(e) => setStart(e.target.value)} className={inputCls} />
          </Field>
          <Field label="Bis">
            <input type="date" value={end} onChange={(e) => setEnd(e.target.value)} className={inputCls} />
          </Field>
        </div>
        {!datesOk && <p className="text-sm text-bad">Das Ende muss nach dem Start liegen.</p>}
        <Field label="Belohnung am Gipfel (optional)">
          <input value={reward} onChange={(e) => setReward(e.target.value)} placeholder="Wochenende in Prag" className={inputCls} />
        </Field>
        <div className="flex flex-wrap gap-2.5">
          {QUEST_COLORS.map((c) => (
            <button
              type="button"
              key={c}
              aria-label={`Farbe ${c}`}
              onClick={() => setColor(c)}
              className={`h-7 w-7 rounded-full transition ${color === c ? 'ring-2 ring-white ring-offset-2 ring-offset-panel' : 'opacity-70 hover:opacity-100'}`}
              style={{ background: c }}
            />
          ))}
        </div>
        <div className="flex items-center justify-end gap-2">
          {onDelete && (
            <Button type="button" variant="danger" className="mr-auto" onClick={onDelete}>
              <Icon.trash className="h-4 w-4" /> Löschen
            </Button>
          )}
          <Button type="button" className="border border-line" onClick={onClose}>
            Abbrechen
          </Button>
          <Button variant="primary" disabled={!valid || saving}>
            {onDelete ? 'Speichern' : 'Anlegen'}
          </Button>
        </div>
      </form>
    </Modal>
  )
}

function LogModal({
  goal,
  logs,
  onAdd,
  onDelete,
  onClose,
}: {
  goal: YearGoal
  logs: YearGoalLog[]
  onAdd: (amount: number, day: string) => void
  onDelete: (id: string) => void
  onClose: () => void
}) {
  const [amount, setAmount] = useState('')
  const [day, setDay] = useState(dayKey())
  const valid = Number(amount) > 0 && Boolean(day)
  const sorted = [...logs].sort((a, b) => b.logged_on.localeCompare(a.logged_on) || b.created_at.localeCompare(a.created_at))

  return (
    <Modal title={goal.title} subtitle={`${fmtNum(sumLogs(logs))} / ${fmtNum(goal.target)} ${goal.unit}`} icon={<span className="text-xl">{goal.emoji}</span>} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (!valid) return
          onAdd(Number(amount), day)
          onClose()
        }}
      >
        <div className="grid grid-cols-2 gap-3">
          <Field label={`Anzahl (${goal.unit})`}>
            <input autoFocus type="number" inputMode="decimal" min={0} step="any" value={amount} onChange={(e) => setAmount(e.target.value)} className={inputCls} />
          </Field>
          <Field label="Tag">
            <input type="date" value={day} onChange={(e) => setDay(e.target.value)} className={`${inputBase} w-full`} />
          </Field>
        </div>
        <Button variant="primary" className="mt-4 w-full py-3" disabled={!valid}>
          Eintragen
        </Button>
      </form>
      {sorted.length > 0 && (
        <div className="mt-5 border-t border-line pt-4">
          <div className="mb-1 text-sm text-muted">Einträge</div>
          <ul className="max-h-56 overflow-y-auto">
            {sorted.map((l) => (
              <li key={l.id} className="flex items-center justify-between gap-3">
                <span className="text-sm text-white/70">{parseDay(l.logged_on).toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'short' })}</span>
                <span className="tabular ml-auto">+{fmtNum(l.amount)}</span>
                <button aria-label="Eintrag löschen" onClick={() => onDelete(l.id)} className="rounded-lg p-3 text-muted hover:bg-bad/10 hover:text-bad">
                  <Icon.trash className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Modal>
  )
}

/** Einmalige Einrichtung, solange die Tabellen in Supabase fehlen */
function SetupCard({ onRetry }: { onRetry: () => Promise<void> }) {
  const [copied, setCopied] = useState(false)
  const [checking, setChecking] = useState(false)
  const ref = /^https:\/\/([a-z0-9]+)\.supabase\.co/.exec((import.meta.env.VITE_SUPABASE_URL as string | undefined) ?? '')?.[1]

  return (
    <div className="mx-auto max-w-xl">
      <h1 className="text-2xl font-medium tracking-tight md:text-4xl">Jahresziele</h1>
      <Card className="mt-6 p-6">
        <h2 className="text-lg">Einmal einrichten</h2>
        <p className="mt-1 text-white/55">Die Datenbank braucht zwei neue Tabellen, damit deine Ziele auf allen Geräten gleich sind.</p>
        <ol className="mt-5 flex flex-col gap-4">
          <li className="flex items-center justify-between gap-3">
            <span>1. SQL kopieren</span>
            <Button
              className="border border-line"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(migrationSql)
                  setCopied(true)
                } catch {
                  window.prompt('Bitte von Hand kopieren:', migrationSql)
                }
              }}
            >
              {copied ? 'Kopiert ✓' : 'Kopieren'}
            </Button>
          </li>
          <li className="flex items-center justify-between gap-3">
            <span>2. In Supabase einfügen und auf „Run“ klicken</span>
            <a
              href={`https://supabase.com/dashboard/project/${ref ?? '_'}/sql/new`}
              target="_blank"
              rel="noreferrer"
              className="shrink-0 rounded-xl border border-line bg-panel-2 px-3.5 py-2 text-sm hover:bg-line"
            >
              Öffnen
            </a>
          </li>
          <li className="flex items-center justify-between gap-3">
            <span>3. Zurück hierher</span>
            <Button
              variant="primary"
              disabled={checking}
              onClick={async () => {
                setChecking(true)
                await onRetry()
                setChecking(false)
              }}
            >
              Fertig
            </Button>
          </li>
        </ol>
      </Card>
    </div>
  )
}
