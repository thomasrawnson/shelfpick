import SettingsIcon from "./ui/SettingsIcon"
import RetryNotice from "./ui/RetryNotice"
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from "react"

import AddGameSearch
  from "./collection/AddGameSearch"

import {
  addGameToCollection,
  getCollectionStats,
  getGameHistory,
  getGames,
  getKnownGame,
  removeFromCollection,
  type CollectionGameStats,
  type Game,
  type GameHistory,
  type Removal,
} from "../api/client"

import CollectionFilters, {
  type PlayFilter,
  type SortOption,
} from "./collection/CollectionFilters"

import CollectionGameList, {
  type ShelfLayout,
} from "./collection/CollectionGameList"

import GameDetail
  from "./collection/GameDetail"

import WishlistView
  from "./WishlistView"

import RankGamesView
  from "./RankGamesView"

import ChoiceGroup
  from "./ui/ChoiceGroup"
import { mergeGameIntoCollection } from "../collection-state"
import PullIndicator from "./ui/PullIndicator"
import Skeleton from "./ui/Skeleton"
import { usePullToRefresh } from "../use-pull-to-refresh"
import { useOnline } from "../offline/connectivity"
import { usePlaySync } from "../offline/play-sync-context"
import NotSavedYet from "./offline/NotSavedYet"
import SavedCopyNotice from "./offline/SavedCopyNotice"
import BggAttribution from "./ui/BggAttribution"
import { readShelfLayout, saveShelfLayout } from "../shelf-layout"

export type CollectionSection =
  | "owned"
  | "wishlist"
  | "ranking"

export type CollectionScrollPositions =
  Record<CollectionSection, number>

export type CollectionUiState = {
  section: CollectionSection
  search: string
  sort: SortOption
  playFilter: PlayFilter
}

type Props = {
  uiState: CollectionUiState
  onUiStateChange: Dispatch<
    SetStateAction<CollectionUiState>
  >
  scrollContainerRef:
    RefObject<HTMLElement | null>
  scrollPositionsRef:
    RefObject<CollectionScrollPositions>
  gameBggId:
    number | null
  wishlistGameBggId:
    number | null
  onOpenGame: (
    bggId: number,
  ) => void
  onCloseGame:
    () => void
  onGameUnavailable:
    () => void
  onOpenWishlistGame: (
    bggId: number,
  ) => void
  onCloseWishlistGame:
    () => void
  onWishlistGameUnavailable:
    () => void
  onWishlistGameConverted: (
    bggId: number,
  ) => void
  onSectionChange: (
    section: CollectionSection,
  ) => void
  onBrowseDiscover: () => void
}


