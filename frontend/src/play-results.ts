import type {
  CoopResult,
  GamePlay,
  OutcomeType,
  ParticipantOutcome,
  PlayParticipant,
  PlayResult,
} from "./api/client"
import { savedPlayerId } from "./insights-format"

export const OUTCOME_TYPES: { value: OutcomeType; label: string }[] = [
  { value: "competitive", label: "Competitive" },
  { value: "cooperative", label: "Co-op" },
  { value: "team", label: "Teams" },
  { value: "solo", label: "Solo" },
]

export type PlayerDraft = {
  name: string
  score: string
  isWinner: boolean
  team: string
  rank: string
  role: string
}

// What a rematch carries over: who played, on which team, and where.
export type PlayPrefill = {
  outcomeType: OutcomeType
  location: string
  names: string[]
  teams: string[]
}

export function emptyDraft(name = "", team = ""): PlayerDraft {
  return { name, score: "", isWinner: false, team, rank: "", role: "" }
}

function sameTeam(a: string, b: string) {
  return a.trim().toLowerCase() === b.trim().toLowerCase()
}

export type BuiltResult =
  | { ok: true; participants: PlayParticipant[]; result: PlayResult }
  | { ok: false; error: string }

export function buildResult(
  outcomeType: OutcomeType,
  drafts: PlayerDraft[],
  coopResult: CoopResult | "",
  winningTeam: string,
): BuiltResult {
  const shared = outcomeType === "cooperative" || outcomeType === "solo"

  if (outcomeType === "cooperative" && coopResult === "") {
    return { ok: false, error: "Choose Won or Lost for this co-op play." }
  }
  if (outcomeType === "solo" && drafts.length !== 1) {
    return { ok: false, error: "A solo play has one player." }
  }

  let ranked = false
  if (outcomeType === "competitive") {
    const withRank = drafts.filter((draft) => draft.rank.trim() !== "")
    if (withRank.length > 0 && withRank.length !== drafts.length) {
      return { ok: false, error: "Give every player a place, or none." }
    }
    ranked = withRank.length > 0
    const bad = withRank.some((draft) => {
      const value = Number(draft.rank)
      return !Number.isInteger(value) || value < 1 || value > 99
    })
    if (bad) {
      return { ok: false, error: "Places must be whole numbers from 1." }
    }
  }

  if (outcomeType === "team") {
    if (drafts.some((draft) => draft.team.trim() === "")) {
      return { ok: false, error: "Give every player a team." }
    }
    const teams = new Set(drafts.map((draft) => draft.team.trim().toLowerCase()))
    if (teams.size < 2) {
      return { ok: false, error: "A team play needs at least two teams." }
    }
  }

  const participants = drafts.map((draft): PlayParticipant => {
    const score = draft.score.trim() === "" ? null : Number(draft.score)
    const role = draft.role.trim() === "" ? null : draft.role.trim()
    const base = { name: draft.name.trim(), score, role }
    if (shared) {
      return { ...base, is_winner: false }
    }
    if (outcomeType === "team") {
      return {
        ...base,
        team: draft.team.trim(),
        is_winner: winningTeam !== "" && sameTeam(draft.team, winningTeam),
      }
    }
    if (ranked) {
      const rank = Number(draft.rank)
      return { ...base, rank, is_winner: rank === 1 }
    }
    return { ...base, is_winner: draft.isWinner }
  })

  return {
    ok: true,
    participants,
    result: {
      outcome_type: outcomeType,
      coop_result: shared && coopResult !== "" ? coopResult : null,
    },
  }
}

export function draftsFromPlay(play: GamePlay): {
  drafts: PlayerDraft[]
  coopResult: CoopResult | ""
  winningTeam: string
} {
  const drafts = play.participants.map((participant) => ({
    name: participant.name,
    score: participant.score === null ? "" : String(participant.score),
    isWinner: participant.is_winner,
    team: participant.team ?? "",
    rank: participant.rank == null ? "" : String(participant.rank),
    role: participant.role ?? "",
  }))
  const winner = play.participants.find(
    (participant) => participant.is_winner && participant.team,
  )
  return {
    drafts,
    coopResult: play.coop_result ?? "",
    winningTeam: winner?.team ?? "",
  }
}

