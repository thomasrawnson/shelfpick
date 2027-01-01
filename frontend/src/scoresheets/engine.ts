// Client preview of the scoresheet engine. The server
// (backend/services/scoresheet_engine.py) is the source of truth and stores
// its own result; this mirrors it so totals and winners update as you type.
// Rules: scoresheets/SCHEMA.md.

export type WinCondition = "highest" | "lowest" | "cooperative" | "target"
export type CategoryType = "number" | "count" | "boolean"
export type CategoryScope = "once" | "per_round"

export interface ScoresheetCategory {
  id: string
  label: string
  help: string
  type: CategoryType
  points_per: number
  allow_negative: boolean
  scope: CategoryScope
  tie_break_direction?: "higher" | "lower"
  // Per-round only: a ticked per-round tick box zeroes or multiplies this round.
  zeroed_by?: string
  multiplied_by?: string
  factor?: number
}

// Bid-and-take rounds (Skull King): points depend on bid, tricks taken and cards dealt.
export interface ScoresheetContract {
  bid: string
  taken: string
  bonus?: string
  hit_per_trick: number
  miss_per_trick: number
  zero_per_card: number
  cards_dealt: Record<string, number[]>
}

export interface ScoresheetSchema {
  format_version: 1
  bgg_id: number
  name: string
  supported_players: [number, number]
  win_condition: WinCondition
  target_score?: number
  starting_score?: number
  floor?: number
  rounds: number | null
  // A grid of rounds by categories, each box ticked (true), crossed (false) or not played (null).
  tick_grid?: { row_label: string }
  categories: ScoresheetCategory[]
  tie_breakers: string[]
  contract?: ScoresheetContract
  result_bands?: { min_total: number; label: string }[]
  source: {
    rulebook_title: string
    edition_or_year: string
    url?: string
    checked_against_rulebook: boolean
  }
  notes: string
}

// A per-round list holds one entry per round; null is a round not entered yet.
export type RoundItem = number | boolean | null
export type Entry = number | boolean | RoundItem[]
export type Breakdown = Record<string, Entry>

export interface ScoredPlay {
  totals: number[]
  // 1 is first; equal ranks tie. null when there is no finishing order.
  ranks: number[] | null
  winners: number[]
  resultBand: string | null
  // Tied for the lead on a sheet that plays on: no winner yet.
  tiedLead: boolean
}

function rawItem(category: ScoresheetCategory, item: RoundItem | undefined): number {
  if (item === null || item === undefined) return 0
  if (category.type === "boolean") return item ? 1 : 0
  return item as number
}

export function rawTotal(category: ScoresheetCategory, value: Entry | undefined): number {
  if (value === undefined) return 0
  if (Array.isArray(value)) return value.reduce<number>((sum, item) => sum + rawItem(category, item), 0)
  return rawItem(category, value)
}

function ticked(scores: Breakdown, id: string | undefined, round: number): boolean {
  if (id === undefined) return false
  const flags = scores[id]
  return Array.isArray(flags) && flags[round] === true
}

// Points one per-round category scores in each round, after a bust or a multiplier.
export function roundCategoryPoints(category: ScoresheetCategory, scores: Breakdown): number[] {
  const items = scores[category.id]
  if (!Array.isArray(items)) return []
  return items.map((item, round) => {
    if (ticked(scores, category.zeroed_by, round)) return 0
    const points = rawItem(category, item) * category.points_per
    return ticked(scores, category.multiplied_by, round) ? points * (category.factor ?? 1) : points
  })
}

export function cardsDealt(sheet: ScoresheetSchema, playerCount: number): number[] {
  const dealt = sheet.contract?.cards_dealt ?? {}
  return dealt[String(playerCount)] ?? dealt.default ?? []
}

// Bid-and-take points per round; a round with a blank bid or take scores 0.
export function contractPoints(sheet: ScoresheetSchema, scores: Breakdown, playerCount: number): number[] | null {
  const contract = sheet.contract
  if (!contract) return null
  const at = (id: string | undefined, round: number) => {
    const values = id === undefined ? undefined : scores[id]
    return Array.isArray(values) ? values[round] : undefined
  }
  return cardsDealt(sheet, playerCount).map((cards, round) => {
    const bid = at(contract.bid, round)
    const taken = at(contract.taken, round)
    if (typeof bid !== "number" || typeof taken !== "number") return 0
    const bonusValue = at(contract.bonus, round)
    const bonus = typeof bonusValue === "number" ? bonusValue : 0
    if (bid === 0) return taken === 0 ? contract.zero_per_card * cards + bonus : -contract.zero_per_card * cards
    return taken === bid ? contract.hit_per_trick * bid + bonus : contract.miss_per_trick * Math.abs(bid - taken)
  })
}

