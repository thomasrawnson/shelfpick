import assert from "node:assert/strict"
import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { after, before, test } from "node:test"
import { createServer } from "vite"

const sheetsDir = join(import.meta.dirname, "../../scoresheets")
const read = (...parts) => JSON.parse(readFileSync(join(sheetsDir, ...parts), "utf8"))
const templates = new Map(
  readdirSync(join(sheetsDir, "templates")).filter((name) => name.endsWith(".json"))
    .map((name) => read("templates", name)).map((template) => [template.bgg_id, template]),
)

let server
let engine
let math
let builder

before(async () => {
  server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom" })
  engine = await server.ssrLoadModule("/src/scoresheets/engine.ts")
  math = await server.ssrLoadModule("/src/scoresheets/math-input.ts")
  builder = await server.ssrLoadModule("/src/scoresheets/builder.ts")
})

after(async () => { await server?.close() })

test("the preview engine reproduces every SCORE-00 fixture", () => {
  const fixtures = readdirSync(join(sheetsDir, "fixtures")).filter((name) => name.endsWith(".json"))
  assert.ok(fixtures.length >= 25)
  for (const name of fixtures) {
    const fixture = read("fixtures", name)
    const sheet = templates.get(fixture.bgg_id)
    const scored = engine.scorePlay(sheet, fixture.players.map((player) => player.scores))
    const names = fixture.players.map((player) => player.name)
    assert.deepEqual(Object.fromEntries(names.map((player, index) => [player, scored.totals[index]])), fixture.expected.totals, name)
    assert.deepEqual(scored.winners.map((index) => names[index]).sort(), [...fixture.expected.winner].sort(), name)
    if (fixture.expected.result_band) assert.equal(scored.resultBand, fixture.expected.result_band, name)
    assert.equal(scored.tiedLead, fixture.expected.tied_lead ?? false, name)
  }
})

const sheet = (extra = {}) => ({
  format_version: 1, bgg_id: 1, name: "T", supported_players: [1, 6], win_condition: "highest", rounds: null,
  categories: [
    { id: "points", label: "Points", help: "x", type: "number", points_per: 1, allow_negative: true, scope: "once" },
    { id: "coins", label: "Coins", help: "x", type: "count", points_per: 0, allow_negative: false, scope: "once" },
  ],
  tie_breakers: [], source: { rulebook_title: "x", edition_or_year: "x", checked_against_rulebook: false }, notes: "",
  ...extra,
})

test("ranks share ties, honour tie-breakers and lowest-wins", () => {
  assert.deepEqual(engine.scorePlay(sheet(), [{ points: 3 }, { points: 3 }, { points: 1 }]).ranks, [1, 1, 3])
  assert.deepEqual(engine.scorePlay(sheet({ tie_breakers: ["coins"] }), [{ points: 3, coins: 1 }, { points: 3, coins: 2 }]).ranks, [2, 1])
  assert.deepEqual(engine.scorePlay(sheet({ win_condition: "lowest" }), [{ points: -2 }, { points: 5 }]).winners, [0])
  const coop = engine.scorePlay(sheet({ win_condition: "cooperative", result_bands: [{ min_total: 0, label: "Ok" }] }), [{ points: 4 }])
  assert.deepEqual([coop.winners, coop.ranks, coop.resultBand], [[], null, "Ok"])
  const target = engine.scorePlay(sheet({ win_condition: "target", target_score: 10 }), [{ points: 9 }, { points: 4 }])
  assert.deepEqual([target.winners, target.ranks], [[], null])
})

test("per-round cells pad to the round count with blanks, never 0", () => {
  const rounds = sheet({ rounds: 3, categories: [{ id: "r", label: "R", help: "x", type: "number", points_per: 1, allow_negative: false, scope: "per_round" }] })
  const rows = engine.sheetRows(rounds, {})
  assert.deepEqual(rows.map((row) => row.label), ["R · round 1", "R · round 2", "R · round 3"])
  const filled = engine.withCell(rounds, {}, rows[1], 7, 3)
  assert.deepEqual(filled, { r: [null, 7, null] })
  assert.equal(engine.cellValue(filled, rows[0]), undefined)
  assert.equal(engine.playerTotal(rounds, filled), 7)
  assert.deepEqual(engine.withCell(rounds, filled, rows[1], null, 3), { r: [null, null, null] })
  assert.deepEqual(engine.completeBreakdown(rounds, {}, {}), { r: [null, null, null] })
  assert.equal(engine.cellProblem(rounds.categories[0], -1), "This category can't be negative.")
})

