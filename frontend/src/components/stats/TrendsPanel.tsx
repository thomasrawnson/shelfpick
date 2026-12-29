import { useId, useState } from "react"

import {
  getGames,
  getHIndex,
  getPlayHeatmap,
  getPlaysPerMonth,
  getPlayStreak,
  type StatsFilterValues,
} from "../../api/client"
import { useEntitlement } from "../../entitlements"
import {
  heatmapSummary,
  hIndexSummary,
  monthLabel,
  monthsChartSummary,
  plural,
  raiseHIndexHeading,
  raiseHIndexNeed,
  streakCopy,
} from "../../stats-model"
import ChoiceGroup from "../ui/ChoiceGroup"
import ResilientGameArtwork from "../ResilientGameArtwork"
import RetryNotice from "../ui/RetryNotice"
import Skeleton from "../ui/Skeleton"
import BarChart from "./BarChart"
import Heatmap from "./Heatmap"
import ProStatsPanel from "./ProStatsPanel"
import StatsFilters from "./StatsFilters"
import { useStats } from "./useStats"

type Range = "12" | "24"

function filterKey(filters: StatsFilterValues): string {
  return JSON.stringify(filters)
}

function StreakAndHIndex({ filters, onOpenGame }: { filters: StatsFilterValues; onOpenGame: (bggId: number) => void }) {
  const key = filterKey(filters)
  const streak = useStats(`streak:${key}`, signal => getPlayStreak(filters, signal))
  const hIndex = useStats(`h-index:${key}`, signal => getHIndex(filters, signal))
  const shelf = useStats("milestone-artwork", () => getGames())
  const artworkById = new Map(shelf.data?.map(game => [game.bgg_id, game.thumbnail_url ?? game.image_url]))
  const milestone = hIndex.data
  const [explained, setExplained] = useState(false)
  const explanationId = useId()
  const streakText = streak.data ? streakCopy(streak.data) : null

  return (
    <>
      <div className="insights-stat-grid">
        <article className="stat-card stat-card-streak" aria-busy={streak.loading}>
          {streak.loading ? <Skeleton rows={1} variant="tile" label="Loading streak" /> : streak.error ? (
            <RetryNotice message="Couldn't load your streak." onRetry={streak.retry} />
          ) : (
            <>
              <div className="stat-card-number"><strong>{streakText!.value}</strong></div>
              <span>Week streak</span>
              <small>{streakText!.note}</small>
            </>
          )}
        </article>
        <article className="stat-card" aria-busy={hIndex.loading}>
          {hIndex.loading ? <Skeleton rows={1} variant="tile" label="Loading H-index" /> : hIndex.error ? (
            <RetryNotice message="Couldn't load your H-index." onRetry={hIndex.retry} />
          ) : (
            <>
              <div className="stat-card-number"><strong>{hIndex.data!.h_index}</strong></div>
              <button type="button" className="stat-info" aria-expanded={explained} aria-controls={explanationId}
                aria-label="H-index: what is this?" onClick={() => setExplained(open => !open)}>
                <span>H-index</span>
                <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                  <circle cx="12" cy="12" r="9" /><path d="M12 11v5.5M12 7.5v.1" />
                </svg>
              </button>
              <small>{hIndexSummary(hIndex.data!)}</small>
            </>
          )}
        </article>
      </div>

      <p id={explanationId} className="stats-note stat-explanation" role="status">
        {explained && "Your H-index shows how many games you come back to. A score of 5 means you've played 5 different games at least 5 times each. To reach 6, you need 6 games with at least 6 plays each."}
      </p>

      {milestone && milestone.raise_list.length > 0 && (
        <section className="stats-card" aria-labelledby="stats-raise-title">
          <h3 id="stats-raise-title" className="stats-milestone-title">
            {milestone.reachable ? "Your next milestone" : raiseHIndexHeading(milestone)}
          </h3>
          <p className="stats-note">
            {milestone.reachable
              ? `${plural(milestone.plays_needed_total, "more play")} to reach H-index ${milestone.next_target}.`
              : "Not enough games on your shelf to go higher yet. These are the closest."}
          </p>
          <ol className="stats-raise-list">
            {milestone.raise_list.map(game => {
              const artwork = artworkById.get(game.bgg_id)
              return (
                <li key={game.bgg_id}>
                  <button type="button" className="stats-raise-game" onClick={() => onOpenGame(game.bgg_id)}>
                    {artwork && <span className="stats-raise-cover">
                      <ResilientGameArtwork src={artwork} alt="" gameName={game.name} loading="lazy" />
                    </span>}
                    <span className="stats-raise-text">
                      <span>{game.name}</span>
                      <small>{raiseHIndexNeed(game)}</small>
                    </span>
                    <span className="stats-raise-count">
                      <span aria-hidden="true">{game.plays} / {milestone.next_target}</span>
                      <span className="sr-only">{game.plays} of {milestone.next_target} plays</span>
                    </span>
                    <svg className="stats-row-chevron" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="m9 5 7 7-7 7" /></svg>
                  </button>
                </li>
              )
            })}
          </ol>
        </section>
      )}
    </>
  )
}