export interface RoundWorking {
  categories: Record<string, number>
  contract: number | null
  total: number
}

export interface Working {
  start: number
  once: Record<string, number>
  rounds: RoundWorking[]
}

function roundLength(sheet: ScoresheetSchema, scores: Breakdown): number {
  if (sheet.rounds !== null) return sheet.rounds
  const lengths = sheet.categories
    .filter((category) => category.scope === "per_round")
    .map((category) => {
      const value = scores[category.id]
      return Array.isArray(value) ? value.length : 0
    })
  return Math.max(0, ...lengths)
}

// The calculation behind a total: the starting amount, once-category points and each round's points.
export function working(sheet: ScoresheetSchema, scores: Breakdown, playerCount: number): Working {
  const contract = contractPoints(sheet, scores, playerCount)
  const perRound = sheet.categories.filter((category) => category.scope === "per_round")
  const points = new Map(perRound.map((category) => [category.id, roundCategoryPoints(category, scores)]))
  const rounds = Array.from({ length: roundLength(sheet, scores) }, (_, round): RoundWorking => {
    const categories = Object.fromEntries(perRound.map((category) => [category.id, points.get(category.id)?.[round] ?? 0]))
    const contractRound = contract ? contract[round] ?? 0 : null
    const total = Object.values(categories).reduce((sum, value) => sum + value, 0) + (contractRound ?? 0)
    return { categories, contract: contractRound, total }
  })
  const once = Object.fromEntries(sheet.categories
    .filter((category) => category.scope === "once")
    .map((category) => [category.id, rawTotal(category, scores[category.id]) * category.points_per]))
  return { start: sheet.starting_score ?? 0, once, rounds }
}

export function playerTotal(sheet: ScoresheetSchema, scores: Breakdown, playerCount = 1): number {
  const result = working(sheet, scores, playerCount)
  return result.start
    + Object.values(result.once).reduce((sum, value) => sum + value, 0)
    + result.rounds.reduce((sum, round) => sum + round.total, 0)
}

// Problems the grid can't catch cell by cell: a balance below the floor, or a bid above the cards dealt.
export function sheetProblems(sheet: ScoresheetSchema, scores: Breakdown, playerCount: number): string[] {
  const problems: string[] = []
  if (sheet.contract) {
    const dealt = cardsDealt(sheet, playerCount)
    for (const id of [sheet.contract.bid, sheet.contract.taken]) {
      const values = scores[id]
      if (!Array.isArray(values)) continue
      const label = sheet.categories.find((category) => category.id === id)?.label ?? id
      values.forEach((item, round) => {
        if (typeof item === "number" && dealt[round] !== undefined && item > dealt[round]) {
          problems.push(`Round ${round + 1} deals ${dealt[round]} ${dealt[round] === 1 ? "card" : "cards"}, so ${label.toLowerCase()} can't be ${item}.`)
        }
      })
    }
  }
  if (sheet.floor !== undefined) {
    let balance = sheet.starting_score ?? 0
    working(sheet, scores, playerCount).rounds.forEach((round, index) => {
      balance += round.total
      if (balance < sheet.floor!) {
        problems.push(`Round ${index + 1} takes the total below ${sheet.floor}. Enter what was actually paid: it can't go below ${sheet.floor}.`)
      }
    })
  }
  return problems
}

export function resultBand(sheet: ScoresheetSchema, total: number): string | null {
  if (!sheet.result_bands?.length) return null
  const bands = [...sheet.result_bands].sort((a, b) => b.min_total - a.min_total)
  return bands.find((band) => total >= band.min_total)?.label ?? null
}

function orderingKey(sheet: ScoresheetSchema, scores: Breakdown, total: number, reached: boolean): number[] {
  const key = [reached ? 0 : 1, sheet.win_condition === "lowest" ? total : -total]
  for (const id of sheet.tie_breakers) {
    if (id === "shared" || id === "play_on") break
    const category = sheet.categories.find((item) => item.id === id)
    if (!category) break
    const raw = rawTotal(category, scores[id])
    key.push(category.tie_break_direction === "lower" ? raw : -raw)
  }
  return key
}

