import { App } from "@capacitor/app"
import { Capacitor } from "@capacitor/core"
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react"
import {
  discardLiveTimer,
  finishLiveTimer,
  getLiveTimer,
  getLiveTimerRecovery,
  pauseLiveTimer,
  resumeLiveTimer,
  startLiveTimer,
  type LiveTimer,
} from "./api/client"
import { syncLiveActivity } from "./live-activity"
import { usePlaySync } from "./offline/play-sync-context"

type TimerContextValue = {
  enabled: boolean
  timer: LiveTimer | null
  loading: boolean
  pending: boolean
  error: string
  start: (bggId: number, participantNames: string[], location: string) => Promise<void>
  pause: () => Promise<void>
  resume: () => Promise<void>
  // The finished timer as the server returned it, or null when another timer action was still running.
  finish: () => Promise<LiveTimer | null>
  discard: () => Promise<void>
  refresh: () => Promise<void>
}

const LiveTimerContext = createContext<TimerContextValue | null>(null)
const unavailable = async () => undefined
const DISABLED_TIMER: TimerContextValue = {
  enabled: false, timer: null, loading: false, pending: false, error: "",
  start: unavailable, pause: unavailable, resume: unavailable, finish: async () => null,
  discard: unavailable, refresh: unavailable,
}

export function LiveTimerProvider({ enabled, children }: { enabled: boolean; children: ReactNode }) {
  const [timer, setTimer] = useState<LiveTimer | null>(null)
  const [loading, setLoading] = useState(true)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")
  // True once the server has answered, so a failed restore never clears the
  // Lock Screen timer on a guess.
  const [confirmed, setConfirmed] = useState(false)
  const actionPending = useRef(false)
  const { syncedVersion } = usePlaySync()

  const refresh = useCallback(async () => {
    try {
      setTimer(await (enabled ? getLiveTimer() : getLiveTimerRecovery()))
      setConfirmed(true)
      setError("")
    }
    catch (err) { setError(err instanceof Error ? err.message : "Couldn't restore the live timer.") }
    finally { setLoading(false) }
  }, [enabled])

  useEffect(() => {
    const id = window.setTimeout(() => { void refresh() }, 0)
    return () => window.clearTimeout(id)
  }, [refresh])

  // Coming back to ShelfPick on iPhone re-reads the timer, so a Lock Screen
  // timer changed on another device is put right as soon as the app opens.
  useEffect(() => {
    if (Capacitor.getPlatform() !== "ios") return
    const listener = App.addListener("appStateChange", ({ isActive }) => { if (isActive) void refresh() })
    return () => { void listener.then(registered => registered.remove()) }
  }, [refresh])

  // A timed play that waited offline links its finished timer when it syncs, and the server then
  // removes the timer: read it again so "Ready to save" does not linger.
  useEffect(() => {
    if (syncedVersion === 0) return
    const id = window.setTimeout(() => { void refresh() }, 0)
    return () => window.clearTimeout(id)
  }, [syncedVersion, refresh])

  useEffect(() => {
    if (confirmed) void syncLiveActivity(timer, enabled)
  }, [confirmed, timer, enabled])

  // Signing out unmounts the provider: take the timer off the Lock Screen.
  useEffect(() => () => { void syncLiveActivity(null, false) }, [])

  async function act(action: () => Promise<LiveTimer | null>): Promise<LiveTimer | null> {
    if (!enabled) return null
    if (actionPending.current) return null
    actionPending.current = true
    setPending(true)
    setError("")
    try {
      const next = await action()
      setTimer(next)
      setConfirmed(true)
      return next
    }
    catch (err) { setError(err instanceof Error ? err.message : "Couldn't update the live timer."); throw err }
    finally { actionPending.current = false; setPending(false) }
  }

  return <LiveTimerContext.Provider value={{
    enabled, timer, loading, pending, error,
    start: async (bggId, names, location) => { await act(() => startLiveTimer(bggId, names, location)) },
    pause: async () => { await act(pauseLiveTimer) },
    resume: async () => { await act(resumeLiveTimer) },
    finish: () => act(finishLiveTimer),
    discard: async () => { await act(async () => { await discardLiveTimer(); return null }) },
    refresh,
  }}>{children}</LiveTimerContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useLiveTimer(): TimerContextValue {
  const value = useContext(LiveTimerContext)
  return value ?? DISABLED_TIMER
}
