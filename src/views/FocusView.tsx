import { useEffect, useRef, useState } from 'react'
import { useStore } from '../lib/useStore'
import { useNow } from '../lib/useNow'
import { dayKey, entryMs, formatDuration } from '../lib/time'
import type { Task } from '../lib/types'
import { Icon, Modal, Button, inputCls } from '../components/ui'
import { useLocalState } from '../lib/useLocalState'

/** Vollbild-Fokusmodus: laufender Task, sonst der oberste offene Task von heute */
export function FocusView({ onBack, onPlan }: { onBack: () => void; onPlan: () => void }) {
  const { tasks, tasksOn, running } = useStore()
  const runningTask = tasks.find((t) => t.id === running?.task_id && !t.done)
  const open = tasksOn(dayKey()).filter((t) => !t.done)
  const task = runningTask ?? open.find((t) => t.quest_id) ?? open[0] ?? null

  // Esc führt zurück
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onBack()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onBack])

  return (
    <div className="fixed inset-0 z-30 flex flex-col bg-bg pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)]">
      {task ? <FocusSession key={task.id} task={task} onBack={onBack} /> : <AllDone onBack={onBack} onPlan={onPlan} />}
    </div>
  )
}

function FocusHeader({
  onBack,
  label,
  color,
  center,
}: {
  onBack: () => void
  label: string
  color?: string
  center?: React.ReactNode
}) {
  return (
    <header className="relative flex flex-wrap items-center justify-between gap-4 px-5 py-4 md:px-8 md:py-6">
      <button onClick={onBack} title="Zurück (Esc)" className="rounded-lg p-2 text-muted transition hover:bg-panel-2 hover:text-white">
        <Icon.back className="h-5 w-5" />
      </button>
      {center && <div className="order-last w-full md:absolute md:left-1/2 md:top-1/2 md:order-none md:w-auto md:-translate-x-1/2 md:-translate-y-1/2">{center}</div>}
      <div className="flex min-w-0 items-center gap-2.5 text-[11px] font-medium uppercase tracking-[0.2em] text-muted md:text-xs">
        <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: color ?? 'var(--color-muted)' }} />
        <span className="truncate">{label}</span>
      </div>
    </header>
  )
}

type FocusMode = 'stopwatch' | 'pomodoro'

function FocusSession({ task, onBack }: { task: Task; onBack: () => void }) {
  const [mode, setMode] = useLocalState<FocusMode>('mq-focus-mode', 'stopwatch')
  const modeSwitch = <ModeSwitch mode={mode} onChange={setMode} />
  return mode === 'pomodoro' ? (
    <PomodoroSession task={task} onBack={onBack} modeSwitch={modeSwitch} />
  ) : (
    <StopwatchSession task={task} onBack={onBack} modeSwitch={modeSwitch} />
  )
}

function ModeSwitch({ mode, onChange }: { mode: FocusMode; onChange: (m: FocusMode) => void }) {
  const opt = (m: FocusMode, label: string, icon: React.ReactNode) => (
    <button
      onClick={() => onChange(m)}
      className={`inline-flex flex-1 items-center justify-center gap-2 rounded-full px-4 py-2 text-sm font-medium transition md:flex-none md:px-5 ${
        mode === m ? 'bg-white text-bg' : 'text-muted hover:text-white'
      }`}
    >
      {icon}
      {label}
    </button>
  )
  return (
    <div className="mx-auto flex max-w-xs items-center gap-1 rounded-full border border-line bg-panel p-1 md:max-w-none">
      {opt('stopwatch', 'Stoppuhr', <Icon.clock className="h-4 w-4" />)}
      {opt('pomodoro', 'Pomodoro', <Icon.target className="h-4 w-4" />)}
    </div>
  )
}

// ---------- Pomodoro ----------

type Phase = 'focus' | 'short' | 'long'
type PomoSettings = { focus: number; short: number; long: number; rounds: number }
type PomoState = { phase: Phase; round: number; endsAt: number | null; left: number | null }