test("Flip 7 lays out round by round, applies bust and ×2, and a tied lead plays on", () => {
  const flip = templates.get(420087)
  assert.equal(engine.roundByRound(flip), true)
  const rows = engine.sheetRows(flip, { numbers: 2, modifiers: 1, doubler: 1, flip_seven: 1, bust: 1 })
  assert.deepEqual(rows.slice(0, 6).map((row) => row.label), [
    "Round 1 · Number cards", "Round 1 · Bonus cards", "Round 1 · ×2 card", "Round 1 · Seven numbers", "Round 1 · Bust",
    "Round 2 · Number cards",
  ])
  assert.deepEqual(rows.filter((row) => row.endsRound).map((row) => row.key), ["bust:0", "bust:1"])
  const round = { numbers: [28], modifiers: [4], doubler: [true], flip_seven: [true], bust: [false] }
  assert.equal(engine.playerTotal(flip, round), 75)
  assert.equal(engine.playerTotal(flip, { ...round, bust: [true] }), 0)
  assert.deepEqual(engine.working(flip, round, 3).rounds[0].categories, { numbers: 56, modifiers: 4, doubler: 0, flip_seven: 15, bust: 0 })
  const high = { numbers: [205], modifiers: [0], doubler: [false], flip_seven: [false], bust: [false] }
  const tied = engine.scorePlay(flip, [high, high, round])
  assert.deepEqual([tied.tiedLead, tied.winners, tied.ranks], [true, [], null])
  // Every per-round list grows together when a round is added.
  assert.deepEqual(engine.completeBreakdown(flip, { numbers: [3] }, { numbers: 2, modifiers: 1 }), {
    numbers: [3, null], modifiers: [null, null], doubler: [false, false], flip_seven: [false, false], bust: [false, false],
  })
})

test("the maths keyboard evaluates safely with precedence", () => {
  assert.equal(math.evaluateExpression("12+7*2"), 26)
  assert.equal(math.evaluateExpression("12+7×2"), 26)
  assert.equal(math.evaluateExpression("−3+10"), 7)
  assert.equal(math.evaluateExpression("5*-2"), -10)
  assert.equal(math.evaluateExpression("0.1+0.2"), 0.3)
  assert.equal(math.evaluateExpression("12+"), null)
  assert.equal(math.evaluateExpression("alert(1)"), null)
  assert.equal(math.evaluateExpression("2**3"), null)
  assert.equal(math.evaluateExpression("(1+2)"), null)
  assert.equal(math.evaluateExpression(""), null)
})

test("key presses build a valid expression", () => {
  const press = (keys) => keys.reduce((text, key) => math.applyKey(text, key), "")
  assert.equal(press(["1", "2", "+", "7", "*", "2"]), "12+7*2")
  assert.equal(press(["5", "+", "*"]), "5*")
  assert.equal(press(["5", "*", "-", "2"]), "5*-2")
  assert.equal(press(["+", "-", "3"]), "-3")
  assert.equal(press([".", "5", "."]), "0.5")
  assert.equal(press(["1", "2", "backspace"]), "1")
  assert.equal(math.speakExpression("12+7*2"), "12 plus 7 times 2")
  assert.equal(math.speakExpression("-3-2"), "minus 3 minus 2")
})

test("the builder makes a valid format-1 schema with stable ids", () => {
  const draft = builder.emptyDraft("Lantern Grove")
  draft.categories = [
    { ...builder.newCategory("Gems"), type: "count", pointsPer: "3" },
    { ...builder.newCategory("Gems"), perRound: true },
    { ...builder.newCategory("2nd place bonus"), type: "boolean", pointsPer: "5", perRound: true },
  ]
  draft.tieBreakers = [draft.categories[0].key]
  const built = builder.schemaFromDraft(draft, 42)
  assert.equal(built.ok, true)
  const { schema } = built
  assert.deepEqual(schema.categories.map((category) => category.id), ["gems", "gems_2", "c_2nd_place_bonus"])
  assert.equal(schema.categories[2].scope, "once")
  assert.deepEqual(schema.tie_breakers, ["gems", "shared"])
  assert.equal(schema.source.checked_against_rulebook, false)
  const again = builder.schemaFromDraft(builder.draftFromSchema(schema), 42)
  assert.deepEqual(again.schema, schema)

  assert.equal(builder.schemaFromDraft({ ...draft, name: " " }, 42).ok, false)
  assert.equal(builder.schemaFromDraft({ ...draft, winCondition: "target" }, 42).ok, false)
  const coop = builder.schemaFromDraft({ ...draft, winCondition: "cooperative" }, 42)
  assert.deepEqual(coop.schema.tie_breakers, [])
})

test("Hot Streak shows the $10 start, refuses a balance below $0 and shares a tie", () => {
  const hot = templates.get(446497)
  assert.equal(engine.roundByRound(hot), false)
  assert.equal(engine.playerTotal(hot, { cash: [3, -3, 7] }), 17)
  assert.deepEqual(engine.sheetProblems(hot, { cash: [-7, -3, null] }, 2), [])
  assert.deepEqual(engine.sheetProblems(hot, { cash: [-7, -5, 5] }, 2), [
    "Round 2 takes the total below 0. Enter what was actually paid: it can't go below 0.",
  ])
  const tie = engine.scorePlay(hot, [{ cash: [3, -3, 7] }, { cash: [6, -2, 3] }])
  assert.deepEqual([tie.winners, tie.tiedLead], [[0, 1], false])
})

