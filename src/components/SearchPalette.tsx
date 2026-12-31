import { useEffect, useMemo, useRef, useState } from 'react'
import { useStore } from '../lib/useStore'
import { dayKey, parseDay } from '../lib/time'
import type { Tab } from '../App'
import type { Quest, Task } from '../lib/types'
import { Icon } from './ui'

type Item =
  | { kind: 'page'; id: string; label: string; icon: keyof typeof Icon; tab: Tab }
  | { kind: 'quest'; id: string; quest: Quest }
  | { kind: 'task'; id: string; task: Task; quest?: Quest }

const PAGES: { label: string; icon: keyof typeof Icon; tab: Tab; words?: string }[] = [
  { label: 'Home', icon: 'home', tab: 'home', words: 'start heute' },
  { label: 'Plan', icon: 'plan', tab: 'plan', words: 'woche planen' },
  { label: 'Kalender', icon: 'calendar', tab: 'calendar', words: 'calendar' },
  { label: 'Fokus', icon: 'focus', tab: 'focus', words: 'focus pomodoro timer' },
  { label: 'Quests', icon: 'sword', tab: 'quests', words: 'ziele' },
  { label: 'Jahresziele', icon: 'mountain', tab: 'goals', words: 'ziele vorsätze berg gipfel' },
  { label: 'Review', icon: 'review', tab: 'review', words: 'dashboard statistik' },
  { label: 'Einstellungen', icon: 'gear', tab: 'settings', words: 'settings' },
  { label: 'Zeiteinträge', icon: 'clock', tab: 'entries', words: 'zeiten entries' },
]

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
const matches = (text: string, words: string[]) => {
  const t = norm(text)
  return words.every((w) => t.includes(w))
}

function dayLabel(key: string) {
  const today = dayKey()
  const diff = Math.round((parseDay(key).getTime() - parseDay(today).getTime()) / 86_400_000)
  if (diff === 0) return 'Heute'
  if (diff === 1) return 'Morgen'
  if (diff === -1) return 'Gestern'
  return parseDay(key).toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'short' })
}

export const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.userAgent)