function compareKeys(a: number[], b: number[]): number {
  for (let index = 0; index < Math.max(a.length, b.length); index += 1) {
    const difference = (a[index] ?? 0) - (b[index] ?? 0)
    if (difference !== 0) return difference
  }
  return 0
}

export function scorePlay(sheet: ScoresheetSchema, players: Breakdown[]): ScoredPlay {
  const totals = players.map((scores) => playerTotal(sheet, scores, players.length))
  if (sheet.win_condition === "cooperative") {
    return { totals, ranks: null, winners: [], resultBand: totals.length ? resultBand(sheet, totals[0]) : null, tiedLead: false }
  }
  const reached = totals.map((total) => sheet.win_condition !== "target" || total >= (sheet.target_score ?? 0))
  if (players.length < 2 || !reached.some(Boolean)) {
    return { totals, ranks: null, winners: [], resultBand: null, tiedLead: false }
  }
  const keys = players.map((scores, index) => orderingKey(sheet, scores, totals[index], reached[index]))
  const ranks = keys.map((key) => 1 + keys.filter((other) => compareKeys(other, key) < 0).length)
  const leaders = ranks.flatMap((rank, index) => (rank === 1 ? [index] : []))
  if (leaders.length > 1 && sheet.tie_breakers.includes("play_on")) {
    return { totals, ranks: null, winners: [], resultBand: null, tiedLead: true }
  }
  return { totals, ranks, winners: leaders, resultBand: null, tiedLead: false }
}

export function targetReached(sheet: ScoresheetSchema, total: number): boolean | null {
  if (sheet.win_condition !== "target") return null
  return total >= (sheet.target_score ?? 0)
}

// One editable cell of the grid: a once-scope category, or one round of a
// per-round category.
export interface SheetRow {
  key: string
  category: ScoresheetCategory
  round: number | null
  label: string
  // The last cell of its round in a round-by-round sheet: the round score follows it.
  endsRound?: boolean
}

// Sheets whose entries in a round depend on each other (a bust, a ×2 card, a bid)
// are laid out round by round instead of category by category.
export function roundByRound(sheet: ScoresheetSchema): boolean {
  return sheet.contract !== undefined
    || sheet.categories.some((category) => category.zeroed_by !== undefined || category.multiplied_by !== undefined)
}

// Rounds shown in a round-by-round sheet: the fixed count, or the most any category has.
export function sharedRoundCount(sheet: ScoresheetSchema, roundCounts: Record<string, number>): number {
  return sheet.rounds ?? Math.max(1, ...Object.values(roundCounts))
}

export function sheetRows(sheet: ScoresheetSchema, roundCounts: Record<string, number>): SheetRow[] {
  const once = sheet.categories
    .filter((category) => category.scope === "once")
    .map((category): SheetRow => ({ key: category.id, category, round: null, label: category.label }))
  if (roundByRound(sheet)) {
    const perRound = sheet.categories.filter((category) => category.scope === "per_round")
    const rounds = Array.from({ length: sharedRoundCount(sheet, roundCounts) }, (_, round) =>
      perRound.map((category, index): SheetRow => ({
        key: `${category.id}:${round}`,
        category,
        round,
        label: `Round ${round + 1} · ${category.label}`,
        endsRound: index === perRound.length - 1,
      })))
    return [...once, ...rounds.flat()]
  }
  return sheet.categories.flatMap((category): SheetRow[] => {
    if (category.scope === "once") {
      return [{ key: category.id, category, round: null, label: category.label }]
    }
    const count = sheet.rounds ?? roundCounts[category.id] ?? 1
    return Array.from({ length: count }, (_, round) => ({
      key: `${category.id}:${round}`,
      category,
      round,
      label: `${category.label} · round ${round + 1}`,
    }))
  })
}

export type GridCell = { row: number; column: number }

// The order the keypad's Next follows. A round is filled in across the players
// before the next one; end-of-game categories are filled in one player at a time.
// Tick boxes have no keypad, so they are left out.
export function entryOrder(rows: SheetRow[], columnCount: number): GridCell[] {
  const columns = Array.from({ length: columnCount }, (_, column) => column)
  const order: GridCell[] = []
  let start = 0
  while (start < rows.length) {
    const perRound = rows[start].round !== null
    let end = start + 1
    while (end < rows.length && (rows[end].round !== null) === perRound) end += 1
    const block = Array.from({ length: end - start }, (_, index) => start + index)
      .filter((row) => rows[row].category.type !== "boolean")
    order.push(...(perRound
      ? block.flatMap((row) => columns.map((column) => ({ row, column })))
      : columns.flatMap((column) => block.map((row) => ({ row, column })))))
    start = end
  }
  return order
}

