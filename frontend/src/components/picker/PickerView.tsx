import RetryNotice from "../ui/RetryNotice";
import {
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  useLocation,
  useNavigate,
} from "react-router-dom";

import {
  getPickerMatches,
  getPickerOptions,
  recordPickerEvent,
  type PickerMatch,
  type PickerComplexityBand,
  type PickerMode,
  type PickerNoMatchGuidance,
  type PickerPlayStyle,
} from "../../api/client";

import { PlayerStep } from "./PlayerStep";
import PlayerSelectionStep from "./PlayerSelectionStep";
import ThemeStep from "./ThemeStep";
import PlayStyleStep from "./PlayStyleStep";
import PickerResult from "./PickerResult";
import PickerNoMatch from "./PickerNoMatch";
import PickerPlayEntry from "./PickerPlayEntry";
import YearRecapBanner from "../insights/YearRecapBanner";
import WhatsNewDialog from "../tonight/WhatsNewDialog";
import { Analytics, timeBand } from "../../analytics";
import {
  activeSkips,
  clearTonightSkips,
  readTonightSkips,
  skipForTonight,
  skippedLine,
  withoutSkipped,
  type TonightSkips,
} from "../../picker-skips";
import { APP_PATHS } from "../../routes";

type Step =
  | "players"
  | "player_selection"
  | "theme"
  | "play_style"
  | "no_match"
  | "reveal";

type Props = {
  onViewGame: (bggId: number) => void;
  onViewCollection: () => void;
  onGroupVote?: () => void;
  playerStepFooter?: ReactNode;
  defaultPlayers?: number | null;
  defaultTime?: number | null;
  defaultPlayStyle?: PickerPlayStyle | null;
};

function savedPlayStyleOrFallback(value: PickerPlayStyle | null | undefined): PickerPlayStyle {
  return value === "cooperative" || value === "competitive" ? value : "any";
}