export function SearchPalette({
  onClose,
  onPage,
  onQuest,
  onTask,
  onFocusTask,
}: {
  onClose: () => void
  onPage: (t: Tab) => void
  onQuest: (id: string) => void
  onTask: (t: Task) => void
  onFocusTask: (t: Task) => void
}) {
  const { tasks, quests } = useStore()
  const [q, setQ] = useState('')
  const [sel, setSel] = useState(0)
  const listRef = useRef<HTMLDivElement>(null)

  const items = useMemo<Item[]>(() => {
    const words = norm(q).split(/\s+/).filter(Boolean)
    const today = dayKey()
    const questById = new Map(quests.map((x) => [x.id, x]))
    const pages: Item[] = PAGES.filter((p) => matches(`${p.label} ${p.words ?? ''}`, words)).map((p) => ({
      kind: 'page',
      id: `page-${p.tab}`,
      label: p.label,
      icon: p.icon,
      tab: p.tab,
    }))
    const qs: Item[] = quests
      .filter((x) => x.status !== 'archived' && words.length > 0 && matches(x.title, words))
      .slice(0, 5)
      .map((x) => ({ kind: 'quest', id: `quest-${x.id}`, quest: x }))
    const pool = words.length
      ? tasks.filter((t) => matches(`${t.title} ${t.notes ?? ''} ${questById.get(t.quest_id ?? '')?.title ?? ''}`, words))
      : tasks.filter((t) => t.scheduled_on === today && !t.done)
    // Offene zuerst, dann nach Nähe zu heute (Zukunft vor Vergangenheit)
    const score = (t: Task) => {
      const d = (parseDay(t.scheduled_on).getTime() - parseDay(today).getTime()) / 86_400_000
      return (t.done ? 10_000 : 0) + (d >= 0 ? d : 30 - d)
    }
    const ts: Item[] = [...pool]
      .sort((a, b) => score(a) - score(b))
      .slice(0, 30)
      .map((t) => ({ kind: 'task', id: `task-${t.id}`, task: t, quest: questById.get(t.quest_id ?? '') }))
    return words.length ? [...ts, ...qs, ...pages] : [...ts, ...pages]
  }, [q, tasks, quests])

  const cur = Math.min(sel, Math.max(0, items.length - 1))

  useEffect(() => {
    listRef.current?.querySelector(`[data-idx="${cur}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [cur])

  const run = (it: Item, alt = false) => {
    onClose()
    if (it.kind === 'page') onPage(it.tab)
    else if (it.kind === 'quest') onQuest(it.quest.id)
    else if (alt && !it.task.done) onFocusTask(it.task)
    else onTask(it.task)
  }

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setSel(Math.min(cur + 1, items.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setSel(Math.max(cur - 1, 0))
    } else if (e.key === 'Enter' && items[cur]) {
      e.preventDefault()
      run(items[cur], e.shiftKey)
    } else if (e.key === 'Escape') onClose()
  }

  // Überschriften zwischen den Gruppen
  const heading = (it: Item, i: number) => {
    if (i > 0 && items[i - 1].kind === it.kind) return null
    const label = it.kind === 'task' ? (q ? 'Tasks' : 'Heute offen') : it.kind === 'quest' ? 'Quests' : 'Springen zu'
    return <div className="px-3 pb-1 pt-3 text-[11px] font-semibold uppercase tracking-wider text-muted">{label}</div>
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 p-3 pt-[max(0.75rem,env(safe-area-inset-top))] backdrop-blur-sm md:pt-[12vh]"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="flex max-h-[80dvh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-line bg-panel shadow-2xl">
        <div className="flex items-center gap-3 border-b border-line px-4">
          <Icon.search className="h-5 w-5 shrink-0 text-muted" />
          <input
            autoFocus
            value={q}
            onChange={(e) => {
              setQ(e.target.value)
              setSel(0)
            }}
            onKeyDown={onKey}
            placeholder="Tasks, Quests oder Seiten suchen…"
            className="min-w-0 flex-1 bg-transparent py-4 text-white outline-none placeholder:text-muted"
          />
          <button onClick={onClose} className="rounded-md border border-line px-1.5 py-0.5 text-[11px] text-muted hover:text-white">
            Esc
          </button>
        </div>

        <div ref={listRef} className="overflow-y-auto p-1.5">
          {items.length === 0 && <p className="px-3 py-8 text-center text-sm text-muted">Nichts gefunden für „{q}“</p>}
          {items.map((it, i) => (
            <div key={it.id}>
              {heading(it, i)}
              <button
                data-idx={i}
                onMouseMove={() => sel !== i && setSel(i)}
                onClick={() => run(it)}
                className={`group flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm ${i === cur ? 'bg-panel-2 text-white' : 'text-white/80'}`}
              >
                {it.kind === 'page' && (
                  <>
                    {(() => {
                      const I = Icon[it.icon]
                      return <I className="h-4 w-4 shrink-0 text-muted" />
                    })()}
                    <span className="flex-1">{it.label}</span>
                  </>
                )}
                {it.kind === 'quest' && (
                  <>
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: it.quest.color }} />
                    <span className="flex-1 truncate">{it.quest.title}</span>
                    <span className="text-xs text-muted">Quest</span>
                  </>
                )}
                {it.kind === 'task' && (
                  <>
                    <span
                      className={`grid h-4 w-4 shrink-0 place-items-center rounded-full border ${it.task.done ? 'border-good/60 text-good' : 'border-muted/60'}`}
                    >
                      {it.task.done && <Icon.check className="h-2.5 w-2.5" />}
                    </span>
                    <span className={`min-w-0 flex-1 truncate ${it.task.done ? 'text-muted line-through' : ''}`}>{it.task.title}</span>
                    {it.quest && (
                      <span className="hidden max-w-[9rem] items-center gap-1.5 truncate text-xs text-muted sm:inline-flex">
                        <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: it.quest.color }} />
                        <span className="truncate">{it.quest.title}</span>
                      </span>
                    )}
                    <span className="shrink-0 text-xs text-muted">{dayLabel(it.task.scheduled_on)}</span>
                    {!it.task.done && (
                      <span
                        role="button"
                        title="Fokus starten"
                        onClick={(e) => {
                          e.stopPropagation()
                          run(it, true)
                        }}
                        className={`shrink-0 rounded-md p-1 text-muted hover:bg-line hover:text-accent ${i === cur ? 'opacity-100' : 'opacity-100 md:opacity-0 md:group-hover:opacity-100'}`}
                      >
                        <Icon.playFill className="h-3.5 w-3.5" />
                      </span>
                    )}
                  </>
                )}
              </button>
            </div>
          ))}
        </div>

        <div className="hidden gap-4 border-t border-line px-4 py-2 text-[11px] text-muted md:flex">
          <span>↑↓ auswählen</span>
          <span>↵ öffnen</span>
          <span>⇧↵ Fokus starten</span>
        </div>
      </div>
    </div>
  )
}