// The number of rounds shown for an open-ended per-round category.
export function openRoundCount(breakdowns: Breakdown[], categoryId: string): number {
  const lengths = breakdowns.map((scores) => {
    const value = scores[categoryId]
    return Array.isArray(value) ? value.length : 0
  })
  return Math.max(1, ...lengths)
}

// undefined when the cell is empty, including a blank round.
export function cellValue(scores: Breakdown, row: SheetRow): number | boolean | undefined {
  const value = scores[row.category.id]
  if (row.round === null) return Array.isArray(value) ? undefined : value
  if (!Array.isArray(value)) return undefined
  return value[row.round] ?? undefined
}

// A blank round is null, never 0; an unticked box is false, except in a tick grid where false is a cross.
function blankFor(sheet: ScoresheetSchema, category: ScoresheetCategory): RoundItem {
  return category.type === "boolean" && !sheet.tick_grid ? false : null
}

export function withCell(
  sheet: ScoresheetSchema,
  scores: Breakdown,
  row: SheetRow,
  value: number | boolean | null,
  roundCount: number,
): Breakdown {
  const next = { ...scores }
  if (row.round === null) {
    if (value === null) delete next[row.category.id]
    else next[row.category.id] = value
    return next
  }
  const length = sheet.rounds ?? roundCount
  const current: RoundItem[] = Array.isArray(next[row.category.id]) ? [...(next[row.category.id] as RoundItem[])] : []
  while (current.length < length) current.push(blankFor(sheet, row.category))
  current[row.round] = value ?? blankFor(sheet, row.category)
  next[row.category.id] = current
  return next
}

// Entries the server accepts: per-round lists sized to the round count, blanks kept as blanks.
export function completeBreakdown(sheet: ScoresheetSchema, scores: Breakdown, roundCounts: Record<string, number>): Breakdown {
  const complete: Breakdown = {}
  const shared = roundByRound(sheet) ? sharedRoundCount(sheet, roundCounts) : null
  for (const category of sheet.categories) {
    const value = scores[category.id]
    if (category.scope === "per_round") {
      const length = sheet.rounds ?? shared ?? roundCounts[category.id] ?? 1
      const rounds: RoundItem[] = Array.isArray(value) ? value.slice(0, length) : []
      while (rounds.length < length) rounds.push(blankFor(sheet, category))
      complete[category.id] = rounds
    } else if (value !== undefined) {
      complete[category.id] = value
    }
  }
  return complete
}

// A sheet with nothing but blanks has not been filled in.
export function hasEntry(scores: Breakdown): boolean {
  return Object.values(scores).some((value) => !Array.isArray(value) || value.some((item) => item !== null))
}

export function gridKey(round: number, categoryId: string): string {
  return `${round}:${categoryId}`
}

// The boxes of a tick grid that are ticked in any of these plays.
export function tickedBoxes(sheet: ScoresheetSchema, plays: Breakdown[]): Set<string> {
  const boxes = new Set<string>()
  for (const scores of plays) {
    for (const category of sheet.categories) {
      const value = scores[category.id]
      if (Array.isArray(value)) value.forEach((item, round) => { if (item === true) boxes.add(gridKey(round, category.id)) })
    }
  }
  return boxes
}

// Where to carry on: the box after the last one ticked, reading row by row. null once the last box is ticked.
export function nextBox(sheet: ScoresheetSchema, ticked: Set<string>): { round: number; category: ScoresheetCategory } | null {
  const boxes = Array.from({ length: sheet.rounds ?? 0 }, (_, round) => sheet.categories.map((category) => ({ round, category }))).flat()
  // Not findLastIndex: iOS before 15.4 lacks it.
  const last = boxes.map((box) => ticked.has(gridKey(box.round, box.category.id))).lastIndexOf(true)
  return boxes[last + 1] ?? null
}

export function cellProblem(category: ScoresheetCategory, value: number): string | null {
  if (!Number.isFinite(value) || Math.abs(value) > 1_000_000) return "That number is too large."
  if (category.type === "count" && (value < 0 || !Number.isInteger(value))) return "Enter a whole number, 0 or more."
  if (category.type === "number" && value < 0 && !category.allow_negative) return "This category can't be negative."
  return null
}
