import type { Game, PickerMatch } from "./api/client"
import { candidateFacts } from "./game-night-candidate"

// The server accepts 3 to 5 owned base games in one vote.
export const VOTE_LIST_MIN = 3
export const VOTE_LIST_MAX = 5

export function votableGames(games: Game[]): Game[] {
  return games
    .filter((game) => game.owned && !game.is_expansion)
    .sort((a, b) => a.name.localeCompare(b.name))
}

export function toggleVoteGame(ids: number[], bggId: number): number[] {
  if (ids.includes(bggId)) return ids.filter((id) => id !== bggId)
  return ids.length >= VOTE_LIST_MAX ? ids : [...ids, bggId]
}

// Hand-picked games as shortlist rows, in the order they were chosen.
export function handPickedMatches(games: Game[], ids: number[]): PickerMatch[] {
  return ids.flatMap((id) => {
    const game = games.find((candidate) => candidate.bgg_id === id)
    if (!game) return []
    return [{ game, score: 0, reasons: [candidateFacts(game), "Chosen by you"].filter(Boolean) }]
  })
}

export function sameGames(a: PickerMatch[], b: PickerMatch[]): boolean {
  return a.length === b.length && a.every((match) => b.some((other) => other.game.bgg_id === match.game.bgg_id))
}
