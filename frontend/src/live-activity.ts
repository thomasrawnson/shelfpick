import { Capacitor, registerPlugin } from "@capacitor/core"
import type { LiveTimer } from "./api/client"

// Shows the Pro play timer on the iPhone Lock Screen and in the Dynamic Island
// (an iOS Live Activity). The server timer stays the source of truth: this
// only mirrors it, and iOS counts the running time by itself.

export type LiveActivityPayload = {
  timerId: string
  gameName: string
  thumbnailUrl: string | null
  playerCount: number
  status: "running" | "paused"
  // While running, the moment the count started from (time played already
  // taken off), in epoch milliseconds.
  countFromMs: number
  elapsedSeconds: number
}

export type LiveActivityPlugin = {
  sync: (payload: LiveActivityPayload) => Promise<{ active: boolean }>
  end: () => Promise<void>
}

export type LiveActivityDeps = {
  isIOS: () => boolean
  plugin: LiveActivityPlugin
}

// A running or paused Pro timer has a Live Activity; anything else has none.
export function liveActivityPayload(timer: LiveTimer | null, enabled: boolean): LiveActivityPayload | null {
  if (!enabled || !timer || timer.status === "finished") return null
  const runningSince = timer.status === "running" ? timer.running_since : null
  return {
    timerId: timer.public_id,
    gameName: timer.game.name,
    thumbnailUrl: timer.game.thumbnail_url ?? timer.game.image_url,
    playerCount: Math.max(1, timer.draft.participant_names?.length ?? 1),
    status: runningSince ? "running" : "paused",
    countFromMs: runningSince ? Date.parse(runningSince) - timer.accumulated_seconds * 1000 : 0,
    elapsedSeconds: timer.elapsed_seconds,
  }
}

// Returns a function to call with the timer after every confirmed change and
// on launch. It sends nothing off iOS, skips repeats of the same state, and
// never lets a native failure reach the timer screen.
export function createLiveActivitySync(deps: LiveActivityDeps) {
  let lastKey: string | undefined
  return async (timer: LiveTimer | null, enabled: boolean): Promise<void> => {
    if (!deps.isIOS()) return
    const payload = liveActivityPayload(timer, enabled)
    const key = payload ? JSON.stringify({ ...payload, elapsedSeconds: payload.status === "running" ? 0 : payload.elapsedSeconds }) : "none"
    if (key === lastKey) return
    lastKey = key
    try {
      if (payload) await deps.plugin.sync(payload)
      else await deps.plugin.end()
    } catch {
      // The Lock Screen copy is decoration; the in-app timer is unaffected.
      lastKey = undefined
    }
  }
}

export const syncLiveActivity = createLiveActivitySync({
  isIOS: () => Capacitor.getPlatform() === "ios",
  plugin: registerPlugin<LiveActivityPlugin>("PlayTimerActivity"),
})
