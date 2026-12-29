import type { Game } from "./api/client"

export function mergeGameIntoCollection(current: Game[], game: Game): Game[] {
  return current.some((existing) => existing.bgg_id === game.bgg_id)
    ? current
    : [...current, game]
}

// "48 games" or "48 games · 3 expansions": expansions sit on the shelf but aren't counted as games.
export function shelfCount(games: Game[]): string {
  const expansions = games.filter((game) => game.is_expansion).length
  const base = games.length - expansions
  const label = `${base} ${base === 1 ? "game" : "games"}`
  return expansions === 0 ? label : `${label} · ${expansions} ${expansions === 1 ? "expansion" : "expansions"}`
}
