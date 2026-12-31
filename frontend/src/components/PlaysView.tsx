import { useCallback, useEffect, useId, useMemo, useRef, useState, type PointerEvent } from "react"

import {
  getGames,
  getPlays,
  SAVED_PLAYS,
  type Game,
} from "../api/client"
import {
  feedGames,
  feedPlayers,
  filterFeed,
  groupFeed,
  monthSummary,
  NO_FILTERS,
  playSummary,
  winnersLabel,
  feedEntries,
  loggableGames,
  sortFeed,
  type DateRange,
  type FeedEntry,
  type FeedFilters,
  type FeedMonth,
} from "../plays-feed"
import { rematchPrefill, type PlayPrefill } from "../play-results"
import { plural } from "../year-recap"
import { useStaleSince } from "../offline/cache"
import { useOnline } from "../offline/connectivity"
import { usePlaySync } from "../offline/play-sync-context"
import { queuedGamePlay } from "../offline/queued-plays"
import PlayLogForm from "./collection/PlayLogForm"
import LogPlayChooser from "./LogPlayChooser"
import PlayPeopleLine from "./PlayPeopleLine"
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

const fullDateFormat = new Intl.DateTimeFormat(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric" })

const RANGES: Array<{ value: DateRange; label: string }> = [
  { value: "all", label: "All time" },
  { value: "30d", label: "30 days" },
  { value: "year", label: "This year" },
]

// Keep filtering and counts over the whole history, but mount rows only as they approach the viewport.
const ROW_BATCH = 40
const PLAYS_COPY = ["plays"]

// The first rows of the grouped feed. Totals stay those of the whole month, whatever is mounted.
function firstRows(months: FeedMonth[], limit: number): FeedMonth[] {
  const shown: FeedMonth[] = []
  let left = limit
  for (const month of months) {
    if (left <= 0) break
    const days: FeedMonth["days"] = []
    for (const day of month.days) {
      if (left <= 0) break
      days.push(left >= day.entries.length ? day : { ...day, entries: day.entries.slice(0, left) })
      left -= day.entries.length
    }
    shown.push({ ...month, days })
  }
  return shown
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
    const shelf = getGames().then(games => games.filter(game => game.owned))
    const history = getPlays(page => {
      void shelf.then(owned => {
        if (!active) return
        setGames(owned)
        // A refresh must not replace an already complete list with the first page.
        setEntries(current => current.length ? current : feedEntries(owned, page))
      }, () => { /* The combined request reports failures below. */ })
    })
    void Promise.all([shelf, history]).then(([owned, plays]) => {
      if (!active) return
      setGames(owned)
      setEntries(feedEntries(owned, plays))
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
  const [rowLimit, setRowLimit] = useState(ROW_BATCH)
  const months = useMemo(() => groupFeed(visible), [visible])
  const groups = useMemo(() => firstRows(months, rowLimit), [months, rowLimit])
  const dayCounts = useMemo(() => new Map(months.flatMap(month => month.days.map(day => [day.key, day.entries.length]))), [months])
  const more = useRef<HTMLButtonElement>(null)
  const hasMore = visible.length > rowLimit && screen.kind !== "choose"
  useEffect(() => {
    if (!hasMore || !more.current || typeof IntersectionObserver === "undefined") return
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) setRowLimit(limit => limit + ROW_BATCH)
    }, { rootMargin: "800px 0px" })
    observer.observe(more.current)
    return () => observer.disconnect()
  }, [hasMore, rowLimit])

  const preview = loading && serverEntries.length > 0

  // Totals only show once they are known to be whole: not while the first page or a failed load is on screen,
  // and not for the month where the offline copy stops.
  const stale = useStaleSince(PLAYS_COPY) !== null
  const oldest = serverEntries.at(-1)
  const cutMonth = stale && serverEntries.length >= SAVED_PLAYS && oldest ? groupFeed([oldest])[0].key : null
  const historyComplete = !loading && !error

  // Touching anywhere else in the list closes a swiped row, so one shows Log again at a time.
  const touched = useRef<Element | null>(null)
  function onTouchRow(event: PointerEvent<HTMLElement>) {
    const row = (event.target as Element).closest(".plays-swipe")
    if (row !== touched.current) touched.current?.scrollTo({ left: 0, behavior: "smooth" })
    touched.current = row
  }

  function logAgain({ game, play }: FeedEntry) {
    setScreen({ kind: "log", game, prefill: rematchPrefill(play), key: Date.now() })
  }

  async function afterSave() {
    setScreen({ kind: "list" })
    setEntries([])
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
  const shownCount = visible.length === entries.length ? `${entries.length}` : `${visible.length} of ${entries.length}`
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
          initialDifficulty={screen.prefill?.difficulty}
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
          onLogAgain={() => logAgain(screen.entry)}
        />
      )}
      <header className="tab-action-header">
        <div className="shelf-heading">
          <h1>Plays</h1>
          {preview && <p className="plays-count" role="status">Loading history…</p>}
          {!loading && !error && entries.length > 0 && (
            <>
              <p className="plays-count" aria-hidden="true">{shownCount}</p>
              <p className="sr-only" aria-live="polite">{shownCount} {entries.length === 1 ? "play" : "plays"}</p>
            </>
          )}
        </div>
        <button type="button" className="text-action tab-header-action" onClick={() => setScreen({ kind: "choose" })}>
          <SettingsIcon name="plus" /> Log play
        </button>
      </header>

      <SavedCopyNotice names={["games", "plays"]} what="your plays" />

      {loading && !preview && <Skeleton rows={4} label="Loading your plays" />}

      {!loading && error && (
        <div className="plays-state" role="alert">
          <p>{serverEntries.length ? "Couldn’t load the full history. Showing available plays." : error}</p>
          <button type="button" className="secondary-button" onClick={() => { setError(""); setLoading(true); setReloadKey(current => current + 1) }}>Retry</button>
        </div>
      )}

      {!loading && !error && entries.length === 0 && (
        <div className="plays-state">
          <strong>No plays yet</strong>
          <p>Record your first play and it will show up here, ready for a rematch.</p>
        </div>
      )}

      {(serverEntries.length > 0 || (!loading && !error && entries.length > 0)) && (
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

          {!preview && !error && visible.length === 0 && (
            <div className="plays-state">
              <strong>No plays match</strong>
            </div>
          )}

          <div onPointerDown={onTouchRow}>
            {groups.map(month => {
              const whole = historyComplete && month.key !== cutMonth
              return (
                <section key={month.key} className="plays-month" aria-label={month.label}>
                  <h2>{month.label}</h2>
                  {/* The line keeps its height while the history loads, so rows don't move when it fills in. */}
                  <p className="plays-month-summary">{whole ? monthSummary(month) : "\u00a0"}</p>
                  {month.days.map(day => (
                    <div key={day.key} className="plays-day">
                      <div className="plays-day-head">
                        <h3 id={`plays-day-${day.key}`}>{day.label}</h3>
                        {whole && <span>{plural(dayCounts.get(day.key) ?? day.entries.length, "play")}</span>}
                      </div>
                      <ul aria-labelledby={`plays-day-${day.key}`}>
                        {day.entries.map(entry => {
                          const { game, play } = entry
                          return (
                            <li key={play.id} className={`plays-card${play.pending ? " has-pending" : ""}`}>
                              {/* Swiping left scrolls the row to its action; the keyboard and VoiceOver reach the same button. */}
                              <div className="plays-swipe">
                                <div className="plays-row">
                                  <button type="button" className="plays-cover" onClick={() => onOpenGame(game.bgg_id)} aria-label={`Open ${game.name}`}>
                                    <ResilientGameArtwork src={game.thumbnail_url ?? game.image_url} alt="" gameName={game.name} />
                                  </button>
                                  <div className="plays-text">
                                    <button type="button" className="plays-card-main" onClick={() => setScreen({ kind: "edit", entry })}>
                                      <strong>{game.name}</strong>
                                      <span className="sr-only">. {fullDateFormat.format(new Date(play.played_at))}. </span>
                                      <span className="plays-facts">
                                        {playSummary(play)}
                                        {!entry.onShelf && <> · <span className="plays-not-owned">Not owned</span></>}
                                      </span>
                                      <span className="sr-only">. {winnersLabel(play) ?? "No result logged"}. Edit play</span>
                                    </button>
                                    <PlayPeopleLine play={play} gameName={game.name} />
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  className="plays-log-again"
                                  onClick={() => logAgain(entry)}
                                  onBlur={event => event.currentTarget.parentElement?.scrollTo({ left: 0 })}
                                  aria-label={`Log again: ${game.name}`}
                                >
                                  Log again
                                </button>
                              </div>
                              <PendingPlayControls play={play} withDelete onChanged={() => setReloadKey(current => current + 1)} />
                            </li>
                          )
                        })}
                      </ul>
                    </div>
                  ))}
                </section>
              )
            })}
          </div>
          {hasMore && (
            <button type="button" className="text-action" ref={more} onClick={() => setRowLimit(limit => limit + ROW_BATCH)}>
              Show more plays
            </button>
          )}
        </>
      )}
    </section>
  )
}

export default PlaysView
