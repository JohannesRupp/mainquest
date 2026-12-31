import { useCallback, useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { isConfigured, supabase } from './lib/supabase'
import { StoreProvider } from './lib/store'
import { useStore } from './lib/useStore'
import { useLocalState } from './lib/useLocalState'
import { Login } from './views/Login'
import { HomeView } from './views/HomeView'
import { PlanView } from './views/PlanView'
import { CalendarView } from './views/CalendarView'
import { QuestsView } from './views/QuestsView'
import { YearGoalsView } from './views/YearGoalsView'
import { DashboardView } from './views/DashboardView'
import { SettingsView } from './views/SettingsView'
import { TimeEntriesView } from './views/TimeEntriesView'
import { FocusView, POMO_STATE_KEY } from './views/FocusView'
import { TimerBar } from './components/TimerBar'
import { SearchPalette, isMac } from './components/SearchPalette'
import type { PlanJump } from './views/PlanView'
import { Icon, PopoverPanel, usePopover } from './components/ui'

export type Tab = 'home' | 'plan' | 'calendar' | 'focus' | 'quests' | 'goals' | 'review' | 'settings' | 'entries'

export default function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined)

  useEffect(() => {
    if (!isConfigured) return
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])

  if (!isConfigured) return <NotConfigured />
  if (session === undefined) return <Splash />
  if (!session) return <Login />
  return (
    <StoreProvider key={session.user.id}>
      <Shell email={session.user.email ?? ''} />
    </StoreProvider>
  )
}

const NAV: { id: Tab; label: string; short?: string; icon: keyof typeof Icon }[] = [
  { id: 'home', label: 'Home', icon: 'home' },
  { id: 'plan', label: 'Plan', icon: 'plan' },
  { id: 'calendar', label: 'Kalender', icon: 'calendar' },
  { id: 'focus', label: 'Fokus', icon: 'focus' },
  { id: 'quests', label: 'Quests', icon: 'sword' },
  { id: 'goals', label: 'Jahresziele', short: 'Ziele', icon: 'mountain' },
  { id: 'review', label: 'Review', icon: 'review' },
]

const WIDE: Tab[] = ['home', 'plan', 'calendar', 'quests', 'goals', 'review']

function Shell({ email }: { email: string }) {
  const [tab, setTabState] = useState<Tab>('home')
  const [lastTab, setLastTab] = useState<Tab>('home')
  const [planFilter, setPlanFilter] = useLocalState<string[]>('mainquest.planFilter', [])
  const { loading, error, notice, clearMessages, quests, running, startTimer, stopTimer } = useStore()
  const [searchOpen, setSearchOpen] = useState(false)
  const [jump, setJump] = useState<PlanJump | null>(null)

  // Pomodoro läuft im Hintergrund weiter: auch außerhalb des Fokusmodus (und nach dem Wiederöffnen der App)
  // die Zeiterfassung genau zum Ende der Fokusphase stoppen
  useEffect(() => {
    if (!running) return
    const check = () => {
      try {
        const p = JSON.parse(localStorage.getItem(POMO_STATE_KEY) ?? 'null') as { phase: string; endsAt: number | null } | null
        if (p?.phase === 'focus' && p.endsAt && p.endsAt <= Date.now() && new Date(running.started_at).getTime() < p.endsAt)
          stopTimer(new Date(p.endsAt))
      } catch {
        /* nichts */
      }
    }
    check()
    const id = setInterval(check, 5000)
    document.addEventListener('visibilitychange', check)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', check)
    }
  }, [running, stopTimer])

  // Strg+K / Cmd+K öffnet die Suche
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setSearchOpen((o) => !o)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const setTab = (t: Tab) => {
    if (t !== 'focus') setLastTab(t)
    setTabState(t)
    window.scrollTo(0, 0)
  }
  const closeFocus = useCallback(() => setTabState(lastTab), [lastTab])

  useEffect(() => {
    if (!notice) return
    const t = setTimeout(clearMessages, 3500)
    return () => clearTimeout(t)
  }, [notice, clearMessages])

  const search = searchOpen && (
    <SearchPalette
      onClose={() => setSearchOpen(false)}
      onPage={setTab}
      onQuest={(id) => {
        setPlanFilter([id])
        setTab('plan')
      }}
      onTask={(t) => {
        const q = quests.find((x) => x.id === t.quest_id)
        // Filter lösen, falls der Task sonst ausgeblendet wäre
        if (planFilter.length && !(q && planFilter.includes(q.id))) setPlanFilter([])
        setJump({ taskId: t.id, nonce: Date.now() })
        setTab('plan')
      }}
      onFocusTask={(t) => {
        if (running?.task_id !== t.id) startTimer(t.id)
        setTab('focus')
      }}
    />
  )

  if (tab === 'focus' && !loading)
    return (
      <>
        <FocusView onBack={closeFocus} onPlan={() => setTab('plan')} />
        {search}
      </>
    )

  const wide = WIDE.includes(tab)

  return (
    <div className="min-h-dvh">
      {/* Navigation oben (Desktop) */}
      <header className="sticky top-0 z-20 hidden border-b border-line bg-bg/85 backdrop-blur md:block">
        <div className="flex items-center gap-8 px-8 py-3">
          <img src="/favicon.svg" alt="MainQuest" className="h-7 w-7" />
          <nav className="flex gap-1">
            {NAV.map((n) => (
              <button
                key={n.id}
                onClick={() => setTab(n.id)}
                className={`rounded-lg px-3.5 py-1.5 text-sm font-medium transition ${tab === n.id ? 'bg-panel-2 text-white' : 'text-white/45 hover:text-white'}`}
              >
                {n.label}
              </button>
            ))}
          </nav>
          <div className="flex-1" />
          <button
            onClick={() => setSearchOpen(true)}
            className="flex w-64 items-center gap-2.5 rounded-xl border border-line bg-panel px-3 py-2 text-sm text-muted transition hover:border-white/20 hover:text-white"
          >
            <Icon.search className="h-4 w-4" />
            <span className="flex-1 text-left">Suchen oder springen…</span>
            <kbd className="rounded-md border border-line px-1.5 py-0.5 font-mono text-[11px]">{isMac ? '⌘K' : 'Strg K'}</kbd>
          </button>
          <AccountMenu email={email} onNavigate={setTab} />
        </div>
      </header>

      <main
        className={`mx-auto px-4 pb-28 pt-[max(1rem,env(safe-area-inset-top))] md:px-8 md:pb-12 ${wide ? 'max-w-[1500px] md:pt-10' : 'max-w-3xl md:pt-10'}`}
      >
        <div className="mb-5 flex items-center justify-between md:hidden">
          <div className="flex items-center gap-2.5">
            <img src="/favicon.svg" alt="" className="h-8 w-8" />
            <span className="text-lg font-bold tracking-tight">MainQuest</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setSearchOpen(true)}
              title="Suchen"
              className="grid h-9 w-9 place-items-center rounded-full border border-line bg-panel text-muted transition hover:text-white"
            >
              <Icon.search className="h-4 w-4" />
            </button>
            <AccountMenu email={email} onNavigate={setTab} />
          </div>
        </div>
        {tab !== 'home' && <TimerBar onOpenFocus={() => setTab('focus')} />}
        {error && (
          <div className="mb-4 flex items-start justify-between gap-3 rounded-xl border border-bad/40 bg-bad/10 p-3 text-sm text-bad">
            <span>{error}</span>
            <button onClick={clearMessages} className="text-bad/70">✕</button>
          </div>
        )}
        {notice && <div className="mb-4 rounded-xl border border-good/30 bg-good/10 p-3 text-sm text-good">{notice}</div>}
        {loading ? (
          <p className="text-muted">Lade…</p>
        ) : tab === 'home' ? (
          <HomeView />
        ) : tab === 'plan' ? (
          <PlanView filter={planFilter} setFilter={setPlanFilter} jump={jump} />
        ) : tab === 'calendar' ? (
          <CalendarView />
        ) : tab === 'quests' ? (
          <QuestsView
            openQuest={(id) => {
              setPlanFilter([id])
              setTab('plan')
            }}
          />
        ) : tab === 'goals' ? (
          <YearGoalsView />
        ) : tab === 'review' ? (
          <DashboardView />
        ) : tab === 'entries' ? (
          <TimeEntriesView onBack={() => setTab('settings')} />
        ) : (
          <SettingsView email={email} onOpenEntries={() => setTab('entries')} />
        )}
      </main>

      {/* Tab-Leiste Mobil */}
      <nav className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-7 border-t border-line bg-bg/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
        {NAV.map((n) => {
          const I = Icon[n.icon]
          return (
            <button
              key={n.id}
              onClick={() => setTab(n.id)}
              className={`flex flex-col items-center gap-1 py-2.5 text-[10.5px] ${tab === n.id ? 'text-accent' : 'text-muted'}`}
            >
              <I className="h-5 w-5" />
              {n.short ?? n.label}
            </button>
          )
        })}
      </nav>
      {search}
    </div>
  )
}

