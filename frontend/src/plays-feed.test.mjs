import assert from "node:assert/strict"
import test from "node:test"

import {
  feedGames, feedPlayers, filterFeed, groupFeed, monthSummary, namesThatFit, NO_FILTERS, playLine, playSummary, sortFeed, winnersLabel,
} from "./plays-feed.ts"

const game = (bgg_id, name) => ({ bgg_id, name })
const play = (id, played_at, names = [], extra = {}) => ({
  id, played_at, player_count: names.length, duration_minutes: null, outcome_type: "competitive",
  coop_result: null, participants: names.map(name => ({ id: 1, name, outcome: "none" })), ...extra,
})
const entries = [
  { game: game(1, "Alpha"), play: play(1, "2026-11-01T12:00:00Z", ["Ann", "Bob"]) },
  { game: game(2, "Beta"), play: play(2, "2026-11-15T12:00:00Z", ["Ann"]) },
  { game: game(1, "Alpha"), play: play(3, "2026-03-02T12:00:00Z", ["Cleo"]) },
]
const now = new Date("2026-11-17T12:00:00Z")

test("sorts newest first and filters by game, player and date", () => {
  assert.deepEqual(sortFeed(entries).map(e => e.play.id), [2, 1, 3])
  assert.deepEqual(filterFeed(entries, { ...NO_FILTERS, bggId: 1 }, now).map(e => e.play.id), [1, 3])
  assert.deepEqual(filterFeed(entries, { ...NO_FILTERS, player: "Ann" }, now).map(e => e.play.id), [1, 2])
  assert.deepEqual(filterFeed(entries, { ...NO_FILTERS, range: "30d" }, now).map(e => e.play.id), [1, 2])
  assert.deepEqual(filterFeed(entries, { ...NO_FILTERS, range: "year" }, now).map(e => e.play.id), [1, 2, 3])
  assert.deepEqual(filterFeed(entries, { bggId: 1, player: "Ann", range: "30d" }, now).map(e => e.play.id), [1])
})

test("lists distinct players and games alphabetically and groups by month", () => {
  assert.deepEqual(feedPlayers(entries), ["Ann", "Bob", "Cleo"])
  assert.deepEqual(feedGames(entries).map(g => g.name), ["Alpha", "Beta"])
  const groups = groupFeed(sortFeed(entries), "en-GB")
  assert.deepEqual(groups.map(g => g.key), ["2026-11", "2026-03"])
  assert.deepEqual(groups[0].days.map(day => day.label), ["Sunday 15", "Sunday 1"])
})

test("winner labels cover competitive, co-op and unscored plays", () => {
  assert.equal(winnersLabel(play(1, "2026-01-01", ["Ann"], { participants: [{ id: 1, name: "Ann", outcome: "win" }] })), "Won by Ann")
  assert.equal(winnersLabel(play(2, "2026-01-01", [], { outcome_type: "cooperative", coop_result: "won" })), "Won together")
  assert.equal(winnersLabel(play(3, "2026-01-01", ["Ann"])), null)
})

test("a row's facts leave out a missing time", () => {
  assert.equal(playSummary(play(1, "2026-01-01", ["Ann"], { duration_minutes: 40 })), "1 player · 40 min")
  assert.equal(playSummary(play(2, "2026-01-01", ["Ann", "Bob"])), "2 players")
})

test("SP-UI-02 counting rule: every play counts, off-shelf plays keep their game summary", async () => {
  const { feedEntries } = await import("./plays-feed.ts")
  const shelf = [{ bgg_id: 1, name: "Alpha" }]
  const plays = [
    { ...play(1, "2026-11-01T12:00:00Z", ["Ann"]), bgg_id: 1, game: { bgg_id: 1, name: "Alpha", thumbnail_url: null, image_url: null, is_expansion: false, on_shelf: true } },
    { ...play(2, "2026-11-02T12:00:00Z", ["Ann"]), bgg_id: 9, game: { bgg_id: 9, name: "Sold Game", thumbnail_url: "t.png", image_url: null, is_expansion: false, on_shelf: false } },
    { ...play(3, "2026-11-03T12:00:00Z", ["Bob"]), bgg_id: 7, game: { bgg_id: 7, name: "An Expansion", thumbnail_url: null, image_url: null, is_expansion: true, on_shelf: true } },
  ]
  const feed = feedEntries(shelf, plays)
  // The Plays count equals the /plays total (and Stats' total plays).
  assert.equal(feed.length, plays.length)
  assert.deepEqual(feed.map(entry => [entry.game.name, entry.onShelf]), [
    ["An Expansion", false], ["Sold Game", false], ["Alpha", true],
  ])
  assert.equal(feed[1].game.thumbnail_url, "t.png")
})