export function rematchPrefill(play: GamePlay): PlayPrefill {
  return {
    outcomeType: play.outcome_type,
    location: play.location ?? "",
    names: play.participants.map((participant) => participant.name),
    teams: play.participants.map((participant) => participant.team ?? ""),
  }
}

export function outcomeLabel(outcome: ParticipantOutcome): string | null {
  switch (outcome) {
    case "win":
      return "Won"
    case "loss":
      return "Lost"
    case "draw":
      return "Draw"
    default:
      return null
  }
}

// --- Compact logging: finishing order, winners and record context ---

export type ScoreDirection = "highest" | "lowest"

function parseScore(value: string): number | null {
  if (value.trim() === "") return null
  const score = Number(value)
  return Number.isFinite(score) ? score : null
}

function better(direction: ScoreDirection) {
  return (a: number, b: number) => (direction === "highest" ? b - a : a - b)
}

// Places from scores using standard competition ranking (1, 1, 3). Only when
// every player has a score; otherwise there is no finishing order yet.
export function finishingOrder(
  scores: string[],
  direction: ScoreDirection,
): number[] | null {
  const parsed = scores.map(parseScore)
  if (parsed.length === 0 || parsed.some((score) => score === null)) return null
  const values = parsed as number[]
  const compare = better(direction)
  return values.map((score) => 1 + values.filter((other) => compare(other, score) < 0).length)
}

// Winners follow the best score once at least two players have one. Ties share the win.
export function autoWinners(scores: string[], direction: ScoreDirection): boolean[] {
  const parsed = scores.map(parseScore)
  const scored = parsed.filter((score): score is number => score !== null)
  if (scored.length < 2) return parsed.map(() => false)
  const best = [...scored].sort(better(direction))[0]
  return parsed.map((score) => score === best)
}

export type CompetitiveMode = {
  direction: ScoreDirection
  // The player tapped a winner toggle, so their choice replaces the scores.
  winnersOverridden: boolean
  // The player typed places; places decide the winner (existing behaviour).
  manualPlaces: boolean
}

// The drafts a competitive play is saved with. Places come from the scores
// unless the player set them or chose the winners by hand.
export function resolveCompetitive(drafts: PlayerDraft[], mode: CompetitiveMode): PlayerDraft[] {
  if (mode.manualPlaces || mode.winnersOverridden) return drafts
  const scores = drafts.map((draft) => draft.score)
  const order = finishingOrder(scores, mode.direction)
  const winners = autoWinners(scores, mode.direction)
  return drafts.map((draft, index) => ({
    ...draft,
    isWinner: winners[index],
    rank: order ? String(order[index]) : "",
  }))
}

// Guess the scoring direction from earlier plays of this game: if winners
// usually hold the lowest score, the game is "lowest wins".
export function inferScoreDirection(plays: GamePlay[]): ScoreDirection {
  let highest = 0
  let lowest = 0
  for (const play of plays) {
    if (play.outcome_type !== "competitive") continue
    const scored = play.participants.filter((p) => p.score !== null)
    if (scored.length < 2) continue
    const values = scored.map((p) => p.score as number)
    const max = Math.max(...values)
    const min = Math.min(...values)
    if (max === min) continue
    const winners = scored.filter((p) => p.is_winner)
    if (winners.length === 0) continue
    if (winners.every((p) => p.score === max)) highest += 1
    else if (winners.every((p) => p.score === min)) lowest += 1
  }
  return lowest > highest ? "lowest" : "highest"
}

export type RecordContext = {
  // Best score per player name (lower-cased) in this game.
  playerBest: Map<string, number>
  bestAtCount: number | null
  average: number | null
  worstWin: number | null
}

