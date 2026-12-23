import { useCallback, useEffect, useRef, useState } from "react"

import { formatPlayerCount } from "../player-count"

import {
  addToWishlist,
  getDiscoverRecommendations,
  removeFromWishlist,
  type DiscoverMode,
  type DiscoverPersonalisationSignal,
  type DiscoverPersonalisationStatus,
  type DiscoverRecommendation,
} from "../api/client"
import BggAttribution from "./ui/BggAttribution"
import ResilientGameArtwork from "./ResilientGameArtwork"
import ChoiceGroup from "./ui/ChoiceGroup"
import OverflowMenu from "./ui/OverflowMenu"
import UndoToast from "./ui/UndoToast"
import RetryNotice from "./ui/RetryNotice"
import PullIndicator from "./ui/PullIndicator"
import Skeleton from "./ui/Skeleton"
import { usePullToRefresh } from "../use-pull-to-refresh"
import { Analytics } from "../analytics"
import { discoverEmptyCopy, discoverPersonalisationCopy } from "../discover-state"


type Props = {
  personalized: boolean
  onViewWishlist: () => void
  onUnlockPro: () => void
  onPersonalize: () => void
}

// Off until an authorised rankings source is validated; the server has the same switch.
const TOP_100_ENABLED = false

const tabs: Array<{ mode: DiscoverMode; label: string }> = [
  { mode: "hot", label: "Trending" },
  { mode: "for_you", label: "For You" },
  ...(TOP_100_ENABLED ? [{ mode: "top100" as const, label: "Top 100" }] : []),
]

function recommendationLabel(
  mode: DiscoverMode,
  recommendation: DiscoverRecommendation,
  index: number,
) {
  if (mode === "hot") return null
  if (mode === "top100" && recommendation.source_rank) {
    return `#${recommendation.source_rank}`
  }
  if (index === 0) return "Top match"
  if (index < 3) return "Strong match"
  return "Good fit"
}

function complexityLabel(value: number | null | undefined) {
  if (value == null) return null
  if (value <= 2) return "Light"
  if (value <= 3) return "Medium"
  if (value <= 4) return "Heavy"
  return "Very heavy"
}

