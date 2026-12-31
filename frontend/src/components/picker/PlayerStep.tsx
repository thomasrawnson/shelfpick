import { useId, type ReactNode } from "react"
import type {
  PickerComplexityBand,
  PickerMode,
  PickerPlayStyle,
} from "../../api/client"

import AnnouncementCard from "../tonight/AnnouncementCard"
import TonightPreview from "./TonightPreview"
import ChoiceGroup from "../ui/ChoiceGroup"
import { timeOptions } from "./time-options"

import { useEntitlement } from "../../entitlements"

import ActionRow
  from "../ui/ActionRow"

import Disclosure
  from "../ui/Disclosure"


type Props = {
  skippedIds: number[]
  players: number | null
  selectedPlayerIds: number[]
  selectedPlayerNames: string[]
  maxPlayTime: number | null
  onTimeChange: (minutes: number) => void
  loading: boolean
  complexityBand: PickerComplexityBand | null
  preferredCategories: string[]
  preferredMechanics: string[]
  youngestPlayerAge: number | null
  playStyle: PickerPlayStyle
  mode: PickerMode
  helpHIndex: boolean
  onHelpHIndexChange: (value: boolean) => void
  onSelectCount:
    (players: number | null) => void
  onComplexityChange:
    (value: PickerComplexityBand | null) => void
  onYoungestPlayerAgeChange:
    (value: number | null) => void
  onPlayStyleChange:
    (value: PickerPlayStyle) => void
  onModeChange:
    (value: PickerMode) => void
  onChoosePlayers: () => void
  onOpenTheme: () => void
  onOpenMechanics: () => void
  onClearFineTune: () => void
  onContinue: () => void
  onGroupVote?: () => void
  footer?: ReactNode
  // Shown after the footer: the seasonal recap sits below Recently played.
  recap?: ReactNode
}


const playerOptions = [1, 2, 3, 4, 5, 6]
const inlineTimeOptions = [...timeOptions.slice(-1), ...timeOptions.slice(0, -1)].map(({ value }) => ({
  value: String(value),
  label: value === 0 ? "Any" : `≤ ${value}`,
}))

function Chevron() {
  return (
    <svg className="tonight-chevron" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="m9 6 6 6-6 6" />
    </svg>
  )
}

const complexityOptions: Array<{
  label: string
  value: PickerComplexityBand | null
}> = [
  { label: "Any", value: null },
  { label: "Light", value: "light" },
  { label: "Medium", value: "medium" },
  { label: "Heavy", value: "heavy" },
]

const modeOptions: Array<{
  value: PickerMode
  label: string
  description: string
}> = [
  {
    value: "best_match",
    label: "Best match",
    description: "Give me the strongest fit",
  },
  {
    value: "different",
    label: "Something different",
    description: "Bring neglected games forward",
  },
  {
    value: "surprise",
    label: "Surprise me",
    description: "Pick a wildcard that still fits",
  },
]

const playStyleOptions: Array<{
  value: PickerPlayStyle
  label: string
}> = [
  { value: "any", label: "Either" },
  { value: "cooperative", label: "Cooperative" },
  { value: "competitive", label: "Competitive" },
]

const ageOptions = [null, 6, 8, 10, 12, 14, 16]

function selectionSummary(values: string[]) {
  if (values.length === 0) {
    return "Any"
  }

  if (values.length === 1) {
    return values[0]
  }

  return `${values.length} selected`
}

