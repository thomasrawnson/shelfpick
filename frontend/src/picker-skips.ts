// Games the host has ruled out for tonight in the Picker ("Not tonight").
// Kept on this device only, for this browser session and at most SKIP_WINDOW_MS after the first skip,
// and cleared on sign-out. Never changes rankings, tastes, ownership or anything on the server.

export const SKIP_WINDOW_MS = 6 * 60 * 60 * 1000
const KEY = "shelfpick.picker.not-tonight"

export type SkippedGame = { bggId: number; name: string }
export type TonightSkips = { startedAt: number; games: SkippedGame[] }

type SkipStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">

export const NO_SKIPS: TonightSkips = { startedAt: 0, games: [] }

function sessionStore(): SkipStorage | null {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage
  } catch {
    return null
  }
}

function valid(value: unknown): value is TonightSkips {
  if (typeof value !== "object" || value === null) return false
  const skips = value as TonightSkips
  return typeof skips.startedAt === "number"
    && Array.isArray(skips.games)
    && skips.games.every((game) => typeof game?.bggId === "number" && typeof game?.name === "string")
}

export function readTonightSkips(now: number, storage: SkipStorage | null = sessionStore()): TonightSkips {
  if (!storage) return NO_SKIPS
  try {
    const raw = storage.getItem(KEY)
    if (raw === null) return NO_SKIPS
    const parsed: unknown = JSON.parse(raw)
    if (!valid(parsed) || now - parsed.startedAt >= SKIP_WINDOW_MS || now < parsed.startedAt) {
      storage.removeItem(KEY)
      return NO_SKIPS
    }
    return parsed
  } catch {
    return NO_SKIPS
  }
}

function write(skips: TonightSkips, storage: SkipStorage | null): void {
  if (!storage) return
  try {
    if (skips.games.length === 0) storage.removeItem(KEY)
    else storage.setItem(KEY, JSON.stringify(skips))
  } catch {
    // Storage unavailable: the skip still applies while this screen is open.
  }
}

// The skips still in force at `now`. An open screen can outlive tonight's window.
export function activeSkips(skips: TonightSkips, now: number): TonightSkips {
  return skips.games.length > 0 && now - skips.startedAt >= SKIP_WINDOW_MS ? NO_SKIPS : skips
}

// Adds a game, starting tonight's window with the first skip. Skipping the same game twice changes nothing.
export function skipForTonight(
  skips: TonightSkips,
  game: SkippedGame,
  now: number,
  storage: SkipStorage | null = sessionStore(),
): TonightSkips {
  const current = activeSkips(skips, now)
  if (current.games.some((skipped) => skipped.bggId === game.bggId)) return current
  const next = { startedAt: current.games.length === 0 ? now : current.startedAt, games: [...current.games, game] }
  write(next, storage)
  return next
}

export function clearTonightSkips(storage: SkipStorage | null = sessionStore()): TonightSkips {
  write(NO_SKIPS, storage)
  return NO_SKIPS
}

export function withoutSkipped<T extends { game: { bgg_id: number } }>(matches: T[], skips: TonightSkips): T[] {
  if (skips.games.length === 0) return matches
  const skipped = new Set(skips.games.map((game) => game.bggId))
  return matches.filter((match) => !skipped.has(match.game.bgg_id))
}

export function skippedLine(skips: TonightSkips): string {
  const count = skips.games.length
  if (count === 1) return `${skips.games[0].name} skipped for tonight.`
  return `${count} games skipped for tonight.`
}