function BookmarkIcon({ filled }: { filled: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false">
      <path
        d="M6.5 3.5h11v17l-5.5-4-5.5 4z"
        fill={filled ? "currentColor" : "none"}
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function DiscoverView({ personalized, onViewWishlist, onUnlockPro, onPersonalize }: Props) {
  const [mode, setMode] = useState<DiscoverMode>("hot")
  const [recommendations, setRecommendations] = useState<DiscoverRecommendation[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [updatingIds, setUpdatingIds] = useState<Set<number>>(new Set())
  const [actionError, setActionError] = useState("")
  const [reloadKey, setReloadKey] = useState(0)
  const [dismissedCount, setDismissedCount] = useState(0)
  const [lockedCount, setLockedCount] = useState(0)
  const [hidden, setHidden] = useState<{ recommendation: DiscoverRecommendation; index: number } | null>(null)
  const [openReasons, setOpenReasons] = useState<Set<number>>(new Set())
  const [personalisationStatus, setPersonalisationStatus] =
    useState<DiscoverPersonalisationStatus>("unknown")
  const [personalisationSignals, setPersonalisationSignals] =
    useState<DiscoverPersonalisationSignal[]>([])
  const pendingIds = useRef(new Set<number>())
  const lastTrackedTab = useRef<DiscoverMode | null>(null)

  useEffect(() => {
    if (lastTrackedTab.current === mode) return
    lastTrackedTab.current = mode
    Analytics.track("discover_opened", {
      tab: mode === "top100" ? "top500" : mode,
    })
  }, [mode])

  useEffect(() => {
    let cancelled = false
    getDiscoverRecommendations(mode)
      .then((result) => {
        if (!cancelled) {
          setRecommendations(result.recommendations)
          setLockedCount(result.lockedCount)
          setPersonalisationStatus(result.personalisation.status)
          setPersonalisationSignals(result.personalisation.signals)
          setDismissedCount(0)
          setError("")
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Couldn't load recommendations.")
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => { cancelled = true }
  }, [mode, personalized, reloadKey])

  function selectMode(nextMode: DiscoverMode) {
    if (nextMode === mode) return
    setHidden(null)
    setMode(nextMode)
    setRecommendations([])
    setError("")
    setActionError("")
    setDismissedCount(0)
    setPersonalisationStatus("unknown")
    setPersonalisationSignals([])
    setLockedCount(0)
    setLoading(true)
  }

  function retry() {
    setLoading(true)
    setReloadKey((current) => current + 1)
  }

  const pull = usePullToRefresh(() => { retry() })

  async function toggleWishlist(recommendation: DiscoverRecommendation) {
    const bggId = recommendation.game.bgg_id
    if (pendingIds.current.has(bggId)) return
    pendingIds.current.add(bggId)
    const wasWishlisted = recommendation.wishlisted

    setActionError("")
    setUpdatingIds((current) => new Set(current).add(bggId))
    setRecommendations((current) => current.map((item) => (
      item.game.bgg_id === bggId
        ? { ...item, wishlisted: !wasWishlisted }
        : item
    )))

    try {
      if (wasWishlisted) await removeFromWishlist(bggId)
      else {
        await addToWishlist(bggId)
        Analytics.track("wishlist_added", { source: "discover" })
      }
    } catch (err) {
      setRecommendations((current) => current.map((item) => (
        item.game.bgg_id === bggId
          ? { ...item, wishlisted: wasWishlisted }
          : item
      )))
      setActionError(
        err instanceof Error ? err.message : "Couldn't update Want to Play.",
      )
    } finally {
      pendingIds.current.delete(bggId)
      setUpdatingIds((current) => {
        const next = new Set(current)
        next.delete(bggId)
        return next
      })
    }
  }

  function dismissRecommendation(recommendation: DiscoverRecommendation) {
    const index = recommendations.findIndex((item) => item.game.bgg_id === recommendation.game.bgg_id)
    setRecommendations((current) => current.filter(
      (item) => item.game.bgg_id !== recommendation.game.bgg_id,
    ))
    setDismissedCount((current) => current + 1)
    setHidden({ recommendation, index })
  }

  function undoHide() {
    if (!hidden) return
    const { recommendation, index } = hidden
    setRecommendations((current) => {
      const next = [...current]
      next.splice(Math.min(index, next.length), 0, recommendation)
      return next
    })
    setDismissedCount((current) => Math.max(0, current - 1))
    setHidden(null)
  }

  const expireHide = useCallback(() => setHidden(null), [])

  const groupedRecommendations = recommendations.reduce<Map<string, DiscoverRecommendation[]>>(
    (groups, recommendation) => {
      const section = recommendation.section ?? "Games to discover"
      groups.set(section, [...(groups.get(section) ?? []), recommendation])
      return groups
    },
    new Map(),
  )
  const emptyCopy = discoverEmptyCopy(mode, dismissedCount > 0)
  const personalisationCopy = discoverPersonalisationCopy(
    personalisationStatus,
    personalisationSignals,
  )

  function renderCard(recommendation: DiscoverRecommendation, index: number) {
    const { game, reasons, wishlisted } = recommendation
    const meta = [
      recommendationLabel(mode, recommendation, index),
      formatPlayerCount(game.min_players, game.max_players),
      game.max_play_time ? `${game.max_play_time}\u00a0min` : null,
      complexityLabel(game.complexity),
    ].filter(Boolean).join("\u00a0· ")
    const reasonsOpen = openReasons.has(game.bgg_id)
    const reasonsLabel = mode === "hot" ? "Why it’s trending" : "Why this match?"

    return (
      <article key={game.bgg_id} className="discover-card">
        <div className="discover-media">
          <ResilientGameArtwork src={game.image_url ?? game.thumbnail_url} alt="" gameName={game.name} loading="lazy" />
        </div>

        <div className="discover-copy">
          <div className="discover-title">
            <h2>{game.name}</h2>
            <button
              type="button"
              className="discover-bookmark"
              aria-label={wishlisted
                ? `Remove ${game.name} from Want to Play`
                : `Save ${game.name} to Want to Play`}
              aria-pressed={wishlisted}
              disabled={updatingIds.has(game.bgg_id)}
              onClick={() => { void toggleWishlist(recommendation) }}
            >
              <BookmarkIcon filled={wishlisted} />
            </button>
          </div>
          <div className="discover-card-actions">
            {meta && <p className="discover-meta">{meta}</p>}
            <OverflowMenu
              label={`More options for ${game.name}`}
              items={[
                ...(reasons.length > 0 ? [{
                  key: "reasons",
                  label: reasonsOpen ? "Close explanation" : reasonsLabel,
                  onSelect: () => setOpenReasons((current) => {
                    const next = new Set(current)
                    if (next.has(game.bgg_id)) next.delete(game.bgg_id)
                    else next.add(game.bgg_id)
                    return next
                  }),
                }] : []),
                { key: "bgg", label: "View on BGG", href: `https://boardgamegeek.com/boardgame/${game.bgg_id}` },
                { key: "hide", label: "Hide", destructive: true, onSelect: () => dismissRecommendation(recommendation) },
              ]}
            />
          </div>
          {reasons.length > 0 && reasonsOpen && (
            <ul className="discover-reasons" id={`discover-reasons-${game.bgg_id}`}>
              {reasons.map((reason) => <li key={reason}>{reason}</li>)}
            </ul>
          )}
        </div>
      </article>
    )
  }

  return (
    <section className="screen tab-screen discover-screen">
      <PullIndicator {...pull} />
      <header className="tab-action-header discover-header">
        <h1>Discover</h1>
        <button type="button" className="text-action tab-header-action discover-wishlist" onClick={onViewWishlist}>
          <BookmarkIcon filled={false} /> Want to Play
        </button>
      </header>

      <ChoiceGroup
        value={mode}
        variant="tabs"
        ariaLabel="Discover lists"
        className="discover-modes"
        options={tabs.map((tab) => ({
          value: tab.mode,
          label: tab.label,
          trailing: tab.mode === "for_you" && !personalized
            ? <span className="pro-tag">Pro</span>
            : undefined,
        }))}
        onChange={selectMode}
      />

      <>
          {loading && <Skeleton rows={4} label="Finding games" />}
          {error && <RetryNotice message={error} busy={loading} onRetry={retry} />}
          {actionError && <p className="error-message" role="alert">{actionError}</p>}
          {mode === "for_you" && recommendations.length > 0 && personalisationStatus === "personalised" && (
            <details className="discover-personalisation-note">
              <summary>
                <span className="discover-personalisation-lead">
                  <strong>{personalisationCopy?.title}</strong>
                  <span className="discover-personalisation-toggle">How are these picked?</span>
                </span>
                <span className="discover-personalisation-body">{personalisationCopy?.body}</span>
              </summary>
              <div className="discover-personalisation-detail">
                <p>ShelfPick looks at:</p>
                <ul>
                  {personalisationCopy?.detail.map((line) => <li key={line}>{line}</li>)}
                </ul>
                <p>Open “Why this match?” on a game to see the reasons for that one.</p>
              </div>
            </details>
          )}
          {mode === "for_you" && recommendations.length > 0 && personalisationStatus === "popular_fallback" && (
            <section className="discover-personalisation-note is-fallback" aria-labelledby="discover-fallback-heading">
              <div>
                <h2 id="discover-fallback-heading">{personalisationCopy?.title}</h2>
                <p>{personalisationCopy?.body}</p>
              </div>
              <button type="button" className="secondary-button" onClick={onPersonalize}>
                {personalisationCopy?.actionLabel}
              </button>
            </section>
          )}
          {!loading && !error && recommendations.length === 0 && (
            <div className="discover-empty">
              <h2>{emptyCopy.title}</h2>
              <p>{emptyCopy.body}</p>
              <button
                type="button"
                className="secondary-button"
                onClick={() => {
                  if (emptyCopy.actionMode === mode) {
                    retry()
                    return
                  }

                  selectMode(emptyCopy.actionMode)
                }}
              >
                {emptyCopy.actionLabel}
              </button>
            </div>
          )}

          {mode === "for_you" ? (
            <div className="discover-sections">
              {[...groupedRecommendations.entries()].map(([section, games]) => (
                <section key={section} className="discover-section">
                  <h2>{section}</h2>
                  <div className="discover-list">
                    {games.map((game, index) => renderCard(game, index))}
                  </div>
                </section>
              ))}
            </div>
          ) : (
            <div className="discover-list">
              {recommendations.map((game, index) => renderCard(game, index))}
            </div>
          )}
          {mode === "for_you" && !loading && !error && lockedCount > 0 && (
            <section className="discover-locked" aria-labelledby="discover-locked-heading">
              <h2 id="discover-locked-heading">
                {lockedCount} more {lockedCount === 1 ? "pick is" : "picks are"} locked
              </h2>
              <p>Free accounts see the first {recommendations.length + dismissedCount}. ShelfPick Pro shows them all.</p>
              <button type="button" className="primary-button" onClick={onUnlockPro}>
                See what Pro includes
              </button>
            </section>
          )}
      </>
      <BggAttribution />
      {hidden && (
        <UndoToast
          message={`Hidden ${hidden.recommendation.game.name}`}
          onUndo={undoHide}
          onExpire={expireHide}
        />
      )}
    </section>
  )
}


export default DiscoverView
