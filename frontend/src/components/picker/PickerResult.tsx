import {
  useEffect,
  useState,
} from "react"

import type {
  PickerMatch,
  PickerMode,
} from "../../api/client"

import { lightImpact } from "../../haptics"
import { formatPlayerCount } from "../../player-count"
import { FIT_SCALE_NOTE, fitLabel } from "../../picker-fit"
import Disclosure
  from "../ui/Disclosure"


type Props = {
  match: PickerMatch
  matchIndex: number
  totalMatches: number
  mode: PickerMode
  playerCount: number
  hasMoreMatches: boolean
  onPrevious: () => void
  onTryAnother: () => void
  onViewGame: () => void
  onStartOver: () => void
  onLogPlay: () => void
  playSavedMessage?: string
  onNotTonight: () => void
  skippedText: string
  onBringBack: () => void
}


function modeLabel(
  mode: PickerMode,
) {
  if (mode === "different") {
    return "Something different"
  }

  if (mode === "surprise") {
    return "Surprise pick"
  }

  return "Tonight's pick"
}


function ShareIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M14 5h5v5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M10 14 19 5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M19 13v4a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h4"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}


function PickerResult({
  match,
  matchIndex,
  totalMatches,
  mode,
  playerCount,
  hasMoreMatches,
  onPrevious,
  onTryAnother,
  onViewGame,
  onStartOver,
  onLogPlay,
  playSavedMessage = "",
  onNotTonight,
  skippedText,
  onBringBack,
}: Props) {
  const [shareMessage, setShareMessage] =
    useState("")

  const game = match.game

  // Light tap each time a pick is revealed (first result and "try another").
  useEffect(() => { void lightImpact() }, [game.bgg_id])

  const coverUrl =
    game.image_url ?? game.thumbnail_url ?? null

  const playerText = formatPlayerCount(game.min_players, game.max_players)

  const timeText =
    game.max_play_time !== null
      ? game.min_play_time !== null
        && game.min_play_time === game.max_play_time
        ? `${game.max_play_time} min`
        : game.min_play_time !== null
          ? `${game.min_play_time}–${game.max_play_time} min`
          : `${game.max_play_time} min`
      : null

  const weightText =
    game.complexity !== null
      ? game.complexity <= 2
        ? "Light"
        : game.complexity <= 3
          ? "Medium"
          : "Heavy"
      : null

  const score = Math.round(match.score)
  const fit = fitLabel(match.score)
  const primaryReason =
    match.reasons.find(
      (reason) => !/^Supports?\s+\d+\s+player/i.test(reason)
    )
    ?? (
      match.ai_used
      && match.ai_explanation
        ? match.ai_explanation
        : match.reasons[0] ?? null
    )

  const facts = [
    playerText && { label: "Players", value: playerText.replace(/ players?$/, "") },
    timeText && { label: "Time", value: timeText },
    weightText && { label: "Weight", value: weightText },
  ].filter((fact) => fact !== null && fact !== "")

  const additionalReasons = match.reasons
    .filter((reason) => reason !== primaryReason)
    .slice(0, 3)

  const additionalAiReason =
    match.ai_used
    && match.ai_explanation
    && match.ai_explanation !== primaryReason
      ? match.ai_explanation
      : null


  async function sharePick() {
    const reason =
      match.ai_used
      && match.ai_explanation
        ? match.ai_explanation
        : match.reasons[0]

    const text = [
      `Tonight's pick: ${game.name}`,
      `${playerCount} player${
        playerCount === 1 ? "" : "s"
      }`,
      reason ? `Why: ${reason}` : null,
      "Picked with ShelfPick",
    ]
      .filter(Boolean)
      .join("\n")

    setShareMessage("")

    try {
      if (navigator.share) {
        await navigator.share({
          title: game.name,
          text,
        })
        setShareMessage("Pick shared.")
        return
      }

      await navigator.clipboard.writeText(text)
      setShareMessage("Pick copied.")
    } catch (err) {
      if (
        err instanceof DOMException
        && err.name === "AbortError"
      ) {
        return
      }

      console.error(err)
      setShareMessage(
        "Couldn't share this pick.",
      )
    }
  }


  return (
    <section className="screen picker-result-card" aria-labelledby="picker-result-title">
      <div className="picker-result-heading-row">
        <p className="picker-result-mode">{modeLabel(mode)}</p>
        {matchIndex > 0 && (
          <button type="button" className="picker-previous" aria-label="Previous game" onClick={onPrevious}>
            <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="2" />
            </svg>
          </button>
        )}
        <span className="picker-result-counter" aria-live="polite">Pick {matchIndex + 1} of {totalMatches}</span>
        <button type="button" className="picker-share-icon-button" onClick={sharePick} aria-label={`Share ${game.name}`} title="Share">
          <ShareIcon />
        </button>
      </div>

      <button type="button" className="picker-hero-link" onClick={onViewGame} aria-label={`View ${game.name}`}>
        <span className="picker-cover-wrap">
          {coverUrl
            ? <img className="picker-cover-image" src={coverUrl} alt="" />
            : <span className="picker-cover-placeholder" aria-hidden="true">Cover art</span>}
        </span>
        <span className="picker-result-copy">
          <span className="picker-result-score">{fit}</span>
          <h2 id="picker-result-title" className="picker-result-title">{game.name}</h2>
          <span className="picker-view-game">View game details</span>
        </span>
      </button>

      {facts.length > 0 && (
        <dl className="picker-result-facts" aria-label="Game facts">
          {facts.map((fact) => <div key={fact.label}><dt>{fact.label}</dt><dd>{fact.value}</dd></div>)}
        </dl>
      )}

      <div className="picker-fit-summary">
        <p className="sr-only">Why it fits</p>
        {primaryReason && <p className="picker-primary-reason">{primaryReason}</p>}
        <Disclosure label="More reasons" className="picker-reason-details">
          <div className="picker-reason-detail-body">
            {additionalAiReason && <p>{additionalAiReason}</p>}
            {additionalReasons.length > 0 && <ul>{additionalReasons.map((reason) => <li key={reason}>{reason}</li>)}</ul>}
            <p className="picker-fit-scale">{fit}: {score} of 100. {FIT_SCALE_NOTE}</p>
          </div>
        </Disclosure>
      </div>

      <div className="picker-result-actions">
        <button type="button" className="primary-button" onClick={onLogPlay}>Log a play</button>
        <button type="button" className="secondary-button" onClick={onTryAnother} disabled={!hasMoreMatches}>
          {hasMoreMatches ? "Try another" : "No more matches"}
        </button>
        <button type="button" className="secondary-button" onClick={onNotTonight} aria-label={`Not tonight: skip ${game.name} for tonight`}>
          Not tonight
        </button>
      </div>

      {playSavedMessage && <p className="play-confirmation" role="status">{playSavedMessage}</p>}
      <p className="picker-skipped-line" role="status">
        {skippedText && (
          <>
            <span>{skippedText}</span>
            <button type="button" className="picker-bring-back" onClick={onBringBack}>Bring back</button>
          </>
        )}
      </p>
      {shareMessage && <p className="share-message" role="status">{shareMessage}</p>}
      {!hasMoreMatches && totalMatches > 1 && <p className="picker-exhausted">You've seen every matching game.</p>}

      <button type="button" className="picker-start-over" onClick={onStartOver}>Start over</button>
    </section>
  )
}


export default PickerResult
