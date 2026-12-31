import { useId, useRef, useState } from "react"
import { formatPlayerCount } from "../../player-count"

import type {
  Game,
  GameHistory as GameHistoryData,
  GamePlay,
  Removal,
} from "../../api/client"
import { displayTerms, shownTerms, TERM_LIMIT } from "../../detail-terms"
import { metaLine, scaled } from "../../game-detail-format"
import { useCoverAccent } from "../../use-cover-accent"
import { rematchPrefill, type PlayPrefill } from "../../play-results"

import ResilientGameArtwork from "../ResilientGameArtwork"
import ConfirmSheet from "../ui/ConfirmSheet"
import OverflowMenu from "../ui/OverflowMenu"
import GameHistory from "./GameHistory"
import { LogPlayButton } from "./PlayLogForm"

type Props = {
  game: Game
  history: GameHistoryData | null
  historyLoading: boolean
  onBack: () => void
  onPlaySaved: () => Promise<void>
  onRemove: () => Promise<Removal>
  // Adds the game to Owned; Undo passes back the removed membership's source.
  onAddToOwned: (source?: Removal["source"]) => Promise<void>
  onAddedToOwned: (game: Game) => void
}

function removedMessage(playCount: number): string {
  if (playCount === 0) return "Removed from Owned."
  return `Removed from Owned. Your ${playCount === 1 ? "play is" : `${playCount} plays are`} saved.`
}

// Mechanics or categories: plain secondary text, the first six, and Show all when there are more.
function Terms({ label, terms }: { label: string; terms: readonly string[] }) {
  const [expanded, setExpanded] = useState(false)
  const listId = useId()
  const visible = displayTerms(terms)
  if (visible.length === 0) return null
  const shown = shownTerms(visible, expanded)

  return (
    <section className="detail-block" aria-label={label}>
      <h2 className="section-label">{label}</h2>
      <ul className="detail-terms" id={listId}>
        {shown.map((term) => <li key={term}>{term}</li>)}
      </ul>
      {visible.length > TERM_LIMIT && (
        <button
          type="button"
          className="text-action"
          aria-expanded={expanded}
          aria-controls={listId}
          onClick={() => setExpanded((current) => !current)}
        >
          {expanded ? "Show fewer" : `Show all ${visible.length}`}
        </button>
      )}
    </section>
  )
}

function Metric({ label, value, scale }: { label: string; value: string; scale?: string | null }) {
  return (
    <div className="detail-metric">
      <strong>{value}{scale && <span className="detail-scale">{scale}</span>}</strong>
      <span>{label}</span>
    </div>
  )
}