function PlayerStep({
  skippedIds = [],
  players,
  selectedPlayerIds,
  selectedPlayerNames,
  maxPlayTime,
  onTimeChange,
  loading,
  complexityBand,
  preferredCategories,
  preferredMechanics,
  youngestPlayerAge,
  playStyle,
  mode,
  helpHIndex,
  onHelpHIndexChange,
  onSelectCount,
  onComplexityChange,
  onYoungestPlayerAgeChange,
  onPlayStyleChange,
  onModeChange,
  onChoosePlayers,
  onOpenTheme,
  onOpenMechanics,
  onClearFineTune,
  onContinue,
  onGroupVote,
  footer,
  recap,
}: Props) {
  const preview = new URLSearchParams()
  if (players !== null) {
    preview.set("players", String(players))
    if (maxPlayTime) preview.set("max_play_time", String(maxPlayTime))
    if (complexityBand) preview.set("complexity_band", complexityBand)
    if (youngestPlayerAge) preview.set("youngest_player_age", String(youngestPlayerAge))
    if (playStyle !== "any") preview.set("play_style", playStyle)
  }
  for (const id of skippedIds) preview.append("skipped", String(id))

  const ids = useId()
  const countLabelId = `${ids}-count`
  const complexityLabelId = `${ids}-complexity`
  const findHintId = `${ids}-find-hint`
  const canHelpHIndex = useEntitlement("advanced_stats")
  const activeFineTuneCount = [
    mode !== "best_match",
    canHelpHIndex && helpHIndex,
    playStyle !== "any",
    preferredCategories.length > 0,
    preferredMechanics.length > 0,
    youngestPlayerAge !== null,
  ].filter(Boolean).length

  const fineTuneHint = activeFineTuneCount > 0
    ? `${activeFineTuneCount} preference${activeFineTuneCount === 1 ? "" : "s"} applied`
    : undefined

  return (
    <section className="screen tab-screen picker-step-screen player-step-screen tonight-screen">
      <header className="tonight-header">
        <h1>What should we play?</h1>
      </header>
      <AnnouncementCard />
      <TonightPreview query={preview.toString()} hasPlayers={players !== null} />

      <div className="tonight-body">
        <div className="tonight-group">
          <div className="tonight-group-head">
            <p className="tonight-label" id={countLabelId}>Who is playing?</p>
            {selectedPlayerIds.length === 0 && (
              <button type="button" className="text-action" onClick={onChoosePlayers}>
                Pick players <Chevron />
              </button>
            )}
          </div>

          {selectedPlayerIds.length > 0 ? (
            <div className="picker-named-player-selection">
              <button
                type="button"
                className="picker-navigation-card"
                onClick={onChoosePlayers}
              >
                <span>
                  <strong>
                    {selectedPlayerIds.length} named {selectedPlayerIds.length === 1 ? "player" : "players"}
                  </strong>
                  <small>{selectedPlayerNames.join(", ")}</small>
                </span>
                <span className="picker-navigation-action">Edit players</span>
              </button>
              <button
                type="button"
                className="picker-count-mode-switch"
                onClick={() => onSelectCount(null)}
              >
                Use group size instead
              </button>
            </div>
          ) : (
            <div className="tonight-count-grid" role="group" aria-labelledby={countLabelId}>
                {playerOptions.map((option) => (
                  <button
                    key={option}
                    type="button"
                    className={[
                      "choice tonight-choice",
                      option === 1 ? "solo" : "",
                      players === option ? "selected" : "",
                    ].filter(Boolean).join(" ")}
                    aria-label={
                      option === 1
                        ? "Solo"
                        : `${option === 6 ? "6 or more" : option} players`
                    }
                    aria-pressed={players === option}
                    onClick={() => onSelectCount(option)}
                  >
                    <strong>
                      {option === 1 ? "Solo" : option === 6 ? "6+" : option}
                    </strong>
                  </button>
                ))}
            </div>
          )}
        </div>

        <div className="tonight-group">
          <p className="tonight-label">Playing time <span>(minutes)</span></p>
          <ChoiceGroup
            className="tonight-time"
            variant="chips"
            ariaLabel="Maximum playing time in minutes"
            value={String(maxPlayTime ?? 0)}
            options={inlineTimeOptions}
            onChange={value => onTimeChange(Number(value))}
          />
        </div>

        <div className="tonight-complexity tonight-group">
          <p className="tonight-label" id={complexityLabelId}>Complexity</p>
          <div className="tonight-segments" role="group" aria-labelledby={complexityLabelId}>
            {complexityOptions.map((option) => {
              const selected = complexityBand === option.value
              return (
                <button
                  key={option.label}
                  type="button"
                  className={selected ? "choice tonight-choice selected" : "choice tonight-choice"}
                  aria-pressed={selected}
                  onClick={() => onComplexityChange(option.value)}
                >
                  <strong>{option.label}</strong>
                </button>
              )
            })}
          </div>
        </div>

        <Disclosure
          label="More filters"
          hint={fineTuneHint}
          className="tonight-fine-tune"
        >
          {activeFineTuneCount > 0 && (
            <div className="fine-tune-status">
              <span>
                {activeFineTuneCount} preference
                {activeFineTuneCount === 1 ? "" : "s"} applied
              </span>
              <button
                type="button"
                className="fine-tune-clear"
                onClick={onClearFineTune}
              >
                Clear
              </button>
            </div>
          )}

          <div className="advanced-pick-style">
            <span className="advanced-preference-label">Pick style</span>
            <div className="picker-mode-list compact">
              {modeOptions.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  className={
                    mode === option.value
                      ? "picker-mode-option selected"
                      : "picker-mode-option"
                  }
                  aria-pressed={mode === option.value}
                  title={option.description}
                  onClick={() => onModeChange(option.value)}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>

          {canHelpHIndex && (
            <div className="advanced-h-index">
              <span className="advanced-preference-label">H-index</span>
              <button
                type="button"
                className={
                  helpHIndex
                    ? "preference-chip selected"
                    : "preference-chip"
                }
                aria-pressed={helpHIndex}
                onClick={() => onHelpHIndexChange(!helpHIndex)}
              >
                Help my H-index
              </button>
              <p className="advanced-hint">
                Lifts games that are one or two plays from counting toward a
                higher H-index. The result tells you when it did.
              </p>
            </div>
          )}

          <div className="advanced-play-style">
            <span className="advanced-preference-label">Play style</span>
            <div className="play-style-grid">
              {playStyleOptions.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  className={
                    playStyle === option.value
                      ? "preference-chip selected"
                      : "preference-chip"
                  }
                  aria-pressed={playStyle === option.value}
                  onClick={() => onPlayStyleChange(option.value)}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>

          <div className="preference-link-list">
            <ActionRow
              label="Theme"
              value={selectionSummary(preferredCategories)}
              onClick={onOpenTheme}
            />
            <ActionRow
              label="Mechanics"
              value={selectionSummary(preferredMechanics)}
              onClick={onOpenMechanics}
            />
          </div>

          <div className="advanced-age-filter">
            <p className="preference-label">Youngest player age</p>
            <div className="age-filter-grid">
              {ageOptions.map((age) => (
                <button
                  key={age ?? "any"}
                  type="button"
                  className={
                    youngestPlayerAge === age
                      ? "preference-chip selected"
                      : "preference-chip"
                  }
                  aria-pressed={youngestPlayerAge === age}
                  onClick={() => onYoungestPlayerAgeChange(age)}
                >
                  {age === null ? "Any" : `${age}+`}
                </button>
              ))}
            </div>
          </div>
        </Disclosure>

        <div className="tonight-actions">
          <button
            type="button"
            className="primary-button"
            disabled={players === null}
            aria-describedby={players === null ? findHintId : undefined}
            onClick={onContinue}
          >
            {!loading && (
              <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
                <rect x="3" y="3" width="18" height="18" rx="4" fill="none" stroke="currentColor" strokeWidth="1.8" />
                <circle cx="8" cy="8" r="1.5" />
                <circle cx="12" cy="12" r="1.5" />
                <circle cx="16" cy="16" r="1.5" />
              </svg>
            )}
            {loading ? "Searching the shelf…" : "Find a game"}
          </button>
          {players === null && (
            <p className="sr-only" id={findHintId}>Choose how many are playing</p>
          )}
          {onGroupVote && (
            <button
              type="button"
              className="tonight-vote-card"
              aria-label="Start a group vote"
              onClick={onGroupVote}
            >
              Group vote
            </button>
          )}
        </div>

        {footer}
        {recap}
      </div>
    </section>
  )
}

export { PlayerStep }