function MonthsChart({ filters }: { filters: StatsFilterValues }) {
  const [range, setRange] = useState<Range>("12")
  const key = filterKey(filters)
  const months = useStats(`months:${range}:${key}`, signal => getPlaysPerMonth(Number(range) as 12 | 24, filters, signal))
  const monthData = months.data?.months ?? []
  const busiest = monthData.reduce<(typeof monthData)[number] | undefined>(
    (best, month) => month.plays > (best?.plays ?? 0) ? month : best,
    undefined,
  )

  return (
    <section className="stats-card" aria-labelledby="stats-months-title" aria-busy={months.loading}>
      <div className="stats-card-head">
        <h3 id="stats-months-title">Plays per month</h3>
        <ChoiceGroup
          variant="chips"
          value={range}
          onChange={setRange}
          ariaLabel="Months shown"
          options={[{ value: "12", label: "12 months" }, { value: "24", label: "24 months" }]}
        />
      </div>
      {months.loading ? <Skeleton rows={1} variant="tile" label="Loading plays per month" /> : months.error ? (
        <RetryNotice message="Couldn't load plays per month." onRetry={months.retry} />
      ) : (
        <>
          <p className="stats-month-total">
            <strong>{months.data!.total_plays}</strong> {months.data!.total_plays === 1 ? "play" : "plays"} in the last {range} months
          </p>
          {busiest && <p className="stats-note">
            Busiest month {monthLabel(busiest.month, true)} · {plural(busiest.plays, "play")}
          </p>}
          <BarChart
            title="Plays per month"
            summary={monthsChartSummary(months.data!)}
            unit="play"
            labelEvery={range === "24" ? 3 : 1}
            data={months.data!.months.map(month => ({
              key: month.month,
              label: monthLabel(month.month),
              fullLabel: monthLabel(month.month, true),
              value: month.plays,
              highlighted: month.plays === busiest?.plays,
            }))}
          />
        </>
      )}
    </section>
  )
}

function YearHeatmap({ filters }: { filters: StatsFilterValues }) {
  const currentYear = new Date().getFullYear()
  const [year, setYear] = useState(currentYear)
  const key = filterKey(filters)
  const heatmap = useStats(`heatmap:${year}:${key}`, signal => getPlayHeatmap(year, filters, signal))
  return (
    <section className="stats-card" aria-labelledby="stats-heatmap-title" aria-busy={heatmap.loading}>
      <div className="stats-card-head">
        <h3 id="stats-heatmap-title">Play calendar</h3>
        <div className="stats-year-switch">
          <button type="button" className="ghost-button" aria-label="Previous year" disabled={year <= 2000} onClick={() => setYear(year - 1)}>‹</button>
          <strong aria-live="polite">{year}</strong>
          <button type="button" className="ghost-button" aria-label="Next year" disabled={year >= currentYear} onClick={() => setYear(year + 1)}>›</button>
        </div>
      </div>
      {heatmap.loading ? <Skeleton rows={1} variant="tile" label="Loading play calendar" /> : heatmap.error ? (
        <RetryNotice message="Couldn't load the play calendar." onRetry={heatmap.retry} />
      ) : (
        <>
          <p className="stats-note">{heatmapSummary(heatmap.data!)}</p>
          <Heatmap heatmap={heatmap.data!} scrollToEnd={year === currentYear} />
        </>
      )}
    </section>
  )
}

type Props = {
  onOpenGame: (bggId: number) => void
}

// The Stats Overview tab (SP-UI-09 order): monthly plays lead, then the streak and H-index side by side, the next
// milestone as rows and the calendar, for everyone; score records, head-to-head and filters for Pro.
export default function TrendsPanel({ onOpenGame }: Props) {
  const isPro = useEntitlement("advanced_stats")
  const [filters, setFilters] = useState<StatsFilterValues>({})
  // A Free account never sends a filter, whatever state it holds.
  const active = isPro ? filters : {}

  return (
    <div className="stats-section-content trends-panel" role="region" aria-label="Overview">
      {isPro && <StatsFilters filters={filters} onChange={setFilters} />}
      <MonthsChart filters={active} />
      <StreakAndHIndex filters={active} onOpenGame={onOpenGame} />
      <YearHeatmap filters={active} />
      <h2 className="stats-subheading">Pro stats</h2>
      <ProStatsPanel isPro={isPro} filters={active} />
    </div>
  )
}
