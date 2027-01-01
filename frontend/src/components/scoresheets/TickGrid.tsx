import { cellValue, gridKey, nextBox, tickedBoxes, withCell, type Breakdown, type ScoresheetCategory, type ScoresheetSchema } from "../../scoresheets/engine"

type Props = {
  sheet: ScoresheetSchema
  breakdown: Breakdown
  // The same sheet in this account's earlier plays.
  earlier: Breakdown[]
  caption: string
  onChange: (breakdown: Breakdown) => void
}

// Tapping a box goes round: not played, passed, not passed.
function nextState(value: boolean | undefined): boolean | null {
  if (value === undefined) return true
  return value ? false : null
}

// Rounds down the side and categories across the top, for games played through a list of challenges.
export default function TickGrid({ sheet, breakdown, earlier, caption, onChange }: Props) {
  const rowLabel = sheet.tick_grid?.row_label ?? "Round"
  const before = tickedBoxes(sheet, earlier)
  const next = nextBox(sheet, tickedBoxes(sheet, [...earlier, breakdown]))

  function box(round: number, category: ScoresheetCategory) {
    const row = { key: gridKey(round, category.id), category, round, label: `${rowLabel} ${round + 1}, ${category.label}` }
    const stored = cellValue(breakdown, row)
    const value = typeof stored === "boolean" ? stored : undefined
    const passedBefore = value === undefined && before.has(row.key)
    const state = value === undefined ? passedBefore ? "passed in an earlier play" : "not played" : value ? "passed" : "not passed"
    return (
      <td key={category.id}>
        <button
          type="button"
          className={`scoresheet-cell tick-grid-box ${value === undefined ? passedBefore ? "before" : "" : value ? "passed" : "failed"}`}
          aria-label={`${row.label}: ${state}`}
          onClick={() => onChange(withCell(sheet, breakdown, row, nextState(value), sheet.rounds ?? 0))}
        >
          <span className="scoresheet-tick-box" aria-hidden="true">{value === false ? "✕" : value || passedBefore ? "✓" : ""}</span>
        </button>
      </td>
    )
  }

  return (
    <div className="scoresheet tick-grid">
      <p className="scoresheet-meta">
        Tap once for a tick, twice for a cross.{before.size > 0 && " Faint ticks are from earlier plays."}
      </p>
      {next && <p className="scoresheet-result" role="status">Next up: {rowLabel} {next.round + 1}, {next.category.label}</p>}
      <div className="scoresheet-scroll" role="region" aria-label={caption} tabIndex={0}>
        <table className="scoresheet-grid">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr>
              <th scope="col" className="scoresheet-corner">{rowLabel}</th>
              {sheet.categories.map((category) => <th scope="col" key={category.id}>{category.label}</th>)}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: sheet.rounds ?? 0 }, (_, round) => (
              <tr key={round}>
                <th scope="row" className="scoresheet-category">{round + 1}</th>
                {sheet.categories.map((category) => box(round, category))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