function AccountMenu({ email, onNavigate }: { email: string; onNavigate: (t: Tab) => void }) {
  const pop = usePopover()
  const go = (t: Tab) => {
    pop.setOpen(false)
    onNavigate(t)
  }
  return (
    <div ref={pop.ref} className="relative">
      <button
        onClick={() => pop.setOpen(!pop.open)}
        title={email}
        className="grid h-9 w-9 place-items-center rounded-full border border-line bg-panel text-sm font-semibold uppercase transition hover:border-white/25"
      >
        {email.charAt(0) || '?'}
      </button>
      {pop.open && (
        <PopoverPanel pop={pop} align="right">
          <div className="truncate px-2.5 py-2 text-xs text-muted">{email}</div>
          <MenuItem icon="gear" label="Einstellungen" onClick={() => go('settings')} />
          <MenuItem icon="clock" label="Zeiteinträge" onClick={() => go('entries')} />
          <MenuItem icon="logout" label="Abmelden" onClick={() => supabase.auth.signOut()} />
        </PopoverPanel>
      )}
    </div>
  )
}

function MenuItem({ icon, label, onClick }: { icon: keyof typeof Icon; label: string; onClick: () => void }) {
  const I = Icon[icon]
  return (
    <button onClick={onClick} className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-3 text-left text-[15px] md:py-2 md:text-sm text-white/80 hover:bg-panel-2 hover:text-white">
      <I className="h-4 w-4 text-muted" /> {label}
    </button>
  )
}

function Splash() {
  return <div className="grid min-h-dvh place-items-center text-muted">Lade…</div>
}

function NotConfigured() {
  return (
    <div className="mx-auto max-w-lg p-8">
      <img src="/favicon.svg" alt="" className="h-8 w-8" />
      <h1 className="mt-8 text-xl font-semibold">Noch nicht konfiguriert</h1>
      <p className="mt-2 text-muted">
        Lege eine <code>.env</code> nach Vorlage von <code>.env.example</code> an (lokal) bzw. setze die
        Umgebungsvariablen <code>VITE_SUPABASE_URL</code> und <code>VITE_SUPABASE_PUBLISHABLE_KEY</code> in Vercel. Details
        stehen in der README.
      </p>
    </div>
  )
}