function PickerView({
  onViewGame,
  onViewCollection,
  onGroupVote,
  playerStepFooter,
  defaultPlayers = null,
  defaultTime = null,
  defaultPlayStyle = null,
}: Props) {
  const location = useLocation();
  const navigate = useNavigate();
  const [step, setStep] = useState<Step>("players");
  const [selectedPlayerIds, setSelectedPlayerIds] = useState<number[]>([]);
  const [selectedPlayerNames, setSelectedPlayerNames] = useState<string[]>([]);
  const [players, setPlayers] = useState<number | null>(defaultPlayers);
  const [maxPlayTime, setMaxPlayTime] = useState<number | null>(defaultTime);
  const [complexityBand, setComplexityBand] =
    useState<PickerComplexityBand | null>(null);
  const [youngestPlayerAge, setYoungestPlayerAge] =
    useState<number | null>(null);
  const [playStyle, setPlayStyle] = useState<PickerPlayStyle>(() =>
    savedPlayStyleOrFallback(defaultPlayStyle),
  );
  const [preferredCategories, setPreferredCategories] = useState<string[]>([]);
  const [preferredMechanics, setPreferredMechanics] = useState<string[]>([]);
  const [categoryOptions, setCategoryOptions] = useState<string[]>([]);
  const [mechanicOptions, setMechanicOptions] = useState<string[]>([]);
  const [mode, setMode] = useState<PickerMode>("best_match");
  const [helpHIndex, setHelpHIndex] = useState(false);
  const [matches, setMatches] = useState<PickerMatch[]>([]);
  const [matchIndex, setMatchIndex] = useState(0);
  const [skips, setSkips] = useState<TonightSkips>(() => readTonightSkips(Date.now()));
  const [noMatchGuidance, setNoMatchGuidance] =
    useState<PickerNoMatchGuidance | null>(null);
  const [pickerSessionId, setPickerSessionId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [playSavedMessage, setPlaySavedMessage] = useState("");
  const pending = useRef(false);
  const [optionsError, setOptionsError] = useState("");
  const [optionsLoading, setOptionsLoading] = useState(true);
  const [optionsAttempt, setOptionsAttempt] = useState(0);
  const swipeStart = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function loadOptions() {
      try {
        const options = await getPickerOptions();
        if (cancelled) return;
        setOptionsError("");
        setCategoryOptions(options.categories);
        setMechanicOptions(options.mechanics);
      } catch (err) {
        if (!cancelled) setOptionsError(err instanceof Error ? err.message : "Couldn't load themes and play styles.");
      } finally {
        if (!cancelled) setOptionsLoading(false);
      }
    }

    void loadOptions();
    return () => {
      cancelled = true;
    };
  }, [optionsAttempt]);

  // Games skipped for tonight are left out of every pick, including after Start over.
  const visibleMatches = withoutSkipped(matches, skips);
  const match = visibleMatches[matchIndex];
  const hasMoreMatches = matchIndex < visibleMatches.length - 1;

  function toggleCategory(category: string) {
    setPreferredCategories((current) =>
      current.includes(category)
        ? current.filter((item) => item !== category)
        : [...current, category],
    );
  }

  function toggleMechanic(mechanic: string) {
    setPreferredMechanics((current) =>
      current.includes(mechanic)
        ? current.filter((item) => item !== mechanic)
        : [...current, mechanic],
    );
  }

  function handlePlayerSelection(playerIds: number[], playerNames: string[]) {
    setSelectedPlayerIds(playerIds);
    setSelectedPlayerNames(playerNames);
    setPlayers(playerIds.length > 0 ? playerIds.length : null);
  }

  function chooseGroupSize(count: number | null) {
    setSelectedPlayerIds([]);
    setSelectedPlayerNames([]);
    setPlayers(count);
  }

  async function loadMatches(
    nextMaxPlayTime = maxPlayTime,
    nextComplexityBand = complexityBand,
    nextYoungestPlayerAge = youngestPlayerAge,
    nextPlayStyle = playStyle,
  ) {
    if (players === null || pending.current) return;

    pending.current = true;
    setLoading(true);
    setError("");
    setSkips((current) => activeSkips(current, Date.now()));

    Analytics.track("pick_started", {
      source: "pick", player_count: players, time_band: timeBand(nextMaxPlayTime),
    });

    try {
      const response = await getPickerMatches({
        players,
        playerIds: selectedPlayerIds,
        maxPlayTime:
          nextMaxPlayTime === 0
            ? undefined
            : (nextMaxPlayTime ?? undefined),
        complexityBand: nextComplexityBand ?? undefined,
        youngestPlayerAge: nextYoungestPlayerAge ?? undefined,
        playStyle: nextPlayStyle,
        preferredCategories,
        preferredMechanics,
        mode,
        helpHIndex,
      });

      setPickerSessionId(response.session_id);

      Analytics.track("picker_completed", {
        source: "pick", player_count: players,
        time_band: timeBand(nextMaxPlayTime), result_count: response.matches.length,
      });

      if (response.matches.length === 0) {
        setNoMatchGuidance(response.guidance);
        setStep("no_match");
        return;
      }

      setMatches(response.matches);
      setNoMatchGuidance(null);
      setMatchIndex(0);
      setStep("reveal");
      Analytics.track("first_pick_shown");
    } catch (err) {
      console.error(err);
      setError(err instanceof Error ? err.message : "Couldn't find a game. Please try again.");
    } finally {
      pending.current = false;
      setLoading(false);
    }
  }

  function revealGame() {
    void loadMatches();
  }

  function relaxTime() {
    setMaxPlayTime(null);
    void loadMatches(null, complexityBand);
  }

  function relaxComplexity() {
    setComplexityBand(null);
    setYoungestPlayerAge(null);
    setPlayStyle(savedPlayStyleOrFallback(defaultPlayStyle));
    void loadMatches(maxPlayTime, null, null, "any");
  }

  function relaxTimeAndComplexity() {
    setMaxPlayTime(null);
    setComplexityBand(null);
    setYoungestPlayerAge(null);
    setPlayStyle("any");
    void loadMatches(null, null, null, "any");
  }

  function tryAnother() {
    if (!hasMoreMatches) return;

    const nextIndex = matchIndex + 1;
    const nextMatch = visibleMatches[nextIndex];

    void recordPickerEvent(
      pickerSessionId,
      "try_another",
      nextMatch.game.bgg_id,
      matches.indexOf(nextMatch),
    );

    setMatchIndex(nextIndex);
  }

  // Not tonight: the next game slides into this place; at the end of the list, the previous one shows.
  function skipTonight() {
    if (!match) return;
    const next = skipForTonight(skips, { bggId: match.game.bgg_id, name: match.game.name }, Date.now());
    setSkips(next);
    setMatchIndex((index) => Math.max(0, Math.min(index, withoutSkipped(matches, next).length - 1)));
  }

  // Bring back works as an undo: the most recently skipped game shows again.
  function bringBackSkipped() {
    const lastSkipped = skips.games[skips.games.length - 1];
    const lastIndex = matches.findIndex((item) => item.game.bgg_id === lastSkipped?.bggId);
    const currentIndex = match ? matches.indexOf(match) : 0;
    setSkips(clearTonightSkips());
    setMatchIndex(lastIndex >= 0 ? lastIndex : Math.max(0, currentIndex));
  }

  function startOver() {
    void recordPickerEvent(
      pickerSessionId,
      "start_over",
      match?.game.bgg_id,
      match ? matchIndex : undefined,
    );

    setStep("players");
    setPlayers(defaultPlayers);
    setSelectedPlayerIds([]);
    setSelectedPlayerNames([]);
    setMaxPlayTime(defaultTime);
    setComplexityBand(null);
    setYoungestPlayerAge(null);
    setPlayStyle("any");
    setPreferredCategories([]);
    setPreferredMechanics([]);
    setMode("best_match");
    setHelpHIndex(false);
    setMatches([]);
    setMatchIndex(0);
    setError("");
    setNoMatchGuidance(null);
    setPickerSessionId(null);
    setPlaySavedMessage("");
  }

  function clearFineTune() {
    setYoungestPlayerAge(null);
    setPlayStyle("any");
    setPreferredCategories([]);
    setPreferredMechanics([]);
    setMode("best_match");
    setHelpHIndex(false);
  }

  function viewGame() {
    if (!match) return;

    void recordPickerEvent(
      pickerSessionId,
      "view_game",
      match.game.bgg_id,
      matchIndex,
    );

    onViewGame(match.game.bgg_id);
  }

  const isPlayEntry = location.pathname === APP_PATHS.tonightPlay;

  if (isPlayEntry) {
    if (!match || step !== "reveal" || players === null) {
      return (
        <section className="screen picker-play-entry-missing">
          <h1>Choose a game first</h1>
          <p>
            This play-entry link needs an active Picker result.
            Your next pick will open here ready to log.
          </p>
          <button
            type="button"
            className="primary-button"
            onClick={() => navigate(APP_PATHS.tonight, { replace: true })}
          >
            Go to Picker
          </button>
        </section>
      );
    }

    return (
      <PickerPlayEntry
        match={match}
        playerCount={players}
        playerNames={selectedPlayerNames}
        pickerSessionId={pickerSessionId}
        onCancel={() => navigate(-1)}
        onSaved={async () => {
          setPlaySavedMessage(`Play saved for ${match.game.name}.`);
        }}
        onDone={() => navigate(-1)}
      />
    );
  }

  return (
    <>
      {optionsError && <RetryNotice message={optionsError} busy={optionsLoading} onRetry={() => { setOptionsLoading(true); setOptionsAttempt(current => current + 1); }} />}
      {error && <RetryNotice message={error} busy={loading} onRetry={revealGame} />}
      {step === "players" && <WhatsNewDialog />}
      <fieldset className="picker-request-fields" disabled={loading} aria-busy={loading}>
      {step === "players" && (
        <PlayerStep
          skippedIds={skips.games.map((item) => item.bggId)}
          players={players}
          selectedPlayerIds={selectedPlayerIds}
          selectedPlayerNames={selectedPlayerNames}
          maxPlayTime={maxPlayTime}
          onTimeChange={setMaxPlayTime}
          loading={loading}
          complexityBand={complexityBand}
          preferredCategories={preferredCategories}
          preferredMechanics={preferredMechanics}
          youngestPlayerAge={youngestPlayerAge}
          playStyle={playStyle}
          mode={mode}
          helpHIndex={helpHIndex}
          onHelpHIndexChange={setHelpHIndex}
          onSelectCount={chooseGroupSize}
          onComplexityChange={setComplexityBand}
          onYoungestPlayerAgeChange={setYoungestPlayerAge}
          onPlayStyleChange={setPlayStyle}
          onModeChange={setMode}
          onChoosePlayers={() => setStep("player_selection")}
          onOpenTheme={() => setStep("theme")}
          onOpenMechanics={() => setStep("play_style")}
          onClearFineTune={clearFineTune}
          onContinue={revealGame}
          onGroupVote={onGroupVote}
          footer={playerStepFooter}
          recap={<YearRecapBanner onOpen={() => navigate(APP_PATHS.stats, { state: { openYearRecap: true } })} />}
        />
      )}

      {step === "player_selection" && (
        <PlayerSelectionStep
          selectedPlayerIds={selectedPlayerIds}
          onChange={handlePlayerSelection}
          onBack={() => setStep("players")}
        />
      )}

      {step === "theme" && (
        <ThemeStep
          options={categoryOptions}
          selected={preferredCategories}
          onToggle={toggleCategory}
          onClear={() => setPreferredCategories([])}
          onDone={() => setStep("players")}
          onBack={() => setStep("players")}
        />
      )}

      {step === "play_style" && (
        <PlayStyleStep
          options={mechanicOptions}
          selected={preferredMechanics}
          onToggle={toggleMechanic}
          onClear={() => setPreferredMechanics([])}
          onDone={() => setStep("players")}
          onBack={() => setStep("players")}
        />
      )}

      {step === "no_match" && players !== null && (
        <PickerNoMatch
          playerCount={players}
          guidance={noMatchGuidance}
          hasTimeLimit={maxPlayTime !== null && maxPlayTime !== 0}
          hasComplexityLimit={complexityBand !== null}
          loading={loading}
          error=""
          onRelaxTime={relaxTime}
          onRelaxComplexity={relaxComplexity}
          onRelaxBoth={relaxTimeAndComplexity}
          onAdjustChoices={() => setStep("players")}
          onStartOver={startOver}
          onViewCollection={onViewCollection}
        />
      )}

      {step === "reveal" && match && (
        <div
          className="picker-result-stage"
          onTouchStart={(event) => {
            const touch = event.touches[0];
            swipeStart.current = event.touches.length === 1 && touch
              ? { x: touch.clientX, y: touch.clientY }
              : null;
          }}
          onTouchCancel={() => { swipeStart.current = null; }}
          onTouchEnd={(event) => {
            const start = swipeStart.current;
            swipeStart.current = null;
            const touch = event.changedTouches[0];
            if (!start || !touch) return;
            const dx = touch.clientX - start.x;
            const dy = touch.clientY - start.y;
            if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
            if (dx < 0) tryAnother();
            else if (matchIndex > 0) setMatchIndex(matchIndex - 1);
          }}
        >
          <PickerResult
            match={match}
            matchIndex={matchIndex}
            totalMatches={visibleMatches.length}
            mode={mode}
            playerCount={players ?? 1}
            hasMoreMatches={hasMoreMatches}
            onPrevious={() => setMatchIndex((index) => Math.max(0, index - 1))}
            onTryAnother={tryAnother}
            onViewGame={viewGame}
            onStartOver={startOver}
            onLogPlay={() => {
              setPlaySavedMessage("");
              navigate(APP_PATHS.tonightPlay);
            }}
            playSavedMessage={playSavedMessage}
            onNotTonight={skipTonight}
            skippedText={skips.games.length > 0 ? skippedLine(skips) : ""}
            onBringBack={bringBackSkipped}
          />
        </div>
      )}

      {step === "reveal" && !match && matches.length > 0 && (
        <section className="screen picker-no-match-screen picker-all-skipped" aria-labelledby="picker-all-skipped-title">
          <header>
            <h1 id="picker-all-skipped-title">Every match is skipped</h1>
            <p className="subtitle" role="status">
              {matches.length === 1
                ? "You've ruled out the one game that fits these choices tonight."
                : `You've ruled out all ${matches.length} games that fit these choices tonight.`}
            </p>
          </header>
          <div className="picker-no-match-actions">
            <button type="button" className="primary-button" onClick={bringBackSkipped}>
              Bring back skipped games
            </button>
            <button type="button" className="secondary-button" onClick={() => setStep("players")}>
              Adjust your choices
            </button>
          </div>
          <button type="button" className="ghost-button" onClick={startOver}>
            Start over
          </button>
        </section>
      )}
      </fieldset>
    </>
  );
}

export default PickerView;
