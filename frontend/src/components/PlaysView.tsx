import { useCallback, useEffect, useId, useMemo, useState } from "react"
import { Link } from "react-router-dom"

import {
  getGames,
  getPlays,
  type Game,
} from "../api/client"
import {
  feedGames,
  feedPlayers,
  filterFeed,
  groupFeedByMonth,
  NO_FILTERS,
  playSummary,
  playRowMeta,
  winnersLabel,
  feedEntries,
  loggableGames,
  sortFeed,
  type DateRange,
  type FeedEntry,
  type FeedFilters,
} from "../plays-feed"
import { rematchPrefill, type PlayPrefill } from "../play-results"
import { playerStatsLabel, savedPlayerId } from "../insights-format"
import { FROM_APP, playerPath } from "../routes"
import { useOnline } from "../offline/connectivity"
import { usePlaySync } from "../offline/play-sync-context"
import { queuedGamePlay } from "../offline/queued-plays"
import PlayLogForm from "./collection/PlayLogForm"
import LogPlayChooser from "./LogPlayChooser"
import PendingPlayControls from "./offline/PendingPlayControls"
import SavedCopyNotice from "./offline/SavedCopyNotice"
import ResilientGameArtwork from "./ResilientGameArtwork"
import SettingsIcon from "./ui/SettingsIcon"
import ChoiceGroup from "./ui/ChoiceGroup"
import PullIndicator from "./ui/PullIndicator"
import Skeleton from "./ui/Skeleton"
import { usePullToRefresh } from "../use-pull-to-refresh"

type Props = {
  onOpenGame: (bggId: number) => void
}

type Screen =
  | { kind: "list" }
  | { kind: "choose" }
  | { kind: "log"; game: Game; prefill: PlayPrefill | null; key: number }
  | { kind: "edit"; entry: FeedEntry }

const RANGES: Array<{ value: DateRange; label: string }> = [
  { value: "all", label: "All time" },
  { value: "30d", label: "30 days" },
  { value: "year", label: "This year" },
]

// Every play on the account, newest first, paired with its game.
async function loadFeed(): Promise<{ games: Game[]; entries: FeedEntry[] }> {
  const [games, plays] = await Promise.all([getGames(), getPlays()])
  const owned = games.filter(game => game.owned)
  return { games: owned, entries: feedEntries(owned, plays) }
}