const DEFAULT_SETTINGS: PomoSettings = { focus: 25, short: 5, long: 15, rounds: 4 }
export const POMO_STATE_KEY = 'mq-pomo-state'
const PHASE_LABEL: Record<Phase, string> = { focus: 'Fokus', short: 'Kurze Pause', long: 'Lange Pause' }

function chime() {
  try {
    const ctx = new AudioContext()
    ;[0, 0.25, 0.5].forEach((t, i) => {
      const o = ctx.createOscillator()
      const g = ctx.createGain()
      o.frequency.value = i === 2 ? 1046 : 784
      g.gain.setValueAtTime(0.0001, ctx.currentTime + t)
      g.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + t + 0.02)
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + t + 0.35)
      o.connect(g).connect(ctx.destination)
      o.start(ctx.currentTime + t)
      o.stop(ctx.currentTime + t + 0.4)
    })
    setTimeout(() => ctx.close(), 1500)
  } catch {
    /* kein Audio verfügbar */
  }
}

function notify(text: string) {
  try {
    if ('Notification' in window && Notification.permission === 'granted') new Notification('MainQuest', { body: text })
  } catch {
    /* iOS-Web-App ohne Notification-Konstruktor */
  }
}

function PomodoroSession({ task, onBack, modeSwitch }: { task: Task; onBack: () => void; modeSwitch: React.ReactNode }) {
  const { quests, running, startTimer, stopTimer, completeTask, error, notice } = useStore()
  const quest = quests.find((q) => q.id === task.quest_id)
  const color = quest?.color ?? '#8a8a93'
  const [settings, setSettings] = useLocalState<PomoSettings>('mq-pomo-settings', DEFAULT_SETTINGS)
  const [state, setState] = useLocalState<PomoState>(POMO_STATE_KEY, { phase: 'focus', round: 1, endsAt: null, left: null })
  const [editing, setEditing] = useState(false)
  const isActive = state.endsAt !== null
  const now = useNow(isActive, 250)

  const phaseMs = (p: Phase) => settings[p] * 60_000
  const total = phaseMs(state.phase)
  const remaining = Math.max(0, isActive ? state.endsAt! - now : (state.left ?? total))
  const progress = total > 0 ? 1 - remaining / total : 0
  const fresh = !isActive && state.left === null
  const trackingThis = running?.task_id === task.id

  const nextOf = (s: PomoState): PomoState => {
    if (s.phase === 'focus') return { phase: s.round >= settings.rounds ? 'long' : 'short', round: s.round, endsAt: null, left: null }
    return { phase: 'focus', round: s.phase === 'long' ? 1 : s.round + 1, endsAt: null, left: null }
  }

  const advance = (withSignal: boolean) => {
    // Abgelaufene Fokusphase: genau zum Phasenende stoppen (auch wenn die App zwischendurch zu war)
    const expired = state.endsAt !== null && state.endsAt <= Date.now()
    if (state.phase === 'focus' && trackingThis) stopTimer(expired ? new Date(state.endsAt!) : undefined)
    const next = nextOf(state)
    setState(next)
    if (withSignal) {
      chime()
      notify(state.phase === 'focus' ? `Fokus geschafft! Zeit für: ${PHASE_LABEL[next.phase]}` : 'Pause vorbei, weiter geht es.')
    }
  }

  // Phase abgelaufen
  const advanceRef = useRef(advance)
  useEffect(() => {
    advanceRef.current = advance
  })
  useEffect(() => {
    if (!isActive || state.endsAt! > now) return
    // Lange nach dem Ende (App war zu): still weiterschalten, ohne Ton
    advanceRef.current(now - state.endsAt! < 60_000)
  }, [now, isActive, state.endsAt])

  const start = () => {
    if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission().catch(() => {})
    setState({ ...state, endsAt: Date.now() + remaining, left: null })
    if (state.phase === 'focus' && !trackingThis) startTimer(task.id)
  }
  const pause = () => {
    setState({ ...state, endsAt: null, left: remaining })
    if (state.phase === 'focus' && trackingThis) stopTimer()
  }
  const toggle = () => (isActive ? pause() : start())

  // Leertaste startet/pausiert
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (editing || e.code !== 'Space' || (e.target as HTMLElement).closest('input, textarea, button')) return
      e.preventDefault()
      toggle()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const time = formatDuration(remaining + 999, true)
  useEffect(() => {
    const prev = document.title
    document.title = isActive ? `${time} · ${PHASE_LABEL[state.phase]}` : `Pausiert · ${task.title}`
    return () => {
      document.title = prev
    }
  }, [time, isActive, state.phase, task.title])

  const next = nextOf(state)
  const isBreak = state.phase !== 'focus'
  const ringColor = isBreak ? 'var(--color-good)' : 'var(--color-accent)'

  // Ring
  const R = 120
  const C = 2 * Math.PI * R
  const angle = progress * 2 * Math.PI - Math.PI / 2

  return (
    <>
      <FocusHeader onBack={onBack} color={color} label={`Fokus · ${quest?.title ?? task.title}`} center={modeSwitch} />

      <main className="flex flex-1 flex-col items-center justify-center px-5 pb-12 text-center">
        {quest && (
          <span
            className="mb-5 inline-flex max-w-full items-center gap-2.5 rounded-full border px-4 py-1.5 text-sm"
            style={{ borderColor: `${color}55`, color, background: `${color}0d` }}
          >
            <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: color }} />
            <span className="truncate">{quest.title}</span>
          </span>
        )}

        <h1 className="max-w-2xl text-2xl font-medium md:text-3xl">{task.title}</h1>

        <div className="relative mt-6" style={{ width: 'min(68vw, 290px)', aspectRatio: '1' }}>
          <svg viewBox="0 0 280 280" className="absolute inset-0 h-full w-full">
            <circle cx="140" cy="140" r={R} fill="none" stroke="var(--color-line)" strokeWidth="3" />
            {Array.from({ length: 60 }, (_, i) => {
              const a = (i / 60) * 2 * Math.PI
              const big = i % 5 === 0
              const r1 = big ? 100 : 104
              return (
                <line
                  key={i}
                  x1={140 + Math.cos(a) * r1}
                  y1={140 + Math.sin(a) * r1}
                  x2={140 + Math.cos(a) * 108}
                  y2={140 + Math.sin(a) * 108}
                  stroke="var(--color-muted)"
                  strokeOpacity={big ? 0.5 : 0.2}
                  strokeWidth={big ? 1.5 : 1}
                />
              )
            })}
            <circle
              cx="140"
              cy="140"
              r={R}
              fill="none"
              stroke={ringColor}
              strokeWidth="3"
              strokeLinecap="round"
              strokeDasharray={C}
              strokeDashoffset={C * (1 - progress)}
              transform="rotate(-90 140 140)"
              style={{ transition: isActive ? 'stroke-dashoffset 250ms linear' : undefined }}
            />
            <circle cx={140 + Math.cos(angle) * R} cy={140 + Math.sin(angle) * R} r="4.5" fill={ringColor} />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.2em]" style={{ color: ringColor }}>
              <Icon.target className="h-3.5 w-3.5" /> {PHASE_LABEL[state.phase]}
            </div>
            <div className="tabular mt-1 font-semibold leading-none tracking-tight" style={{ fontSize: 'clamp(3rem, 15vw, 4.6rem)' }}>
              {time}
            </div>
            <div className="mt-2 text-sm text-muted">
              Runde {state.round} von {settings.rounds}
            </div>
            <div className="mt-3 inline-flex items-center gap-1.5 text-xs text-muted">
              <span className={`h-1.5 w-1.5 rounded-full ${isActive ? 'animate-pulse' : ''}`} style={{ background: ringColor }} />
              {isActive ? 'Läuft' : fresh ? 'Bereit' : 'Pausiert'}
            </div>
          </div>
        </div>

        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <button
            onClick={toggle}
            className="inline-flex items-center gap-2.5 rounded-lg bg-accent px-7 py-3.5 text-lg font-semibold text-accent-ink transition hover:brightness-110"
          >
            {isActive ? <Icon.pause className="h-5 w-5" /> : <Icon.playFill className="h-5 w-5" />}
            {isActive ? 'Pause' : fresh ? (isBreak ? 'Pause starten' : 'Fokus starten') : 'Fortsetzen'}
          </button>
          <button
            onClick={() => advance(false)}
            className="inline-flex items-center gap-2.5 rounded-lg border border-line px-5 py-3.5 text-lg text-white/90 transition hover:bg-panel-2"
          >
            <Icon.skip className="h-5 w-5" /> {isBreak ? 'Pause überspringen' : 'Zur Pause'}
          </button>
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-sm text-muted">
          <span className="inline-flex items-center gap-2">
            <span className="flex gap-1">
              {Array.from({ length: settings.rounds }, (_, i) => (
                <span
                  key={i}
                  className="h-2 w-2 rounded-full border"
                  style={{
                    borderColor: i < state.round ? 'var(--color-accent)' : 'var(--color-muted)',
                    background: i < state.round - 1 || (i === state.round - 1 && isBreak) ? 'var(--color-accent)' : 'transparent',
                  }}
                />
              ))}
            </span>
            Als Nächstes · {PHASE_LABEL[next.phase]} · {settings[next.phase]} min
          </span>
          <button onClick={() => setEditing(true)} className="inline-flex items-center gap-2 transition hover:text-white">
            <Icon.gear className="h-4 w-4" /> Zeiten anpassen
          </button>
        </div>

        <button
          onClick={() => {
            if (isActive) setState({ ...state, endsAt: null, left: remaining })
            completeTask(task.id)
          }}
          className="mt-6 inline-flex items-center gap-2 text-sm text-muted transition hover:text-white"
        >
          <Icon.check className="h-4 w-4" /> Task abschließen
        </button>

        {(error || notice) && <p className={`mt-6 text-sm ${error ? 'text-bad' : 'text-good'}`}>{error ?? notice}</p>}
      </main>

      {editing && (
        <TimingsDialog
          settings={settings}
          onClose={() => setEditing(false)}
          onSave={(s) => {
            setSettings(s)
            // Runde begrenzen, laufende Phase behält ihr Ende; eine nicht gestartete Phase übernimmt die neue Länge
            setState({ ...state, round: Math.min(state.round, s.rounds), left: isActive ? null : state.left })
            setEditing(false)
          }}
        />
      )}
    </>
  )
}