test("Log play offers owned and played games once each, most recently played first", async () => {
  const { loggableGames, matchLoggable } = await import("./plays-feed.ts")
  const owned = (bgg_id, name) => ({ bgg_id, name, owned: true })
  const shelf = [owned(1, "Wingspan"), owned(2, "Azul"), owned(3, "Skull King")]
  const played = [
    { game: { bgg_id: 9, name: "Flip 7", owned: false }, play: play(10, "2026-12-19T20:00:00Z") },
    { game: shelf[2], play: play(11, "2026-12-01T20:00:00Z") },
    { game: shelf[2], play: play(12, "2026-12-18T20:00:00Z") },
    { game: { bgg_id: 9, name: "Flip 7", owned: false }, play: play(13, "2026-11-01T20:00:00Z") },
  ]
  const list = loggableGames(shelf, played)
  assert.deepEqual(list.map(item => [item.game.name, item.owned, item.lastPlayedAt]), [
    ["Flip 7", false, "2026-12-19T20:00:00Z"],
    ["Skull King", true, "2026-12-18T20:00:00Z"],
    ["Azul", true, null],
    ["Wingspan", true, null],
  ])
  assert.deepEqual(matchLoggable(list, "  FLIP ").map(item => item.game.bgg_id), [9])
  assert.equal(matchLoggable(list, "").length, 4)
  assert.deepEqual(matchLoggable(list, "nothing"), [])
})

test("log play leaves out owned expansions unless they were already played", async () => {
  const { loggableGames } = await import("./plays-feed.ts")
  const unplayed = { bgg_id: 5, name: "Branch & Claw", owned: true, is_expansion: true }
  const played = { bgg_id: 6, name: "Jagged Earth", owned: true, is_expansion: true }
  const list = loggableGames([unplayed, played], [{ game: played, play: play(10, "2026-12-19T20:00:00Z") }])
  assert.deepEqual(list.map(item => [item.game.name, item.owned]), [["Jagged Earth", true]])
})

test("a game known only from a play keeps its name and covers and is not owned", async () => {
  const { playedGame } = await import("./plays-feed.ts")
  const game = playedGame({ ...play(1, "2026-12-19T20:00:00Z"), bgg_id: 9, game: { bgg_id: 9, name: "Flip 7", thumbnail_url: "t.png", image_url: "i.png" } })
  assert.equal(game.name, "Flip 7")
  assert.equal(game.owned, false)
  assert.equal(game.thumbnail_url, "t.png")
  assert.equal(playedGame({ ...play(2, "2026-12-19T20:00:00Z"), bgg_id: 4, game: null }).name, "Unknown game")
})

test("a tie for first reads as a draw in the feed, not as two winners (SP-GAME-NIGHT-02)", () => {
  const tied = play(9, "2026-12-22", ["Robyn", "Pip"], { participants: [
    { id: 1, name: "Robyn", outcome: "draw" }, { id: 2, name: "Pip", outcome: "draw" },
  ] })
  assert.equal(winnersLabel(tied), "Tied: Robyn, Pip")
  const threeWay = play(10, "2026-12-22", [], { participants: [
    { id: 1, name: "Robyn", outcome: "draw" }, { id: 2, name: "Pip", outcome: "draw" }, { id: 3, name: "Sam", outcome: "loss" },
  ] })
  assert.equal(winnersLabel(threeWay), "Tied: Robyn, Pip")
})

