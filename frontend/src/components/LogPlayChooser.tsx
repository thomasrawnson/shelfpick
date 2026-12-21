import { useRef, useState } from "react"

import { resolveCatalogueGame, type BGGSearchResult, type Game } from "../api/client"
import { describeEdition } from "../add-game-state"
import { matchLoggable, type LoggableGame } from "../plays-feed"
import { useBggSearch } from "../use-bgg-search"
import NotSavedYet from "./offline/NotSavedYet"
import ResilientGameArtwork from "./ResilientGameArtwork"
import RetryNotice from "./ui/RetryNotice"

type Props = {
  known: LoggableGame[]
  online: boolean
  onBack: () => void
  onChoose: (game: Game) => void
}

// Log play: any owned or already played game, or any BoardGameGeek title.
// Choosing a game never adds it to Owned or Want to Play.
function LogPlayChooser({ known, online, onBack, onChoose }: Props) {
  const { query, editQuery, search, runSearch, current, status } = useBggSearch()
  const [opening, setOpening] = useState<number | null>(null)
  const openingRef = useRef(false)
  const [openError, setOpenError] = useState("")

  const matches = matchLoggable(known, query)
  const cleaned = query.trim()
  const canSearch = cleaned.length >= 2

  function edit(text: string) {
    editQuery(text)
    setOpenError("")
  }

  async function chooseResult(result: BGGSearchResult) {
    if (!current || openingRef.current) return
    openingRef.current = true
    setOpening(result.bgg_id)
    setOpenError("")
    try {
      onChoose(await resolveCatalogueGame(result.bgg_id))
    } catch (err) {
      const detail = err instanceof Error ? ` ${err.message}` : ""
      setOpenError(`Couldn't open ${describeEdition(result)}.${detail}`)
    } finally {
      openingRef.current = false
      setOpening(null)
    }
  }

  return (
    <section className="screen tab-screen plays-screen">
      <button type="button" className="collection-back" onClick={onBack}>← Back to Plays</button>
      <header><h1>Log a play</h1><p className="subtitle">Which game did you play? It doesn't need to be yours.</p></header>
      <form
        role="search"
        className="plays-chooser-search"
        onSubmit={(event) => { event.preventDefault(); if (online && canSearch) void runSearch(query) }}
      >
        <input
          className="plays-search"
          type="search"
          value={query}
          placeholder="Search your games or BoardGameGeek…"
          aria-label="Game title"
          onChange={event => edit(event.target.value)}
        />
      </form>

      <ul className="plays-game-picker" aria-label="Your games">
        {matches.map(({ game, owned }) => (
          <li key={game.bgg_id}>
            <button type="button" onClick={() => onChoose(game)}>
              <span className="plays-cover"><ResilientGameArtwork src={game.thumbnail_url ?? game.image_url} alt="" gameName={game.name} /></span>
              <strong>{game.name}</strong>
              <span className="plays-picker-tag">{owned ? "Owned" : "Played"}</span>
            </button>
          </li>
        ))}
        {matches.length === 0 && known.length === 0 && !online
          ? <li className="plays-empty-note"><NotSavedYet what="your games" /></li>
          : matches.length === 0 && <li className="plays-empty-note">None of your games match.</li>}
      </ul>

      {canSearch && (
        <section className="plays-bgg" aria-label="BoardGameGeek">
          {!online ? (
            <p className="plays-empty-note">Searching BoardGameGeek needs a connection. Games you own or have played can still be logged.</p>
          ) : search.phase === "idle" || search.query !== cleaned ? (
            <button type="button" className="secondary-button plays-bgg-search" onClick={() => void runSearch(query)}>
              Search BoardGameGeek for “{cleaned}”
            </button>
          ) : null}

          <p role="status" className="plays-bgg-status">{online && search.query === cleaned ? status : ""}</p>

          {search.phase === "error" && search.query === cleaned && (
            <RetryNotice message={search.error} busy={false} onRetry={() => void runSearch(search.query)} />
          )}

          {current && search.results.length > 0 && (
            <ul className="plays-game-picker plays-bgg-results" aria-label={`BoardGameGeek results for ${search.query}`}>
              {search.results.map(result => {
                const edition = describeEdition(result)
                const busy = opening === result.bgg_id
                const expansion = result.item_type === "boardgameexpansion"
                return (
                  <li key={result.bgg_id}>
                    <button
                      type="button"
                      disabled={opening !== null || expansion}
                      aria-busy={busy}
                      aria-label={expansion
                        ? `${edition}. Expansions can't be logged on their own yet.`
                        : `${busy ? "Opening" : "Log a play"}: ${edition}`}
                      onClick={() => void chooseResult(result)}
                    >
                      <span className="plays-bgg-title">
                        <strong>{result.name}</strong>
                        <span>{[result.year_published, result.item_type === "boardgameexpansion" ? "Expansion" : null].filter(Boolean).join(" · ") || "Year unknown"}</span>
                      </span>
                      <span className="plays-picker-tag">{busy ? "Opening…" : expansion ? "Not loggable" : result.owned ? "Owned" : "Log"}</span>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
          {openError && <p className="error-message" role="alert">{openError}</p>}
        </section>
      )}
    </section>
  )
}

export default LogPlayChooser