function nameKey(name: string) {
  return name.trim().toLowerCase().replace(/\s+/g, " ")
}

export function playerBestFor(context: RecordContext, name: string): number | null {
  return context.playerBest.get(nameKey(name)) ?? null
}

// Records from existing plays of one game. Anything without data is null.
export function recordContext(
  plays: GamePlay[],
  playerCount: number,
  direction: ScoreDirection,
): RecordContext {
  const pick = (values: number[]) =>
    values.length === 0 ? null : [...values].sort(better(direction))[0]
  const playerScores = new Map<string, number[]>()
  const all: number[] = []
  const atCount: number[] = []
  const wins: number[] = []
  for (const play of plays) {
    if (play.outcome_type !== "competitive") continue
    for (const participant of play.participants) {
      if (participant.score === null) continue
      const key = nameKey(participant.name)
      playerScores.set(key, [...(playerScores.get(key) ?? []), participant.score])
      all.push(participant.score)
      if (play.player_count === playerCount) atCount.push(participant.score)
      if (participant.is_winner) wins.push(participant.score)
    }
  }
  const playerBest = new Map<string, number>()
  for (const [key, scores] of playerScores) playerBest.set(key, pick(scores) as number)
  const worst = wins.length === 0 ? null : [...wins].sort(better(direction)).at(-1) ?? null
  const average = all.length === 0 ? null : Math.round((all.reduce((a, b) => a + b, 0) / all.length) * 10) / 10
  return { playerBest, bestAtCount: pick(atCount), average, worstWin: worst }
}

// --- The results summary after saving (SP-PLAY-POLISH-01) ---

// The play just saved: the server's copy once synced, or what the form sent when it waits offline.
export type SummaryPlay = PlayResult & {
  id?: number
  participants: PlayParticipant[]
}

export type SummaryBadge = "top" | "personal"

export type SummaryRow = {
  name: string
  // The saved player, once the server has matched the name; their stats open from the row.
  playerId: number | null
  team: string | null
  score: number | null
  // Only when the play recorded places.
  place: number | null
  isWinner: boolean
  badge: SummaryBadge | null
}

export type GroupFigures = {
  plays: number
  players: { name: string; wins: number; average: number | null; best: number | null }[]
}

export type PlaySummary = {
  outcomeType: OutcomeType
  headline: string
  rows: SummaryRow[]
  // Null when the account's plays of this game are unavailable (offline, failed or incomplete).
  group: GroupFigures | null
  statsShown: boolean
}

function listNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? ""
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`
}

function headlineFor(play: SummaryPlay): string {
  const winners = play.participants.filter((participant) => participant.is_winner)
  switch (play.outcome_type) {
    case "cooperative":
      return play.coop_result === "won" ? "The group won" : play.coop_result === "lost" ? "The group lost" : "Co-op play"
    case "solo": {
      const name = play.participants[0]?.name ?? "Solo"
      return play.coop_result === "won" ? `${name} won` : play.coop_result === "lost" ? `${name} lost` : `${name} played solo`
    }
    case "team": {
      const teams = Array.from(new Map(winners.map((winner) => winner.team?.trim() ?? "").filter(Boolean)
        .map((team) => [team.toLowerCase(), team] as const)).values())
      return teams.length === 0 ? "No winner recorded" : `${listNames(teams)} won`
    }
    default:
      if (winners.length === 0) return "No winner recorded"
      return winners.length === 1
        ? `${winners[0].name} won`
        : `${listNames(winners.map((winner) => winner.name))} shared the win`
  }
}

// Finishing order: recorded places first, then winners, then the better score, then as entered.
function orderedRows(play: SummaryPlay, direction: ScoreDirection): SummaryRow[] {
  const rows = play.participants.map((participant, index) => ({
    index,
    row: {
      name: participant.name,
      playerId: savedPlayerId(participant),
      team: participant.team?.trim() || null,
      score: participant.score,
      place: participant.rank ?? null,
      isWinner: participant.is_winner,
      badge: null,
    } satisfies SummaryRow,
  }))
  if (play.outcome_type === "cooperative" || play.outcome_type === "solo") return rows.map(({ row }) => row)
  const compare = better(direction)
  return rows.sort((a, b) => (
    (a.row.place ?? Infinity) - (b.row.place ?? Infinity)
    || Number(b.row.isWinner) - Number(a.row.isWinner)
    || (a.row.score === null || b.row.score === null
      ? Number(a.row.score === null) - Number(b.row.score === null)
      : compare(a.row.score, b.row.score))
    || a.index - b.index
  )).map(({ row }) => row)
}

function groupKey(play: { participants: { name: string }[] }): string {
  return play.participants.map((participant) => nameKey(participant.name)).sort().join("\n")
}

// The account's plays of this game for the summary, including the one just saved. Null when the
// saved play is missing (a stale offline copy) or the list was cut short, so no best is guessed.
export function summaryHistory(history: { play_count: number; recent_plays: GamePlay[] } | null, playId: number): GamePlay[] | null {
  if (!history || !Array.isArray(history.recent_plays)) return null
  if (history.play_count > history.recent_plays.length) return null
  return history.recent_plays.some((play) => play.id === playId) ? history.recent_plays : null
}

// What the saved-play screen shows. Bests compare only plays of the same kind (competitive with
// competitive, and so on); co-op plays share one team score, so they get no score marks. A first
// score at the game is a personal best. A tie with an earlier score is not a new best. Players are
// matched by name, ignoring case and spacing; a different name is a different player.
export function playSummary(
  play: SummaryPlay,
  direction: ScoreDirection,
  history: GamePlay[] | null,
): PlaySummary {
  const rows = orderedRows(play, direction)
  const headline = headlineFor(play)
  const outcomeType = play.outcome_type
  if (history === null) return { outcomeType, headline, rows, group: null, statsShown: false }

  const compare = better(direction)
  const beats = (score: number, others: number[]) => others.every((other) => compare(score, other) < 0)
  const sameKind = history.filter((other) => other.id !== play.id && other.outcome_type === play.outcome_type)

  if (play.outcome_type !== "cooperative") {
    const earlier = sameKind.flatMap((other) => other.participants
      .filter((participant) => participant.score !== null)
      .map((participant) => ({ key: nameKey(participant.name), score: participant.score as number })))
    const inPlay = rows.flatMap((row) => (row.score === null ? [] : [row.score]))
    for (const row of rows) {
      if (row.score === null) continue
      const score = row.score
      const own = earlier.filter((entry) => entry.key === nameKey(row.name)).map((entry) => entry.score)
      const top = inPlay.every((other) => compare(score, other) <= 0) && beats(score, earlier.map((entry) => entry.score))
      row.badge = top ? "top" : beats(score, own) ? "personal" : null
    }
  }

  let group: GroupFigures | null = null
  if (play.participants.length > 1) {
    const key = groupKey(play)
    const current = history.find((other) => other.id === play.id)
    const plays = [
      ...(current ? [current] : [play]),
      ...sameKind.filter((other) => groupKey(other) === key),
    ]
    group = {
      plays: plays.length,
      players: rows.map((row) => {
        const entries = plays.flatMap((other) => other.participants.filter((participant) => nameKey(participant.name) === nameKey(row.name)))
        const scores = entries.flatMap((entry) => (entry.score === null ? [] : [entry.score]))
        return {
          name: row.name,
          // The server marks every player of a won co-op or solo play as a winner, and shared wins count.
          wins: entries.filter((entry) => entry.is_winner).length,
          average: scores.length === 0 ? null : Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10,
          best: scores.length === 0 ? null : [...scores].sort(compare)[0],
        }
      }),
    }
  }
  return { outcomeType, headline, rows, group, statsShown: true }
}
