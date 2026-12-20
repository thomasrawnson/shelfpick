import { useEffect, useRef, useState } from "react"

import { searchBGGGames, type BGGSearchResult } from "./api/client"
import { IDLE_SEARCH, searchAfterEdit, searchStatus, type SearchSnapshot } from "./add-game-state"

const SEARCH_FALLBACK = "Couldn't search BoardGameGeek."

// BoardGameGeek title search where everything shown belongs to the title in the box:
// editing, clearing or unmounting withdraws it, and late replies are dropped.
export function useBggSearch(initialQuery = "") {
  const [query, setQuery] = useState(initialQuery)
  const [search, setSearch] = useState<SearchSnapshot>(IDLE_SEARCH)
  const latestRequest = useRef(0)

  useEffect(() => () => { latestRequest.current += 1 }, [])

  function editQuery(text: string) {
    setQuery(text)
    setSearch((current) => {
      const next = searchAfterEdit(current, text)
      if (next !== current) latestRequest.current += 1
      return next
    })
  }

  async function runSearch(text: string = query) {
    const cleaned = text.trim()
    if (cleaned.length < 2) return

    const request = ++latestRequest.current
    setSearch({ query: cleaned, phase: "loading", results: [], error: "" })

    try {
      const found = await searchBGGGames(cleaned)
      if (request !== latestRequest.current) return
      setSearch({ query: cleaned, phase: "done", results: found, error: "" })
    } catch (err) {
      if (request !== latestRequest.current) return
      const detail = err instanceof Error && err.message !== SEARCH_FALLBACK ? ` ${err.message}` : ""
      setSearch({ query: cleaned, phase: "error", results: [], error: `Couldn't search BoardGameGeek for "${cleaned}".${detail}` })
    }
  }

  // Rows may act only while they still belong to the title in the box.
  const current = search.phase === "done" && search.query === query.trim()

  function updateResults(update: (results: BGGSearchResult[]) => BGGSearchResult[]) {
    const owner = search.query
    setSearch((snapshot) => snapshot.query === owner ? { ...snapshot, results: update(snapshot.results) } : snapshot)
  }

  return { query, editQuery, search, runSearch, current, updateResults, status: searchStatus(search) }
}
