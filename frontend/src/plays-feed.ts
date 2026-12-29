import type { Game, GamePlay, GamePlayParticipant, ListedPlay } from "./api/client"
import { formatHours, plural } from "./year-recap.ts"

// onShelf is false for plays on games the account doesn't own (a friend's copy,
// or one since removed): they count, show and can be edited or rematched like any other.
export type FeedEntry = { game: Game; play: GamePlay; onShelf: boolean }
export type DateRange = "all" | "30d" | "year"
export type FeedFilters = {
  bggId: number | null
  player: string | null
  range: DateRange
}

export const NO_FILTERS: FeedFilters = { bggId: null, player: null, range: "all" }

const DAY_MS = 24 * 60 * 60 * 1000

// Newest first; ties keep a stable order by play id.
export function sortFeed(entries: FeedEntry[]): FeedEntry[] {
  return [...entries].sort((a, b) =>
    Date.parse(b.play.played_at) - Date.parse(a.play.played_at) || b.play.id - a.play.id)
}

export function filterFeed(
  entries: FeedEntry[],
  filters: FeedFilters,
  now: Date = new Date(),
): FeedEntry[] {
  const since = filters.range === "30d"
    ? now.getTime() - 30 * DAY_MS
    : filters.range === "year"
      ? new Date(now.getFullYear(), 0, 1).getTime()
      : null
  return entries.filter(({ game, play }) =>
    (filters.bggId === null || game.bgg_id === filters.bggId)
    && (filters.player === null || play.participants.some(p => p.name === filters.player))
    && (since === null || Date.parse(play.played_at) >= since))
}

export function feedPlayers(entries: FeedEntry[]): string[] {
  const names = new Set<string>()
  for (const { play } of entries) for (const p of play.participants) if (p.name.trim()) names.add(p.name)
  return [...names].sort((a, b) => a.localeCompare(b))
}

export function feedGames(entries: FeedEntry[]): Game[] {
  const seen = new Map<number, Game>()
  for (const { game } of entries) seen.set(game.bgg_id, game)
  return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name))
}

export type FeedDay = { key: string; label: string; entries: FeedEntry[] }
export type FeedMonth = {
  key: string
  label: string
  plays: number
  games: number
  // Recorded play time only; timedPlays says how many of the month's plays it covers.
  minutes: number
  timedPlays: number
  days: FeedDay[]
}

