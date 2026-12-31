import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase'
import { dayKey } from './time'
import type { YearGoal, YearGoalInput, YearGoalLog } from './yearGoals'

type Status = 'loading' | 'ready' | 'missing'

interface DbError {
  code?: string
  message: string
}

/** Tabelle fehlt noch (Migration 005 nicht ausgeführt) */
const isMissingTable = (e: DbError) => e.code === 'PGRST205' || e.code === '42P01'

const toGoal = (g: YearGoal): YearGoal => ({ ...g, target: Number(g.target) })
const toLog = (l: YearGoalLog): YearGoalLog => ({ ...l, amount: Number(l.amount) })

/** Jahresziele laufen getrennt vom Haupt-Store, damit eine fehlende Migration nie die restliche App blockiert */
export function useYearGoals() {
  const [status, setStatus] = useState<Status>('loading')
  const [error, setError] = useState<string | null>(null)
  const [goals, setGoals] = useState<YearGoal[]>([])
  const [logs, setLogs] = useState<YearGoalLog[]>([])

  const load = useCallback(async () => {
    const [g, l] = await Promise.all([
      supabase.from('year_goals').select('*').order('created_at'),
      supabase.from('year_goal_logs').select('*').order('created_at', { ascending: false }),
    ])
    const err = g.error ?? l.error
    if (err) {
      if (isMissingTable(err)) return setStatus('missing')
      setError(err.message)
      return setStatus('ready')
    }
    setGoals((g.data as YearGoal[]).map(toGoal))
    setLogs((l.data as YearGoalLog[]).map(toLog))
    setError(null)
    setStatus('ready')
  }, [])

  useEffect(() => {
    void load() // eslint-disable-line react/set-state-in-effect -- Daten von Supabase laden
    const reload = () => document.visibilityState === 'visible' && void load()
    document.addEventListener('visibilitychange', reload)
    return () => document.removeEventListener('visibilitychange', reload)
  }, [load])

  /** Speichert ein Ziel, true bei Erfolg */
  const saveGoal = async (input: YearGoalInput, id?: string): Promise<boolean> => {
    const q = id ? supabase.from('year_goals').update(input).eq('id', id) : supabase.from('year_goals').insert(input)
    const { data, error } = await q.select().single()
    if (error) {
      setError(error.message)
      return false
    }
    const goal = toGoal(data as YearGoal)
    setGoals((xs) => (id ? xs.map((x) => (x.id === id ? goal : x)) : [...xs, goal]))
    return true
  }

  const deleteGoal = async (id: string) => {
    const { error } = await supabase.from('year_goals').delete().eq('id', id)
    if (error) return setError(error.message)
    setGoals((xs) => xs.filter((x) => x.id !== id))
    setLogs((xs) => xs.filter((x) => x.goal_id !== id))
  }

  const addLog = async (goalId: string, amount: number, day = dayKey()) => {
    const log = { id: crypto.randomUUID(), goal_id: goalId, amount, logged_on: day }
    setLogs((xs) => [{ ...log, created_at: new Date().toISOString() }, ...xs])
    const { error } = await supabase.from('year_goal_logs').insert(log)
    if (error) {
      setLogs((xs) => xs.filter((x) => x.id !== log.id))
      setError(error.message)
    }
  }

  const deleteLog = async (id: string) => {
    const { error } = await supabase.from('year_goal_logs').delete().eq('id', id)
    if (error) return setError(error.message)
    setLogs((xs) => xs.filter((x) => x.id !== id))
  }

  return { status, error, clearError: () => setError(null), goals, logs, load, saveGoal, deleteGoal, addLog, deleteLog }
}