test("Skull King scores bids against cards dealt, shows its working and plays on from a tie", () => {
  const skull = templates.get(150145)
  const round = (number, bid, taken, bonus = null) => {
    const blank = () => Array(10).fill(null)
    const scores = { bid: blank(), taken: blank(), bonus: blank() }
    scores.bid[number - 1] = bid
    scores.taken[number - 1] = taken
    scores.bonus[number - 1] = bonus
    return scores
  }
  assert.equal(engine.roundByRound(skull), true)
  assert.equal(engine.playerTotal(skull, round(5, 0, 0), 4), 50)
  assert.equal(engine.playerTotal(skull, round(5, 0, 2), 4), -50)
  assert.equal(engine.playerTotal(skull, round(3, 2, 3, 20), 4), -10)
  assert.equal(engine.playerTotal(skull, round(3, 2, 2, 20), 4), 60)
  assert.equal(engine.playerTotal(skull, round(10, 0, 0), 8), 80)
  assert.equal(engine.working(skull, round(3, 2, 2, 20), 4).rounds[2].contract, 60)
  assert.deepEqual(engine.sheetProblems(skull, round(9, 9, 0), 8), ["Round 9 deals 8 cards, so bid can't be 9."])
  const rows = engine.sheetRows(skull, {})
  assert.deepEqual(rows.slice(0, 3).map((row) => row.label), ["Round 1 · Bid", "Round 1 · Tricks won", "Round 1 · Bonus"])
  assert.equal(rows.length, 30)
  const tie = engine.scorePlay(skull, [round(4, 2, 2), round(4, 2, 2), round(1, 0, 1)])
  assert.deepEqual([tie.tiedLead, tie.winners, tie.ranks], [true, [], null])
})

test("Next goes across the players in a round, and down the categories for end-of-game scores", () => {
  const cells = (sheet, columns, counts = {}) => {
    const rows = engine.sheetRows(sheet, counts)
    return engine.entryOrder(rows, columns).map(({ row, column }) => `${rows[row].key}/${column}`)
  }
  assert.deepEqual(cells(templates.get(446497), 3), [
    "cash:0/0", "cash:0/1", "cash:0/2", "cash:1/0", "cash:1/1", "cash:1/2", "cash:2/0", "cash:2/1", "cash:2/2",
  ])
  const wingspan = templates.get(266192).categories.map((category) => category.id)
  assert.deepEqual(cells(templates.get(266192), 2), [0, 1].flatMap((column) => wingspan.map((id) => `${id}/${column}`)))
  // A bid is entered for everyone before the tricks taken, one round at a time.
  assert.deepEqual(cells(templates.get(150145), 2).slice(0, 4).map((cell) => cell.split("/")[1]), ["0", "1", "0", "1"])
  // Every number cell is visited exactly once on every built-in sheet; ticks never are.
  for (const sheet of templates.values()) {
    const rows = engine.sheetRows(sheet, {})
    const visited = engine.entryOrder(rows, 3).map(({ row, column }) => `${row}:${column}`)
    const expected = rows.flatMap((row, index) => row.category.type === "boolean" ? [] : [0, 1, 2].map((column) => `${index}:${column}`))
    assert.deepEqual([...visited].sort(), expected.sort(), sheet.name)
  }
})

test("a tick grid keeps ticks, crosses and blanks apart and knows where to carry on", () => {
  const sheet = templates.get(440540)
  const row = (round, index) => ({ key: "", category: sheet.categories[index], round, label: "" })
  let scores = engine.withCell(sheet, {}, row(1, 2), false, 10)
  assert.equal(scores.clock_3[0], null)
  assert.equal(engine.cellValue(scores, row(1, 2)), false)
  scores = engine.withCell(sheet, scores, row(1, 3), true, 10)
  assert.deepEqual(engine.completeBreakdown(sheet, scores, {}).clock_1, Array(10).fill(null))
  assert.equal(engine.scorePlay(sheet, [scores]).totals[0], 1)

  const next = (plays) => engine.nextBox(sheet, engine.tickedBoxes(sheet, plays))
  assert.deepEqual([next([]).round, next([]).category.id], [0, "clock_1"])
  // A cross in the middle does not hold up the next chapter.
  assert.deepEqual([next([scores]).round, next([scores]).category.id], [2, "clock_1"])
  const last = engine.withCell(sheet, {}, row(9, 3), true, 10)
  assert.equal(next([scores, last]), null)

  assert.equal(engine.hasEntry(engine.withCell(sheet, {}, row(0, 0), null, 10)), false)
  assert.equal(engine.hasEntry(scores), true)
})