// Months, then calendar days, in the feed's own order. Dates are the device's local dates.
export function groupFeed(entries: FeedEntry[], locale?: string): FeedMonth[] {
  const monthName = new Intl.DateTimeFormat(locale, { month: "long", year: "numeric" })
  const weekday = new Intl.DateTimeFormat(locale, { weekday: "long" })
  const months = new Map<string, FeedMonth>()
  const days = new Map<string, FeedDay>()
  const games = new Set<string>()
  for (const entry of entries) {
    const date = new Date(entry.play.played_at)
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`
    let month = months.get(key)
    if (!month) {
      month = { key, label: monthName.format(date), plays: 0, games: 0, minutes: 0, timedPlays: 0, days: [] }
      months.set(key, month)
    }
    const dayKey = `${key}-${String(date.getDate()).padStart(2, "0")}`
    let day = days.get(dayKey)
    if (!day) {
      day = { key: dayKey, label: `${weekday.format(date)} ${date.getDate()}`, entries: [] }
      days.set(dayKey, day)
      month.days.push(day)
    }
    day.entries.push(entry)
    month.plays += 1
    const gameKey = `${key}:${entry.game.bgg_id}`
    if (!games.has(gameKey)) month.games += 1
    games.add(gameKey)
    if (entry.play.duration_minutes) {
      month.minutes += entry.play.duration_minutes
      month.timedPlays += 1
    }
  }
  return [...months.values()]
}

// "24 plays · 12 games · 16h 42m". The time says "recorded" when some plays were not timed, and is left out when none were.
export function monthSummary(month: FeedMonth): string {
  const time = month.timedPlays === 0
    ? null
    : `${formatHours(month.minutes)}${month.timedPlays < month.plays ? " recorded" : ""}`
  return [plural(month.plays, "play"), plural(month.games, "game"), time].filter(Boolean).join(" · ")
}

export type PlayLine = {
  // Tied, Won together or Lost together. A plain win needs no words: the trophy and gold names say it.
  label: string | null
  trophy: boolean
  // The players the result is about, then everyone else in the order they were saved.
  leaders: GamePlayParticipant[]
  others: GamePlayParticipant[]
  // Players left out of a tie's line, so its names are only the ones who tied.
  unlisted: GamePlayParticipant[]
}

// The third line of a Plays row: the result and the people, each named once.
export function playLine(play: GamePlay): PlayLine {
  const people = play.participants.filter(player => player.name.trim())
  if (play.outcome_type === "cooperative") {
    return { label: winnersLabel(play), trophy: play.coop_result === "won", leaders: [], others: people, unlisted: [] }
  }
  const winners = people.filter(player => player.outcome === "win")
  if (winners.length > 0) {
    return { label: null, trophy: true, leaders: winners, others: people.filter(player => player.outcome !== "win"), unlisted: [] }
  }
  const tied = people.filter(player => player.outcome === "draw")
  if (tied.length > 0) {
    return { label: "Tied", trophy: true, leaders: tied, others: [], unlisted: people.filter(player => player.outcome !== "draw") }
  }
  return { label: null, trophy: false, leaders: [], others: people, unlisted: [] }
}

// How many names fit on the line, keeping room for "+N" whenever any are left out. The first name always shows.
export function namesThatFit(widths: number[], available: number, moreWidth: number, alwaysMore: boolean): number {
  const total = widths.reduce((sum, width) => sum + width, 0)
  if (total <= available - (alwaysMore ? moreWidth : 0)) return widths.length
  let used = 0
  let count = 0
  while (count < widths.length && used + widths[count] <= available - moreWidth) used += widths[count++]
  return Math.max(1, count)
}

export function winnersLabel(play: GamePlay): string | null {
  if (play.outcome_type === "cooperative") {
    return play.coop_result === "won" ? "Won together" : play.coop_result === "lost" ? "Lost together" : null
  }
  // A tie for first: the players in it are listed as tied, not as winners.
  const winners = play.participants.filter(p => p.outcome === "win").map(p => p.name)
  if (winners.length > 0) return `Won by ${winners.join(", ")}`
  const drew = play.participants.filter(p => p.outcome === "draw").map(p => p.name)
  return drew.length > 0 ? `Tied: ${drew.join(", ")}` : null
}

export function playSummary(play: GamePlay): string {
  const players = `${play.player_count} ${play.player_count === 1 ? "player" : "players"}`
  const time = play.duration_minutes ? `${play.duration_minutes} min` : null
  return [players, time].filter(Boolean).join(" · ")
}

// Every play on the account, newest first (SP-UI-02 counting rule: one play
// counts once, whatever its game's current ownership). Shelf games supply
// full details; other games use the summary that came with the play.
export function feedEntries(shelf: Game[], plays: ListedPlay[]): FeedEntry[] {
  const byId = new Map(shelf.map(game => [game.bgg_id, game]))
  return sortFeed(plays.map(play => {
    const owned = byId.get(play.bgg_id)
    if (owned) return { game: owned, play, onShelf: true }
    return { game: playedGame(play), play, onShelf: false }
  }))
}

// A game known only from a play: enough to show, log, edit and rematch it.
export function playedGame(play: ListedPlay): Game {
  const summary = play.game
  return {
    bgg_id: play.bgg_id, name: summary?.name ?? "Unknown game", year_published: null,
    min_players: null, max_players: null, min_play_time: null, max_play_time: null,
    min_age: null, complexity: null, rating: null, owned: false,
    image_url: summary?.image_url ?? null, thumbnail_url: summary?.thumbnail_url ?? null,
    categories: [], mechanics: [],
  }
}

// What Log play can offer without a BoardGameGeek search: every owned game and every
// game already played, once each, most recently played first, then owned games A to Z.
export type LoggableGame = { game: Game; owned: boolean; lastPlayedAt: string | null }

export function loggableGames(shelf: Game[], entries: FeedEntry[]): LoggableGame[] {
  const byId = new Map<number, LoggableGame>()
  // Owned expansions are left out: plays are logged on the base game.
  for (const game of shelf) if (!game.is_expansion) byId.set(game.bgg_id, { game, owned: true, lastPlayedAt: null })
  for (const { game, play } of entries) {
    const known = byId.get(game.bgg_id) ?? { game, owned: game.owned, lastPlayedAt: null }
    if (known.lastPlayedAt === null || Date.parse(play.played_at) > Date.parse(known.lastPlayedAt)) {
      known.lastPlayedAt = play.played_at
    }
    byId.set(game.bgg_id, known)
  }
  return [...byId.values()].sort((a, b) => {
    if (a.lastPlayedAt && b.lastPlayedAt) return Date.parse(b.lastPlayedAt) - Date.parse(a.lastPlayedAt)
    if (a.lastPlayedAt || b.lastPlayedAt) return a.lastPlayedAt ? -1 : 1
    return a.game.name.localeCompare(b.game.name)
  })
}

export function matchLoggable(games: LoggableGame[], text: string): LoggableGame[] {
  const needle = text.trim().toLocaleLowerCase()
  return needle ? games.filter(({ game }) => game.name.toLocaleLowerCase().includes(needle)) : games
}