function CollectionView({
  uiState,
  onUiStateChange,
  scrollContainerRef,
  scrollPositionsRef,
  gameBggId,
  wishlistGameBggId,
  onOpenGame,
  onCloseGame,
  onGameUnavailable,
  onOpenWishlistGame,
  onCloseWishlistGame,
  onWishlistGameUnavailable,
  onWishlistGameConverted,
  onSectionChange,
  onBrowseDiscover,
}: Props) {
  const online = useOnline()
  const [layout, setLayout] = useState<ShelfLayout>(readShelfLayout)

  const {
    section,
    search,
    sort,
    playFilter,
  } = uiState

  const [
    games,
    setGames,
  ] = useState<Game[]>([])

  const [
    collectionStats,
    setCollectionStats,
  ] = useState<
    CollectionGameStats[]
  >([])

  const [
    gameHistory,
    setGameHistory,
  ] = useState<
    GameHistory | null
  >(null)

  const [
    historyLoading,
    setHistoryLoading,
  ] = useState(true)

  const [
    loading,
    setLoading,
  ] = useState(true)

  const [
    error,
    setError,
  ] = useState("")

  const [
    addingGame,
    setAddingGame,
  ] = useState(false)

  const addGameButtonRef =
    useRef<HTMLButtonElement>(null)

  const pendingScrollRestore =
    useRef(true)

  const previousSection =
    useRef(section)

  const previousGameBggId =
    useRef(gameBggId)

  const previousWishlistGameBggId =
    useRef(wishlistGameBggId)

  // A game opened from Plays that isn't owned (or was just removed) still has a
  // detail page: its plays, and Add to Owned.
  const [
    offShelfGame,
    setOffShelfGame,
  ] = useState<Game | null>(null)

  const selectedGame =
    gameBggId === null
      ? null
      : games.find(
          (game) =>
            game.bgg_id
            === gameBggId,
        ) ?? (
          offShelfGame?.bgg_id === gameBggId
            ? offShelfGame
            : null
        )

  const selectedGameHistory =
    selectedGame
    && gameHistory?.bgg_id
      === selectedGame.bgg_id
      ? gameHistory
      : null

  const selectedGameHistoryLoading =
    historyLoading
    || (
      gameHistory !== null
      && selectedGameHistory === null
    )


  useLayoutEffect(() => {
    if (
      previousSection.current
      === section
    ) {
      return
    }

    previousSection.current = section
    pendingScrollRestore.current = true
  }, [section])


  useLayoutEffect(() => {
    if (
      previousGameBggId.current
      !== null
      && gameBggId === null
    ) {
      pendingScrollRestore.current = true
    }

    previousGameBggId.current =
      gameBggId
  }, [gameBggId])

  useLayoutEffect(() => {
    if (
      previousWishlistGameBggId.current
      !== null
      && wishlistGameBggId === null
    ) {
      pendingScrollRestore.current = true
    }

    previousWishlistGameBggId.current =
      wishlistGameBggId
  }, [wishlistGameBggId])

  const saveScrollPosition =
    useCallback(() => {
      const scrollContainer =
        scrollContainerRef.current

      if (scrollContainer) {
        scrollPositionsRef.current[
          section
        ] = scrollContainer.scrollTop
      }
    }, [
      scrollContainerRef,
      scrollPositionsRef,
      section,
    ])

  const handleCollectionScroll =
    useCallback(() => {
      if (pendingScrollRestore.current) {
        return
      }

      saveScrollPosition()
    }, [saveScrollPosition])

  const restoreScrollPosition =
    useCallback((
      targetSection: CollectionSection,
      force = false,
    ) => {
      if (
        (!pendingScrollRestore.current
          && !force)
        || section !== targetSection
      ) {
        return
      }

      const scrollContainer =
        scrollContainerRef.current

      if (!scrollContainer) {
        return
      }

      scrollContainer.scrollTo({
        top:
          scrollPositionsRef.current[
            targetSection
          ],
        behavior: "instant",
      })

      pendingScrollRestore.current =
        false
    }, [
      scrollContainerRef,
      scrollPositionsRef,
      section,
    ])

  const restoreWishlistScroll =
    useCallback(() => {
      restoreScrollPosition(
        "wishlist",
        true,
      )
    }, [restoreScrollPosition])

  function changeSection(
    nextSection: CollectionSection,
  ) {
    if (nextSection === section) {
      return
    }

    saveScrollPosition()
    pendingScrollRestore.current = true

    onUiStateChange(
      (current) => ({
        ...current,
        section: nextSection,
      }),
    )

    onSectionChange(nextSection)
  }

  const sectionTabs = (
    <ChoiceGroup
      value={section}
      variant="tabs"
      ariaLabel="Collection section"
      className="shelf-sections"
      options={[
        { value: "owned", label: "Owned" },
        { value: "wishlist", label: "Want to Play" },
        { value: "ranking", label: "Ranking" },
      ]}
      onChange={
        changeSection
      }
    />
  )


  const [reloadKey, setReloadKey] = useState(0)
  // Bumps when plays logged offline reach the server, so counts and history are refreshed.
  const { syncedVersion } = usePlaySync()
  function retryCollection() { setLoading(true); setReloadKey(current => current + 1) }
  const pull = usePullToRefresh(() => { setReloadKey(current => current + 1) }, section === "owned" && !selectedGame)
  useEffect(() => {
    let active = true
    async function loadGames() {
      try {
        const [
          gamesResult,
          statsResult,
        ] = await Promise.all([
          getGames(),
          getCollectionStats(),
        ])

        if (!active) return
        setError("")
        setGames(
          gamesResult.filter(
            (game) =>
              game.owned,
          ),
        )

        setCollectionStats(
          statsResult,
        )
      } catch (err) {
        console.error(err)

        if (active) setError(err instanceof Error ? err.message : "Couldn't load your collection.")
      } finally {
        if (active) setLoading(false)
      }
    }

    void loadGames()
    return () => { active = false }
  }, [reloadKey, syncedVersion])


  useLayoutEffect(() => {
    if (
      selectedGame
      || wishlistGameBggId !== null
    ) {
      return
    }

    const scrollContainer =
      scrollContainerRef.current

    if (!scrollContainer) {
      return
    }

    scrollContainer.addEventListener(
      "scroll",
      handleCollectionScroll,
      { passive: true },
    )

    return () => {
      scrollContainer.removeEventListener(
        "scroll",
        handleCollectionScroll,
      )
    }
  }, [
    handleCollectionScroll,
    scrollContainerRef,
    selectedGame,
    wishlistGameBggId,
  ])


  useLayoutEffect(() => {
    if (
      !selectedGame
      && wishlistGameBggId === null
    ) {
      return
    }

    scrollContainerRef.current?.scrollTo({
      top: 0,
      behavior: "instant",
    })
  }, [
    scrollContainerRef,
    selectedGame,
    wishlistGameBggId,
  ])


  useEffect(() => {
    if (
      gameBggId === null
      || loading
      || error
      || selectedGame
    ) {
      return
    }

    // Not on the shelf: open it if the account has played it, otherwise leave.
    let active = true
    getKnownGame(gameBggId)
      .then((game) => {
        if (!active) return
        if (game) setOffShelfGame(game)
        else onGameUnavailable()
      })
      .catch((err) => {
        if (!active) return
        console.error(err)
        onGameUnavailable()
      })

    return () => { active = false }
  }, [
    gameBggId,
    loading,
    error,
    onGameUnavailable,
    selectedGame,
  ])


  async function refreshHistory(
    game: Game,
  ) {
    try {
      const history =
        await getGameHistory(
          game.bgg_id,
        )

      setGameHistory(
        history,
      )

      if (game.owned) setCollectionStats(
        (current) => {
          const updated = {
            bgg_id:
              game.bgg_id,
            play_count:
              history.play_count,
            last_played_at:
              history.last_played_at,
          }

          const exists =
            current.some(
              (stats) =>
                stats.bgg_id
                === game.bgg_id,
            )

          if (!exists) {
            return [
              ...current,
              updated,
            ]
          }

          return current.map(
            (stats) =>
              stats.bgg_id
              === game.bgg_id
                ? updated
                : stats,
          )
        },
      )
    } catch (err) {
      console.error(err)

      setGameHistory(null)
    } finally {
      setHistoryLoading(false)
    }
  }


  useEffect(() => {
    if (!selectedGame) {
      return
    }

    let active = true

    getGameHistory(
      selectedGame.bgg_id,
    )
      .then((history) => {
        if (!active) {
          return
        }

        setGameHistory(history)

        if (selectedGame.owned) setCollectionStats(
          (current) => {
            const updated = {
              bgg_id:
                selectedGame.bgg_id,
              play_count:
                history.play_count,
              last_played_at:
                history.last_played_at,
            }

            const exists =
              current.some(
                (stats) =>
                  stats.bgg_id
                  === selectedGame.bgg_id,
              )

            if (!exists) {
              return [
                ...current,
                updated,
              ]
            }

            return current.map(
              (stats) =>
                stats.bgg_id
                === selectedGame.bgg_id
                  ? updated
                  : stats,
            )
          },
        )
      })
      .catch((err) => {
        if (!active) {
          return
        }

        console.error(err)
        setGameHistory(null)
      })
      .finally(() => {
        if (active) {
          setHistoryLoading(false)
        }
      })

    return () => {
      active = false
    }
  }, [
    selectedGame,
    syncedVersion,
  ])


  const statsByGame =
    useMemo(
      () =>
        new Map(
          collectionStats.map(
            (stats) => [
              stats.bgg_id,
              stats,
            ],
          ),
        ),
      [
        collectionStats,
      ],
    )


  const filteredGames =
    useMemo(() => {
      const query =
        search
          .trim()
          .toLowerCase()

      const results =
        games.filter(
          (game) => {
            const stats =
              statsByGame.get(
                game.bgg_id,
              )

            const playCount = stats?.play_count

            if (
              playFilter
                === "played"
              && !(playCount && playCount > 0)
            ) {
              return false
            }

            if (
              playFilter
                === "never"
              && playCount !== 0
            ) {
              return false
            }

            if (!query) {
              return true
            }

            return [
              game.name,
              ...game.categories,
              ...game.mechanics,
            ]
              .join(" ")
              .toLowerCase()
              .includes(
                query,
              )
          },
        )

      return [
        ...results,
      ].sort(
        (a, b) => {
          const aStats =
            statsByGame.get(
              a.bgg_id,
            )

          const bStats =
            statsByGame.get(
              b.bgg_id,
            )

          if (
            sort
            === "recent"
          ) {
            const aDate =
              aStats
                ?.last_played_at
                ? new Date(
                    aStats
                      .last_played_at,
                  ).getTime()
                : 0

            const bDate =
              bStats
                ?.last_played_at
                ? new Date(
                    bStats
                      .last_played_at,
                  ).getTime()
                : 0

            return (
              bDate - aDate
            )
          }

          if (
            sort
            === "most-played"
          ) {
            return (
              (
                bStats
                  ?.play_count
                ?? 0
              )
              -
              (
                aStats
                  ?.play_count
                ?? 0
              )
            )
          }

          if (
            sort
            === "rating"
          ) {
            return (
              (
                b.rating
                ?? -1
              )
              -
              (
                a.rating
                ?? -1
              )
            )
          }

          if (
            sort
            === "complexity"
          ) {
            return (
              (
                b.complexity
                ?? -1
              )
              -
              (
                a.complexity
                ?? -1
              )
            )
          }

          return (
            a.name
              .localeCompare(
                b.name,
              )
          )
        },
      )
    }, [
      games,
      search,
      sort,
      playFilter,
      statsByGame,
    ])


  useLayoutEffect(() => {
    if (
      section === "owned"
      && !loading
      && !selectedGame
    ) {
      restoreScrollPosition(
        "owned",
      )
    }
  }, [
    filteredGames.length,
    loading,
    restoreScrollPosition,
    section,
    selectedGame,
  ])


  function openGame(
    game: Game,
  ) {
    saveScrollPosition()
    setHistoryLoading(true)

    onOpenGame(
      game.bgg_id,
    )
  }


  function closeGame() {
    onCloseGame()
  }

  function changeLayout(next: ShelfLayout) {
    setLayout(next)
    saveShelfLayout(next)
  }

  function openAddGame() {
    setAddingGame(true)
  }

  function closeAddGame() {
    setAddingGame(false)
    requestAnimationFrame(() => {
      const trigger = addGameButtonRef.current
        ?? document.querySelector<HTMLButtonElement>("[data-add-game-trigger]")
      trigger?.focus()
    })
  }


  // Removal keeps the detail open as a played game, so Undo is one tap away.
  async function removeGame(): Promise<Removal> {
    if (!selectedGame) {
      throw new Error("No game is open.")
    }

    const game = selectedGame
    const removal = await removeFromCollection(game.bgg_id)

    setOffShelfGame({ ...game, owned: false })
    setGames((current) => current.filter((item) => item.bgg_id !== game.bgg_id))
    setCollectionStats((current) => current.filter((stats) => stats.bgg_id !== game.bgg_id))

    return removal
  }


  async function addSelectedToOwned(source: Removal["source"] = "manual") {
    if (!selectedGame) {
      return
    }

    const added = await addGameToCollection(selectedGame.bgg_id, source === "bgg" ? "bgg" : "manual")
    acceptOwnedGame(added)
  }


  function acceptOwnedGame(game: Game) {
    const owned = { ...game, owned: true }
    setGames((current) => current.some((item) => item.bgg_id === owned.bgg_id)
      ? current.map((item) => item.bgg_id === owned.bgg_id ? owned : item)
      : [...current, owned])
    setOffShelfGame((current) => current?.bgg_id === owned.bgg_id ? null : current)
  }


  if (section === "ranking") {
    return (
      <section className="screen tab-screen collection-screen">
        <header>
          <h1>Rank your games</h1>
          <p className="subtitle">
            Choose the game you'd rather play. Each choice sharpens your ranking.
          </p>
        </header>

        {sectionTabs}

        <RankGamesView
          onBack={() =>
            changeSection("owned")
          }
          showBack={false}
          onOpenGame={onOpenGame}
        />
      </section>
    )
  }


  if (section === "wishlist") {
    return (
      <section className="screen tab-screen collection-screen">
        <header>
          <h1>Shelf</h1>
        </header>

        {sectionTabs}
        <WishlistView
          gameBggId={wishlistGameBggId}
          onOpenGame={(bggId) => {
            saveScrollPosition()
            onOpenWishlistGame(bggId)
          }}
          onCloseGame={onCloseWishlistGame}
          onGameUnavailable={
            onWishlistGameUnavailable
          }
          onGameConverted={(game) => {
            setGames((current) => (
              current.some(
                (item) =>
                  item.bgg_id === game.bgg_id,
              )
                ? current
                : [...current, game]
            ))
            onWishlistGameConverted(game.bgg_id)
          }}
          onContentReady={restoreWishlistScroll}
          onBrowseDiscover={onBrowseDiscover}
        />
      </section>
    )
  }


  if (loading && games.length === 0 && !error) {
    return (
      <section className="screen tab-screen collection-screen" aria-busy="true">
        <header><h1>Shelf</h1></header>
        <Skeleton variant="tile" rows={6} label="Opening your shelf" />
      </section>
    )
  }


  if (error && games.length === 0) {
    return (
      <section className="screen tab-screen collection-screen">
        <header><h1>Shelf</h1></header>

        {sectionTabs}
        {online
          ? <RetryNotice message={error} busy={loading} onRetry={retryCollection} />
          : <NotSavedYet what="your shelf" busy={loading} onRetry={retryCollection} />}
      </section>
    )
  }


  // Waiting to learn whether an off-shelf game was played (see the lookup above).
  if (gameBggId !== null && !selectedGame && !error) {
    return (
      <section className="screen tab-screen collection-screen" aria-busy="true">
        <Skeleton variant="tile" rows={2} label="Opening this game" />
      </section>
    )
  }


  if (selectedGame) {
    return (
      <GameDetail
        game={
          selectedGame
        }
        history={
          selectedGameHistory
        }
        historyLoading={
          selectedGameHistoryLoading
        }
        onBack={
          closeGame
        }
        onPlaySaved={() => {
          setHistoryLoading(true)

          return refreshHistory(
            selectedGame,
          )
        }}
        onRemove={
          removeGame
        }
        onAddToOwned={
          addSelectedToOwned
        }
        onAddedToOwned={
          acceptOwnedGame
        }
      />
    )
  }


  return (
    <section className="screen tab-screen collection-screen">
      <PullIndicator {...pull} />
      <header className="tab-action-header">
        <div className="shelf-heading">
          <h1>Shelf</h1>
          {!loading && !error && <p className="shelf-count">
            {games.length} {games.length === 1 ? "game" : "games"}
          </p>}
        </div>
        {games.length > 0 && !addingGame && <button
          ref={addGameButtonRef}
          type="button"
          className="text-action tab-header-action"
          aria-expanded="false"
          aria-controls="add-game-panel"
          data-add-game-trigger
          onClick={openAddGame}
        >
          <SettingsIcon name="plus" /> Add game
        </button>}
      </header>

      {sectionTabs}
      <SavedCopyNotice names={["games", "collection-stats"]} what="your shelf" />
      {error && <RetryNotice message={error} busy={loading} onRetry={retryCollection} />}

      {addingGame && (
        <AddGameSearch
          onClose={closeAddGame}
          onGameAdded={(
            game,
          ) => {
            setGames((current) => mergeGameIntoCollection(current, game))
          }}
        />
      )}
      <CollectionFilters
        trailing={
          <button
            type="button"
            className="shelf-layout-toggle"
            aria-label={layout === "grid" ? "Show as list" : "Show as grid"}
            onClick={() => changeLayout(layout === "grid" ? "list" : "grid")}
          >
            {layout === "grid"
              ? <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
              : <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="7" height="7" rx="1.5" /><rect x="13" y="4" width="7" height="7" rx="1.5" /><rect x="4" y="13" width="7" height="7" rx="1.5" /><rect x="13" y="13" width="7" height="7" rx="1.5" /></svg>}
          </button>
        }
        search={
          search
        }
        sort={
          sort
        }
        playFilter={
          playFilter
        }
        onSearchChange={
          (value) =>
            onUiStateChange(
              (current) => ({
                ...current,
                search: value,
              }),
            )
        }
        onSortChange={
          (value) =>
            onUiStateChange(
              (current) => ({
                ...current,
                sort: value,
              }),
            )
        }
        onPlayFilterChange={
          (value) =>
            onUiStateChange(
              (current) => ({
                ...current,
                playFilter: value,
              }),
            )
        }
      />


      {(search.trim() !== "" || playFilter !== "all") && filteredGames.length > 0 && (
        <p className="shelf-filter-state" role="status">
          <span>Showing {filteredGames.length} of {games.length} games</span>
          <button
            type="button"
            className="text-action"
            onClick={() =>
              onUiStateChange(
                (current) => ({
                  ...current,
                  search: "",
                  playFilter: "all",
                }),
              )
            }
          >
            Reset
          </button>
        </p>
      )}

      <CollectionGameList
        layout={layout}
        games={
          filteredGames
        }
        totalGames={games.length}
        statsByGame={
          statsByGame
        }
        onOpenGame={
          openGame
        }
        onAddGame={openAddGame}
        onClearFilters={() =>
          onUiStateChange(
            (current) => ({
              ...current,
              search: "",
              playFilter: "all",
            }),
          )
        }
      />
      <BggAttribution />
    </section>
  )
}


export default CollectionView