function GameDetail({
  game,
  history,
  historyLoading,
  onBack,
  onPlaySaved,
  onRemove,
  onAddToOwned,
  onAddedToOwned,
}: Props) {
  const accentStyle = useCoverAccent(game.image_url ?? game.thumbnail_url, game.name)
  const [confirmingRemove, setConfirmingRemove] = useState(false)
  const [rematch, setRematch] = useState<{ key: number; prefill: PlayPrefill } | null>(null)
  const [removing, setRemoving] = useState(false)
  const [removeError, setRemoveError] = useState("")
  const [removed, setRemoved] = useState<Removal | null>(null)
  const [adding, setAdding] = useState(false)
  const [addError, setAddError] = useState("")
  const removedNoticeRef = useRef<HTMLDivElement>(null)
  const ownershipRef = useRef<HTMLDivElement>(null)
  const aboutId = useId()

  async function confirmRemove() {
    setRemoving(true)
    setRemoveError("")
    setAddError("")

    try {
      setRemoved(await onRemove())
      requestAnimationFrame(() => removedNoticeRef.current?.focus())
    } catch (err) {
      console.error(err)
      setRemoveError(`Couldn't remove ${game.name} from Owned. Nothing changed.`)
    } finally {
      setRemoving(false)
      setConfirmingRemove(false)
    }
  }

  // Add to Owned, or Undo a removal (restoring where the shelf entry came from).
  async function addToOwned(source?: Removal["source"]) {
    if (adding) return
    setAdding(true)
    setAddError("")

    try {
      await onAddToOwned(source)
      setRemoved(null)
      requestAnimationFrame(() => ownershipRef.current?.focus())
    } catch (err) {
      console.error(err)
      setAddError(source
        ? `Couldn't put ${game.name} back in Owned. Try Undo again.`
        : `Couldn't add ${game.name} to Owned. Try again.`)
    } finally {
      setAdding(false)
    }
  }

  const rating = scaled(game.rating, 10)
  const weight = scaled(game.complexity, 5)
  const meta = metaLine(formatPlayerCount(game.min_players, game.max_players), game.max_play_time)

  return (
    <section className="screen tab-screen collection-screen game-detail-screen">
      <div className="detail-nav">
        <button type="button" className="text-action detail-back" onClick={onBack}>
          <span aria-hidden="true">←</span> Back to shelf
        </button>
        {game.owned && <OverflowMenu
          label={`More options for ${game.name}`}
          items={[{
            key: "remove",
            label: "Remove from Owned",
            destructive: true,
            onSelect: () => setConfirmingRemove(true),
          }]}
        />}
      </div>

      <article className="game-detail has-cover-accent" style={accentStyle}>
        <div className="detail-hero">
          <div className="detail-cover">
            <ResilientGameArtwork
              src={game.image_url ?? game.thumbnail_url}
              alt={`Cover of ${game.name}`}
              gameName={game.name}
            />
          </div>

          <div className="detail-title">
            <p className="detail-year">{[game.year_published ?? (game.is_expansion ? null : "Board game"), game.is_expansion ? "Expansion" : null].filter(Boolean).join(" · ")}</p>
            <h1>{game.name}</h1>
            {meta && <p className="detail-meta">{meta}</p>}
            <div className="detail-ownership" ref={ownershipRef} tabIndex={-1}>
              {game.owned
                ? <span className="detail-owned"><span aria-hidden="true">✓</span> Owned</span>
                : !removed && (
                  <button type="button" className="secondary-button detail-add-owned" disabled={adding} onClick={() => { void addToOwned() }}>
                    {adding ? "Adding to Owned…" : "Add to Owned"}
                  </button>
                )}
            </div>
          </div>
        </div>

        {removed && (
          <div className="detail-removed" role="status" ref={removedNoticeRef} tabIndex={-1}>
            <span>{removedMessage(removed.play_count)}</span>
            <button type="button" className="text-action" disabled={adding} onClick={() => { void addToOwned(removed.source) }}>
              {adding ? "Undoing…" : "Undo"}
            </button>
          </div>
        )}
        {addError && <p className="error-message" role="alert">{addError}</p>}
        {removeError && <p className="error-message" role="alert">{removeError}</p>}

        {game.is_expansion ? (
          <p className="detail-meta">Log your plays on the base game.</p>
        ) : <LogPlayButton
          key={rematch?.key ?? 0}
          game={game}
          onSaved={onPlaySaved}
          defaultOpen={rematch !== null}
          initialPlayerCount={rematch?.prefill.names.length}
          initialPlayerNames={rematch?.prefill.names}
          initialTeams={rematch?.prefill.teams}
          initialOutcomeType={rematch?.prefill.outcomeType}
          initialDifficulty={rematch?.prefill.difficulty}
          initialLocation={rematch?.prefill.location}
          onAddedToOwned={onAddedToOwned}
        />}

        {/* Your own history comes first; the catalogue facts follow. The typical play time is in the meta line above. */}
        {(!game.is_expansion || Boolean(history?.play_count)) && <GameHistory
          game={game}
          history={history}
          loading={historyLoading}
          onPlayDeleted={onPlaySaved}
          onPlayEdited={onPlaySaved}
          onRematch={game.is_expansion ? undefined : (play: GamePlay) => {
            setRematch({
              key: (rematch?.key ?? 0) + 1,
              prefill: rematchPrefill(play),
            })
            window.scrollTo({ top: 0, behavior: "smooth" })
          }}
        />}

        <section className="detail-about" aria-labelledby={aboutId}>
          <h2 className="detail-heading" id={aboutId}>About the game</h2>
          <div className="detail-metrics">
            <Metric label="Rating" value={rating.value} scale={rating.scale} />
            <Metric label="Weight" value={weight.value} scale={weight.scale} />
          </div>

          <Terms label="Categories" terms={game.categories} />
          <Terms label="Mechanics" terms={game.mechanics} />
        </section>

      </article>

      {confirmingRemove && (
        <ConfirmSheet
          title={`Remove ${game.name} from Owned?`}
          confirmLabel="Remove from Owned"
          busyLabel="Removing…"
          busy={removing}
          onConfirm={() => { void confirmRemove() }}
          onCancel={() => setConfirmingRemove(false)}
        >
          {game.name} leaves your shelf. Plays you logged for it stay in your history.
        </ConfirmSheet>
      )}
    </section>
  )
}

export default GameDetail