const feed = (id, at, bggId = 1, minutes = null) => ({ game: game(bggId, `Game ${bggId}`), play: play(id, at, ["Ann"], { duration_minutes: minutes }) })
// Local times, so the day is the same wherever the tests run.
const local = (...parts) => new Date(...parts).toISOString()

test("groups by local calendar day, keeping order, repeats and the year boundary", () => {
  const months = groupFeed(sortFeed([
    feed(1, local(2026, 11, 31, 23, 55)), feed(2, local(2027, 0, 1, 0, 5)),
    feed(3, local(2026, 11, 31, 20, 0)), feed(4, local(2026, 11, 26, 12, 0), 2), feed(5, local(2025, 11, 31, 12, 0)),
  ]), "en-GB")
  assert.deepEqual(months.map(month => month.label), ["January 2027", "December 2026", "December 2025"])
  assert.deepEqual(months[1].days.map(day => [day.key, day.label, day.entries.map(entry => entry.play.id)]), [
    ["2026-12-31", "Thursday 31", [1, 3]], ["2026-12-26", "Saturday 26", [4]],
  ])
  assert.deepEqual([months[1].plays, months[1].games], [3, 2])
})

test("month summaries use the right plurals and only claim recorded time", () => {
  const summary = (...rows) => monthSummary(groupFeed(rows, "en-GB")[0])
  const day = local(2026, 11, 5, 12)
  assert.equal(summary(feed(1, day)), "1 play · 1 game")
  assert.equal(summary(feed(1, day, 1, 0)), "1 play · 1 game")
  assert.equal(summary(feed(1, day, 1, 45)), "1 play · 1 game · 45m")
  assert.equal(summary(feed(1, day, 1, 60), feed(2, day, 1, 60)), "2 plays · 1 game · 2h")
  assert.equal(summary(feed(1, day, 1, 75), feed(2, day, 2, 60)), "2 plays · 2 games · 2h 15m")
  assert.equal(summary(feed(1, day, 1, 75), feed(2, day, 2)), "2 plays · 2 games · 1h 15m recorded")
})

test("a row's people line names each player once, result first", () => {
  const line = (outcomes, extra = {}) => {
    const result = playLine(play(1, "2026-01-01", [], {
      participants: Object.entries(outcomes).map(([name, outcome], id) => ({ id, name, outcome })), ...extra,
    }))
    const names = list => list.map(player => player.name)
    return [result.label, result.trophy, names(result.leaders), names(result.others), names(result.unlisted)]
  }
  assert.deepEqual(line({ Sister: "loss", James: "win", Tom: "loss" }), [null, true, ["James"], ["Sister", "Tom"], []])
  // A team win: every winner leads, and it is not a tie.
  assert.deepEqual(line({ Ann: "win", Bob: "loss", Cy: "win" }), [null, true, ["Ann", "Cy"], ["Bob"], []])
  assert.deepEqual(line({ Dad: "draw", Mum: "loss", Tom: "draw" }), ["Tied", true, ["Dad", "Tom"], [], ["Mum"]])
  assert.deepEqual(line({ Ann: "none", Bob: "none" }), [null, false, [], ["Ann", "Bob"], []])
  const coop = result => ({ outcome_type: "cooperative", coop_result: result })
  assert.deepEqual(line({ Ann: "win", Bob: "win" }, coop("won")), ["Won together", true, [], ["Ann", "Bob"], []])
  assert.deepEqual(line({ Ann: "loss", Bob: "loss" }, coop("lost")), ["Lost together", false, [], ["Ann", "Bob"], []])
  assert.deepEqual(line({ Ann: "none" }, coop(null)), [null, false, [], ["Ann"], []])
})

test("names fill the line and leave room for +N", () => {
  assert.equal(namesThatFit([40, 40, 40], 120, 20, false), 3)
  assert.equal(namesThatFit([40, 40, 40], 119, 20, false), 2)
  assert.equal(namesThatFit([40, 40, 40], 120, 20, true), 2)
  assert.equal(namesThatFit([400, 40], 100, 20, false), 1)
  assert.equal(namesThatFit([], 100, 20, false), 0)
})
