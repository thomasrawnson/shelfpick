export function formatRecordedHours(
  minutes: number | null,
): string {
  if (minutes === null) return "—"

  const hours = minutes / 60
  return hours < 10
    ? hours.toFixed(1)
    : Math.round(hours).toString()
}

export function durationCoverageCopy(
  totalPlays: number,
  durationPlays: number,
): string | null {
  if (totalPlays === 0 || durationPlays === totalPlays) return null
  if (durationPlays === 0) return "Play time not recorded"
  return `Timed on ${durationPlays} of ${totalPlays} ${totalPlays === 1 ? "play" : "plays"}`
}

// Stats player table: the same rule and format as the player profile.
// Win rate = wins / decided plays (wins, losses and draws); plays with no
// recorded result are left out. Rounded to one decimal, as the backend does.
export function playerWinRateCopy(
  wins: number,
  decided: number,
): string {
  return winRateCopy(decided > 0 ? Math.round((wins / decided) * 1000) / 10 : null)
}

export function winRateCopy(
  winRate: number | null,
): string {
  return winRate === null ? "—" : `${winRate}%`
}

// A win rate with the decided plays it is out of, e.g. "50% of 4 decided". Plays with no recorded
// result are not decided, so a player with none of those has no rate at all.
export function decidedWinRateCopy(
  winRate: number | null,
  decided: number,
): string {
  if (winRate === null || decided === 0) return "No decided plays"
  return `${winRateCopy(winRate)} of ${decided} decided`
}

export function countCopy(
  count: number,
  one: string,
  many: string,
): string {
  return `${count} ${count === 1 ? one : many}`
}

// Every player on the account for the All players list: you first, then A to Z.
export function orderPlayers<T extends { id: number; name: string }>(
  players: T[],
  profilePlayerId: number | null | undefined,
): T[] {
  return [...players].sort((a, b) =>
    Number(b.id === profilePlayerId) - Number(a.id === profilePlayerId)
    || a.name.localeCompare(b.name))
}

// The accessible name of a link to a player's stats.
export function playerStatsLabel(name: string): string {
  return `See ${name.trim()}'s stats`
}

// The saved player behind a play participant. Copies saved on the device before plays carried
// player ids have none, so anything but a number means the name is not linked.
export function savedPlayerId(participant: { player_id?: number | null }): number | null {
  return typeof participant.player_id === "number" ? participant.player_id : null
}
