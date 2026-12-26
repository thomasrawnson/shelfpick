import { useEffect, useState } from "react"

import { getGames, type Game, type PickerMatch } from "../../api/client"
import { candidateFacts } from "../../game-night-candidate"
import { handPickedMatches, toggleVoteGame, votableGames, VOTE_LIST_MAX, VOTE_LIST_MIN } from "../../game-night-list"
import LoadingMessage from "../ui/LoadingMessage"
import RetryNotice from "../ui/RetryNotice"

type Props = {
  initialGameIds: number[]
  voteOpen: boolean
  onBack: () => void
  onDone: (matches: PickerMatch[]) => void
}

// Hand-pick the games the group votes on, instead of the suggested shortlist.
function VoteGamesStep({ initialGameIds, voteOpen, onBack, onDone }: Props) {
  const [games, setGames] = useState<Game[]>([])
  const [chosenIds, setChosenIds] = useState(initialGameIds)
  const [search, setSearch] = useState("")
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let active = true
    getGames()
      .then((result) => { if (active) { setGames(votableGames(result)); setError("") } })
      .catch((err) => { if (active) setError(err instanceof Error ? err.message : "Couldn't load your games.") })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [attempt])

  const query = search.trim().toLowerCase()
  const visible = query ? games.filter((game) => game.name.toLowerCase().includes(query)) : games
  const chosen = handPickedMatches(games, chosenIds)
  const full = chosenIds.length >= VOTE_LIST_MAX

  return (
    <section className="screen picker-selection-screen vote-games-screen">
      <button type="button" className="collection-back" onClick={onBack}>← Back</button>

      <header>
        <h1>Choose the games</h1>
        <p className="subtitle">Pick {VOTE_LIST_MIN} to {VOTE_LIST_MAX} games for the group to vote on.</p>
      </header>

      <label className="picker-search-label">
        <span className="sr-only">Search your games</span>
        <input
          type="search"
          className="player-picker-search"
          placeholder="Search your games..."
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </label>

      {error && <RetryNotice message={error} busy={loading} onRetry={() => { setLoading(true); setAttempt((current) => current + 1) }} />}

      <div className="picker-selection-list">
        {loading && games.length === 0 ? (
          <p className="picker-selection-empty"><LoadingMessage messages={["Looking along your shelf..."]} /></p>
        ) : visible.map((game) => {
          const selected = chosenIds.includes(game.bgg_id)
          const facts = candidateFacts(game)
          return (
            <button
              key={game.bgg_id}
              type="button"
              className={selected ? "picker-selection-row selected" : "picker-selection-row"}
              aria-pressed={selected}
              disabled={full && !selected}
              onClick={() => setChosenIds((current) => toggleVoteGame(current, game.bgg_id))}
            >
              <span className="vote-games-text">
                <strong>{game.name}</strong>
                {facts && <small>{facts}</small>}
              </span>
              <span className={selected ? "picker-selection-check selected" : "picker-selection-check"} aria-hidden="true">
                {selected ? "✓" : ""}
              </span>
            </button>
          )
        })}
        {!loading && !error && visible.length === 0 && (
          <p className="picker-selection-empty">
            {games.length === 0 ? "Add games to your shelf to choose them here." : "No games match that search."}
          </p>
        )}
      </div>

      <div className="picker-selection-footer vote-games-footer">
        <span role="status">
          {chosen.length === 0 ? "No games chosen yet" : `${chosen.length} of ${VOTE_LIST_MAX}: ${chosen.map((match) => match.game.name).join(", ")}`}
        </span>
        {voteOpen && <span>Changing the list ends the vote that’s open now.</span>}
        <button type="button" className="primary-button" disabled={chosen.length < VOTE_LIST_MIN} onClick={() => onDone(chosen)}>
          {chosen.length < VOTE_LIST_MIN ? `Choose at least ${VOTE_LIST_MIN} games` : `Use these ${chosen.length} games`}
        </button>
      </div>
    </section>
  )
}

export default VoteGamesStep
