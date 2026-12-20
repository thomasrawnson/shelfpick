import {
  useEffect,
  useRef,
  useState,
} from "react"
import { Link } from "react-router-dom"

import {
  addGameToCollection,
  addToWishlist,
  searchBGGGames,
  type BGGSearchResult,
  type Game,
} from "../../api/client"
import { Analytics } from "../../analytics"
import { APP_PATHS } from "../../routes"
import {
  IDLE_SEARCH,
  beginAddGameAction,
  describeEdition,
  markSearchResultMembership,
  searchAfterEdit,
  searchStatus,
  type AddGameDestination,
  type SearchSnapshot,
} from "../../add-game-state"
import RetryNotice from "../ui/RetryNotice"


type Props = {
  onGameAdded: (
    game: Game,
  ) => void
  onClose: () => void
}

type ResultProps = {
  result: BGGSearchResult
  pendingAction: string
  onAdd: (
    result: BGGSearchResult,
    destination: "owned" | "wishlist",
  ) => void
}

export function AddGameResult({
  result,
  pendingAction,
  onAdd,
}: ResultProps) {
  const edition = describeEdition(result)
  const ownedLabel = result.owned
    ? "Already Owned"
    : pendingAction === `owned:${result.bgg_id}`
      ? "Adding to Owned..."
      : "Add to Owned"
  const wishlistLabel = result.wishlisted
    ? "Already Want to Play"
    : pendingAction === `wishlist:${result.bgg_id}`
      ? "Adding to Want to Play..."
      : "Add to Want to Play"

  return (
    <div className="add-game-result">
      <div>
        <strong>{result.name}</strong>

        {(result.year_published || result.item_type === "boardgameexpansion") && (
          <span>
            {[
              result.year_published,
              result.item_type === "boardgameexpansion" ? "Expansion" : null,
            ].filter(Boolean).join(" · ")}
          </span>
        )}
      </div>

      <div className="add-game-result-actions" role="group" aria-label={edition}>
        <button
          type="button"
          className="ghost-button"
          aria-label={`${ownedLabel}: ${edition}`}
          disabled={result.owned || Boolean(pendingAction)}
          onClick={() => onAdd(result, "owned")}
        >
          {ownedLabel}
        </button>

        <button
          type="button"
          className="ghost-button"
          aria-label={`${wishlistLabel}: ${edition}`}
          disabled={result.wishlisted || Boolean(pendingAction)}
          onClick={() => onAdd(result, "wishlist")}
        >
          {wishlistLabel}
        </button>
      </div>
    </div>
  )
}


const SEARCH_FALLBACK = "Couldn't search BoardGameGeek."

function AddGameSearch({
  onGameAdded,
  onClose,
}: Props) {
  const [query, setQuery] = useState("")
  const [search, setSearch] = useState<SearchSnapshot>(IDLE_SEARCH)
  // Each request carries a number; only the latest may change what is shown.
  const latestRequest = useRef(0)

  const [pendingAction, setPendingAction] = useState("")
  const pendingActions = useRef(new Set<string>())
  const [addError, setAddError] = useState("")
  const [added, setAdded] = useState("")

  // Replies that land after the panel closes are dropped.
  useEffect(() => () => { latestRequest.current += 1 }, [])

  function editQuery(text: string) {
    setQuery(text)
    setSearch((current) => {
      const next = searchAfterEdit(current, text)
      if (next !== current) latestRequest.current += 1
      return next
    })
    setAddError("")
    setAdded("")
  }

  async function runSearch(cleaned: string) {
    if (cleaned.length < 2) {
      return
    }

    const request = ++latestRequest.current
    setSearch({ query: cleaned, phase: "loading", results: [], error: "" })
    setAddError("")
    setAdded("")

    try {
      const found = await searchBGGGames(cleaned)
      if (request !== latestRequest.current) return
      setSearch({ query: cleaned, phase: "done", results: found, error: "" })
    } catch (err) {
      if (request !== latestRequest.current) return
      const detail = err instanceof Error && err.message !== SEARCH_FALLBACK ? ` ${err.message}` : ""
      setSearch({
        query: cleaned,
        phase: "error",
        results: [],
        error: `Couldn't search BoardGameGeek for "${cleaned}".${detail}`,
      })
    }
  }


  async function addGame(
    result: BGGSearchResult,
    destination: AddGameDestination,
  ) {
    // Only rows from the title currently in the box can be added.
    if (search.phase !== "done" || search.query !== query.trim()) {
      return
    }

    const actionKey = `${destination}:${result.bgg_id}`

    if (!beginAddGameAction(pendingActions.current, actionKey)) {
      return
    }

    setPendingAction(actionKey)
    setAddError("")
    setAdded("")

    const place = destination === "owned" ? "Owned" : "Want to Play"

    try {
      const game = destination === "owned"
        ? await addGameToCollection(result.bgg_id)
        : await addToWishlist(result.bgg_id)

      if (destination === "owned") {
        onGameAdded(game)
        Analytics.track("game_added", { source: "collection_search" })
        Analytics.track("collection_import_completed", { source: "manual", result_count: 1 })
      } else {
        Analytics.track("wishlist_added", { source: "collection_search" })
      }

      setAdded(`${game.name} added to ${place}.`)

      setSearch((current) => current.query === search.query
        ? { ...current, results: markSearchResultMembership(current.results, result.bgg_id, destination) }
        : current)
    } catch (err) {
      const year = result.year_published ? ` (${result.year_published})` : ""
      const detail = err instanceof Error ? ` ${err.message}` : ""
      setAddError(`Couldn't add ${result.name}${year} to ${place}.${detail}`)
    } finally {
      pendingActions.current.delete(actionKey)
      setPendingAction("")
    }
  }

  const searching = search.phase === "loading"
  const announcement = added || searchStatus(search)

  return (
    <section className="add-game-panel" id="add-game-panel" aria-labelledby="add-game-heading">
      <div className="add-game-header">
        <div>
          <h2 id="add-game-heading">
            Search BoardGameGeek
          </h2>
        </div>

        <button
          type="button"
          className="ghost-button"
          onClick={onClose}
        >
          Close
        </button>
      </div>


      <form className="add-game-search-row" onSubmit={(event) => { event.preventDefault(); void runSearch(query.trim()) }}>
        <label className="sr-only" htmlFor="add-game-query">Game title</label>
        <input
          id="add-game-query"
          className="setup-input"
          type="search"
          autoFocus
          value={query}
          placeholder="e.g. Heat: Pedal to the Metal"
          onChange={(event) => editQuery(event.target.value)}
        />

        <button
          type="submit"
          className="primary-button"
          disabled={
            searching
            || query.trim()
              .length < 2
          }
        >
          {searching
            ? "Searching..."
            : "Search"}
        </button>
      </form>


      {search.phase === "error" && (
        <RetryNotice message={search.error} onRetry={() => void runSearch(search.query)} />
      )}

      {addError && (
        <p className="error-message" role="alert">
          {addError}
        </p>
      )}

      <p className={added ? "setup-success add-game-status" : "add-game-no-results"} role="status">
        {announcement}
      </p>


      {search.phase === "done" && (
        <div className="add-game-results">
          {search.results.map(
            (result) => (
              <AddGameResult
                key={result.bgg_id}
                result={result}
                pendingAction={pendingAction}
                onAdd={(item, destination) => void addGame(item, destination)}
              />
            ),
          )}
        </div>
      )}

      <p className="add-game-import">
        Adding a whole shelf? <Link to={APP_PATHS.settingsCollectionData}>Import from BoardGameGeek</Link>
      </p>
    </section>
  )
}


export default AddGameSearch