function PlaysView({ onOpenGame }: Props) {
  const online = useOnline()
  const [screen, setScreen] = useState<Screen>({ kind: "list" })
  const [games, setGames] = useState<Game[]>([])
  const [serverEntries, setEntries] = useState<FeedEntry[]>([])
  const { items: queued, syncedVersion } = usePlaySync()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const filterPanelId = useId()
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [filters, setFilters] = useState<FeedFilters>(NO_FILTERS)
  // Games opened from BoardGameGeek this session, so plays queued offline still have a name.
  const [opened, setOpened] = useState<Game[]>([])

  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let active = true
    void loadFeed().then(feed => {
      if (!active) return
      setGames(feed.games)
      setEntries(feed.entries)
      setError("")
    }).catch(() => {
      if (active) setError("Couldn't load your plays.")
    }).finally(() => {
      if (active) setLoading(false)
    })
    return () => { active = false }
  }, [reloadKey, syncedVersion])

  // Plays logged on this device count here straight away, labelled pending until they sync.
  const entries = useMemo(() => {
    const known = new Map<number, Game>()
    for (const game of opened) known.set(game.bgg_id, game)
    for (const { game } of serverEntries) known.set(game.bgg_id, game)
    for (const game of games) known.set(game.bgg_id, game)
    const pending: FeedEntry[] = queued.flatMap(item => {
      const game = known.get(item.payload.bgg_id)
      return game ? [{ game, play: queuedGamePlay(item), onShelf: game.owned }] : []
    })
    return pending.length === 0 ? serverEntries : sortFeed([...pending, ...serverEntries])
  }, [queued, games, serverEntries, opened])

  // Reloads in place; the pull indicator stays up briefly so the refresh is visible.
  const refresh = useCallback(() => {
    setReloadKey(current => current + 1)
    return new Promise<void>(resolve => setTimeout(resolve, 600))
  }, [])

  const pull = usePullToRefresh(refresh, screen.kind === "list")

  const visible = useMemo(() => filterFeed(entries, filters), [entries, filters])
  const groups = useMemo(() => groupFeedByMonth(visible), [visible])

  async function afterSave() {
    setScreen({ kind: "list" })
    setLoading(true)
    setReloadKey(current => current + 1)
  }

  function logGame(game: Game) {
    if (!game.owned) setOpened(current => [game, ...current.filter(item => item.bgg_id !== game.bgg_id)])
    setScreen({ kind: "log", game, prefill: null, key: Date.now() })
  }

  if (screen.kind === "choose") {
    return (
      <LogPlayChooser
        known={loggableGames(games, entries)}
        online={online}
        onBack={() => setScreen({ kind: "list" })}
        onChoose={logGame}
      />
    )
  }

  const activeGame = filters.bggId === null
    ? null
    : entries.find(entry => entry.game.bgg_id === filters.bggId)?.game.name ?? "Selected game"
  const activeFilters = [activeGame, filters.player].filter(Boolean).join(" · ")
  const hasFilters = Boolean(activeFilters) || filters.range !== "all"

  return (
    <section className="screen tab-screen plays-screen">
      <PullIndicator {...pull} />
      {screen.kind === "log" && (
        <PlayLogForm
          key={screen.key}
          game={screen.game}
          initialPlayerNames={screen.prefill?.names}
          initialTeams={screen.prefill?.teams}
          initialOutcomeType={screen.prefill?.outcomeType}
          initialLocation={screen.prefill?.location}
          onClose={() => setScreen({ kind: "list" })}
          onSaved={async () => { setReloadKey(current => current + 1) }}
          onAddedToOwned={() => setReloadKey(current => current + 1)}
          onDone={() => setScreen({ kind: "list" })}
        />
      )}
      {screen.kind === "edit" && (
        <PlayLogForm
          game={screen.entry.game}
          editingPlay={screen.entry.play}
          onClose={() => setScreen({ kind: "list" })}
          onSaved={afterSave}
        />
      )}
      <header className="tab-action-header">
        <div className="shelf-heading">
          <h1>Plays</h1>
          {!loading && !error && entries.length > 0 && (
            <p className="plays-count" aria-live="polite">
              {visible.length}{visible.length !== entries.length && ` of ${entries.length}`} {entries.length === 1 ? "play" : "plays"}
            </p>
          )}
        </div>
        <button type="button" className="text-action tab-header-action" onClick={() => setScreen({ kind: "choose" })}>
          <SettingsIcon name="plus" /> Log play
        </button>
      </header>

      <SavedCopyNotice names={["games", "plays"]} what="your plays" />

      {loading && <Skeleton rows={4} label="Loading your plays" />}

      {!loading && error && (
        <div className="plays-state" role="alert">
          <p>{error}</p>
          <button type="button" className="secondary-button" onClick={() => { setLoading(true); setReloadKey(current => current + 1) }}>Retry</button>
        </div>
      )}

      {!loading && !error && entries.length === 0 && (
        <div className="plays-state">
          <strong>No plays yet</strong>
          <p>Record your first play and it will show up here, ready for a rematch.</p>
        </div>
      )}

      {!loading && !error && entries.length > 0 && (
        <>
          {/* Period and filters share one row under the title; the filter fields open beneath it. */}
          <div className="plays-filter-row">
            <ChoiceGroup
              variant="tabs"
              value={filters.range}
              ariaLabel="Date range"
              options={RANGES}
              onChange={range => setFilters(current => ({ ...current, range }))}
            />
            <button
              type="button"
              className="plays-filter-button"
              aria-expanded={filtersOpen}
              aria-controls={filterPanelId}
              onClick={() => setFiltersOpen(open => !open)}
            >
              <SettingsIcon name="sliders" /> Filters
            </button>
          </div>
          <div id={filterPanelId} className="plays-filters" role="group" aria-label="Filter plays" hidden={!filtersOpen}>
            <div className="select-field">
              <select
                aria-label="Game"
                value={filters.bggId ?? ""}
                onChange={event => setFilters(current => ({ ...current, bggId: event.target.value ? Number(event.target.value) : null }))}
              >
                <option value="">All games</option>
                {feedGames(entries).map(game => <option key={game.bgg_id} value={game.bgg_id}>{game.name}</option>)}
              </select>
            </div>
            <div className="select-field">
              <select
                aria-label="Player"
                value={filters.player ?? ""}
                onChange={event => setFilters(current => ({ ...current, player: event.target.value || null }))}
              >
                <option value="">All players</option>
                {feedPlayers(entries).map(name => <option key={name} value={name}>{name}</option>)}
              </select>
            </div>
          </div>
          {hasFilters && (
            <div className="plays-filter-state">
              {activeFilters && <span>{activeFilters}</span>}
              <button type="button" className="text-action" onClick={() => setFilters(NO_FILTERS)}>Clear filters</button>
            </div>
          )}

          {visible.length === 0 && (
            <div className="plays-state">
              <strong>No plays match</strong>
            </div>
          )}

          {groups.map(group => (
            <section key={group.key} className="plays-month" aria-label={group.label}>
              <h2>{group.label}</h2>
              <ul>
                {group.entries.map(entry => {
                  const { game, play } = entry
                  const playedAt = new Date(play.played_at)
                  const fullDate = playedAt.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric" })
                  const outcome = winnersLabel(play)
                  const won = outcome?.startsWith("Won")
                  const result = (
                    <span className={won ? "plays-result is-win" : "plays-result"}>
                      {won && <SettingsIcon name="trophy" />}
                      {outcome ?? "No result logged"}
                    </span>
                  )
                  return (
                    <li key={play.id} className={`plays-card${play.pending ? " has-pending" : ""}`}>
                      {/* The month heading gives the month; the column shows the day and reads the full date. */}
                      <time className="plays-day" dateTime={play.played_at}>
                        <span aria-hidden="true">{playedAt.getDate()}</span>
                        <span className="sr-only">{fullDate}</span>
                      </time>
                      <button type="button" className="plays-cover" onClick={() => onOpenGame(game.bgg_id)} aria-label={`Open ${game.name}`}>
                        <ResilientGameArtwork src={game.thumbnail_url ?? game.image_url} alt="" gameName={game.name} />
                      </button>
                      <button type="button" className="plays-card-main" onClick={() => setScreen({ kind: "edit", entry })} aria-label={`${game.name}${entry.onShelf ? "" : ", not owned"}. ${playRowMeta(play, fullDate)}. Edit play`}>
                        <strong>{game.name}</strong>
                        <span className="plays-facts">{playSummary(play)}</span>
                        {result}
                        {!entry.onShelf && <span className="plays-not-owned" aria-hidden="true">Not owned</span>}
                      </button>
                      <button type="button" className="plays-rematch" onClick={() => setScreen({ kind: "log", game, prefill: rematchPrefill(play), key: Date.now() })} aria-label={`Rematch ${game.name}`}>
                        <SettingsIcon name="sync" />
                      </button>
                      {play.participants.some(participant => savedPlayerId(participant) !== null) && (
                        <ul className="plays-card-players" aria-label={`Players in this ${game.name} play`}>
                          {play.participants.map(participant => {
                            const playerId = savedPlayerId(participant)
                            if (playerId === null) return null
                            return (
                              <li key={participant.id}>
                                <Link className="plays-player-link" to={playerPath(playerId)} state={FROM_APP} aria-label={playerStatsLabel(participant.name)}>
                                  {participant.name}
                                </Link>
                              </li>
                            )
                          })}
                        </ul>
                      )}
                      <PendingPlayControls play={play} withDelete onChanged={() => setReloadKey(current => current + 1)} />
                    </li>
                  )
                })}
              </ul>
            </section>
          ))}
        </>
      )}
    </section>
  )
}

export default PlaysView
