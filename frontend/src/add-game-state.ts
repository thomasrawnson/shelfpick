import type { BGGSearchResult } from "./api/client"

export type AddGameDestination = "owned" | "wishlist"

export function beginAddGameAction(
  pendingActions: Set<string>,
  actionKey: string,
): boolean {
  if (pendingActions.size > 0) {
    return false
  }

  pendingActions.add(actionKey)
  return true
}

export function markSearchResultMembership(
  results: BGGSearchResult[],
  bggId: number,
  destination: AddGameDestination,
): BGGSearchResult[] {
  return results.map(
    (item) => item.bgg_id === bggId
      ? {
          ...item,
          [destination === "owned"
            ? "owned"
            : "wishlisted"]: true,
        }
      : item
  )
}

type Edition = Pick<BGGSearchResult, "name" | "year_published" | "item_type" | "publisher">

// What tells one edition from another: year, publisher and expansion, where known.
export function editionFacts(result: Edition): string[] {
  return [
    result.year_published ? String(result.year_published) : null,
    result.publisher,
    result.item_type === "boardgameexpansion" ? "Expansion" : null,
  ].filter((fact): fact is string => Boolean(fact))
}

// The words assistive technology uses to tell editions apart.
export function describeEdition(result: Edition): string {
  return [result.name, ...editionFacts(result)].join(", ").replace(/Expansion$/, "expansion")
}

export type SearchPhase = "idle" | "loading" | "done" | "error"

// Everything shown under the search box belongs to exactly one submitted title.
export type SearchSnapshot = {
  query: string
  phase: SearchPhase
  results: BGGSearchResult[]
  error: string
}

export const IDLE_SEARCH: SearchSnapshot = { query: "", phase: "idle", results: [], error: "" }

// Editing the box withdraws anything that belongs to a different title.
export function searchAfterEdit(search: SearchSnapshot, text: string): SearchSnapshot {
  return search.query === text.trim() ? search : IDLE_SEARCH
}

export function searchStatus(search: SearchSnapshot): string {
  if (search.phase === "loading") return `Searching for "${search.query}"…`
  if (search.phase !== "done") return ""
  const count = search.results.length
  if (count === 0) return `No BoardGameGeek games matched "${search.query}". Try another title.`
  const narrow = count === 20 ? " Try a more specific title to narrow them down." : ""
  return `${count} ${count === 1 ? "result" : "results"} for "${search.query}". Best title matches first.${narrow}`
}