function TimingsDialog({ settings, onClose, onSave }: { settings: PomoSettings; onClose: () => void; onSave: (s: PomoSettings) => void }) {
  const [v, setV] = useState(settings)
  const field = (key: keyof PomoSettings, label: string, max: number) => (
    <label className="flex items-center justify-between gap-4">
      <span className="text-sm">{label}</span>
      <input
        type="number"
        min={1}
        max={max}
        value={v[key]}
        onChange={(e) => setV({ ...v, [key]: Math.max(1, Math.min(max, Number(e.target.value) || 1)) })}
        className={`${inputCls} !w-24 text-right`}
      />
    </label>
  )
  return (
    <Modal title="Pomodoro-Zeiten" icon={<Icon.gear className="h-5 w-5" />} onClose={onClose}>
      <div className="space-y-3">
        {field('focus', 'Fokus (min)', 180)}
        {field('short', 'Kurze Pause (min)', 60)}
        {field('long', 'Lange Pause (min)', 120)}
        {field('rounds', 'Runden bis zur langen Pause', 12)}
      </div>
      <div className="mt-6 flex justify-between gap-2">
        <Button variant="ghost" onClick={() => setV(DEFAULT_SETTINGS)}>
          Standard
        </Button>
        <div className="flex gap-2">
          <Button variant="ghost" onClick={onClose}>
            Abbrechen
          </Button>
          <Button variant="primary" onClick={() => onSave(v)}>
            Speichern
          </Button>
        </div>
      </div>
    </Modal>
  )
}

