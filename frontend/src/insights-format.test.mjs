import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import { after, before, test } from "node:test"
import { createServer } from "vite"

let server
let durationCoverageCopy
let formatRecordedHours
let winRateCopy
let playerWinRateCopy
let decidedWinRateCopy
let countCopy
let orderPlayers
let playerStatsLabel
let savedPlayerId

before(async () => {
  server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom" })
  const helpers = await server.ssrLoadModule("/src/insights-format.ts")
  durationCoverageCopy = helpers.durationCoverageCopy
  formatRecordedHours = helpers.formatRecordedHours
  winRateCopy = helpers.winRateCopy
  playerWinRateCopy = helpers.playerWinRateCopy
  decidedWinRateCopy = helpers.decidedWinRateCopy
  countCopy = helpers.countCopy
  orderPlayers = helpers.orderPlayers
  playerStatsLabel = helpers.playerStatsLabel
  savedPlayerId = helpers.savedPlayerId
})

after(async () => { await server?.close() })

test("recorded hours preserve missing, genuine zero and larger totals", () => {
  assert.equal(formatRecordedHours(null), "—")
  assert.equal(formatRecordedHours(0), "0.0")
  assert.equal(formatRecordedHours(90), "1.5")
  assert.equal(formatRecordedHours(720), "12")
})

test("duration coverage distinguishes absent, partial and complete recording", () => {
  assert.equal(durationCoverageCopy(3, 0), "Play time not recorded")
  assert.equal(durationCoverageCopy(839, 612), "Timed on 612 of 839 plays")
  assert.equal(durationCoverageCopy(3, 3), null)
  assert.equal(durationCoverageCopy(0, 0), null)
})

test("win rate has an unavailable state when no outcome is determinable", () => {
  assert.equal(winRateCopy(null), "—")
  assert.equal(winRateCopy(0), "0%")
  assert.equal(winRateCopy(66.7), "66.7%")
})

test("Stats player win rate is wins over decided plays, formatted like the player profile", () => {
  // Same text as the profile for the same numbers (profile: 66.7%).
  assert.equal(playerWinRateCopy(2, 3), winRateCopy(66.7))
  assert.equal(playerWinRateCopy(2, 3), "66.7%")
  assert.equal(playerWinRateCopy(301, 790), "38.1%")
  assert.equal(playerWinRateCopy(0, 140), "0%")
  // No decided plays (every result unknown): a dash, not 0%.
  assert.equal(playerWinRateCopy(0, 0), "—")
})

test("a game's win rate names its decided-play denominator", () => {
  assert.equal(decidedWinRateCopy(50, 4), "50% of 4 decided")
  assert.equal(decidedWinRateCopy(66.7, 3), "66.7% of 3 decided")
  assert.equal(decidedWinRateCopy(0, 1), "0% of 1 decided")
  assert.equal(decidedWinRateCopy(null, 0), "No decided plays")
  assert.equal(decidedWinRateCopy(null, 2), "No decided plays")
  assert.equal(countCopy(1, "play", "plays"), "1 play")
  assert.equal(countCopy(0, "win", "wins"), "0 wins")
})

test("All players lists you first, then everyone A to Z", () => {
  const players = [{ id: 3, name: "Zoe" }, { id: 1, name: "Morgan" }, { id: 2, name: "Ann" }]
  assert.deepEqual(orderPlayers(players, 1).map((player) => player.name), ["Morgan", "Ann", "Zoe"])
  assert.deepEqual(orderPlayers(players, null).map((player) => player.name), ["Ann", "Morgan", "Zoe"])
  assert.equal(playerStatsLabel(" Sam "), "See Sam's stats")
  // Plays saved on the device before player ids existed are not linked.
  assert.equal(savedPlayerId({ player_id: 4 }), 4)
  assert.equal(savedPlayerId({ player_id: null }), null)
  assert.equal(savedPlayerId({}), null)
})

test("Insights uses historical scope, accurate labels and recoverable states", async () => {
  const insights = await readFile(new URL("./components/InsightsView.tsx", import.meta.url), "utf8")
  const title = await readFile(new URL("./components/stats/StatsTitle.tsx", import.meta.url), "utf8")
  const player = await readFile(new URL("./components/players/PlayerProfile.tsx", import.meta.url), "utf8")

  assert.match(insights, /historical_played_games_count/)
  assert.match(insights, /Owned games played/)
  assert.match(insights, /Games in history/)
  assert.match(insights, /Favourite game/)
  assert.doesNotMatch(insights, /Most played together|marked winner|>Insights</)
  assert.match(insights, /<StatsTitle \/>/)
  assert.match(title, /title = "Stats"/)
  assert.match(title, /<h1>\{title\}<\/h1>/)
  assert.match(insights, /scope="col">Win rate</)
  assert.match(insights, /Play time not recorded|durationCoverageCopy/)
  assert.match(insights, />\s*Retry\s*</)
  assert.doesNotMatch(insights, /Players’ favourites/)

  assert.match(player, /No decided outcomes/)
  assert.match(player, /Outcome not recorded/)
  assert.match(player, /outcomeLabels/)
  assert.doesNotMatch(player, /\{stats\.win_rate\}%/)
})