// ---------- Stoppuhr ----------

function StopwatchSession({ task, onBack, modeSwitch }: { task: Task; onBack: () => void; modeSwitch: React.ReactNode }) {
  const { quests, entries, running, startTimer, stopTimer, completeTask, error, notice } = useStore()
  const quest = quests.find((q) => q.id === task.quest_id)
  const isRunning = running?.task_id === task.id
  const now = useNow(isRunning)
  const total = entries.filter((e) => e.task_id === task.id).reduce((s, e) => s + entryMs(e, now), 0)
  const time = formatDuration(total, true)
  const color = quest?.color ?? '#8a8a93'

  const toggle = () => (isRunning ? stopTimer() : startTimer(task.id))

  // Leertaste startet/pausiert
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || (e.target as HTMLElement).closest('input, textarea, button')) return
      e.preventDefault()
      toggle()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  // Laufende Zeit im Browser-Tab anzeigen
  useEffect(() => {
    const prev = document.title
    document.title = isRunning ? `${time} · ${task.title}` : `Pausiert · ${task.title}`
    return () => {
      document.title = prev
    }
  }, [time, isRunning, task.title])

  return (
    <>
      <FocusHeader onBack={onBack} color={color} label={`Fokus · ${quest?.title ?? task.title}`} center={modeSwitch} />

      <main className="flex flex-1 flex-col items-center justify-center px-5 pb-16 text-center">
        {quest && (
          <span
            className="mb-6 inline-flex max-w-full items-center gap-2.5 rounded-full border px-4 py-1.5 text-sm"
            style={{ borderColor: `${color}55`, color, background: `${color}0d` }}
          >
            <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: color }} />
            <span className="truncate">{quest.title}</span>
          </span>
        )}

        <h1 className="max-w-2xl text-2xl font-medium md:text-3xl">{task.title}</h1>

        <div
          className={`tabular mt-6 font-semibold leading-none tracking-tight transition-colors ${isRunning ? 'text-white' : 'text-white/85'}`}
          style={{ fontSize: 'clamp(4.5rem, 19vw, 11rem)' }}
        >
          {time}
        </div>

        <div className="mt-6 text-xs font-medium uppercase tracking-[0.25em] text-muted">
          {isRunning ? (
            <span className="inline-flex items-center gap-2">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-accent" /> Läuft
            </span>
          ) : total > 0 ? (
            'Pausiert'
          ) : (
            'Bereit'
          )}
        </div>

        <div className="mt-10 flex flex-wrap items-center justify-center gap-3">
          <button
            onClick={toggle}
            className="inline-flex items-center gap-2.5 rounded-lg bg-accent px-7 py-3.5 text-lg font-semibold text-accent-ink transition hover:brightness-110"
          >
            {isRunning ? <Icon.pause className="h-5 w-5" /> : <Icon.playFill className="h-5 w-5" />}
            {isRunning ? 'Pause' : total > 0 ? 'Fortsetzen' : 'Starten'}
          </button>
          <button
            onClick={() => completeTask(task.id)}
            className="inline-flex items-center gap-2.5 rounded-lg px-5 py-3.5 text-lg text-muted transition hover:bg-panel-2 hover:text-white"
          >
            <Icon.check className="h-5 w-5" /> Abschließen
          </button>
        </div>

        {(error || notice) && <p className={`mt-6 text-sm ${error ? 'text-bad' : 'text-good'}`}>{error ?? notice}</p>}
      </main>
    </>
  )
}

function AllDone({ onBack, onPlan }: { onBack: () => void; onPlan: () => void }) {
  return (
    <>
      <FocusHeader onBack={onBack} label="Fokus" />
      <main className="flex flex-1 flex-col items-center justify-center px-5 pb-16 text-center">
        <div className="grid h-14 w-14 place-items-center rounded-full border border-good/40 text-good">
          <Icon.check className="h-6 w-6" />
        </div>
        <h1 className="mt-6 text-2xl font-medium md:text-3xl">Für heute ist alles erledigt</h1>
        <p className="mt-2 text-sm text-muted">Plane neue Tasks für heute, dann geht es hier weiter.</p>
        <button
          onClick={onPlan}
          className="mt-8 rounded-lg bg-accent px-6 py-3 font-semibold text-accent-ink transition hover:brightness-110"
        >
          Zur Planung
        </button>
      </main>
    </>
  )
}
