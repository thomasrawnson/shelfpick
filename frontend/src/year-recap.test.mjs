import assert from "node:assert/strict"
import { after, before, test } from "node:test"
import { createServer } from "vite"

let server
let lib

before(async () => {
  server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom" })
  lib = await server.ssrLoadModule("/src/year-recap.ts")
})
after(async () => { await server.close() })

const base = {
  year: 2026, total_plays: 40, unique_games: 12, total_duration_minutes: 905, duration_plays: 30,
  top_games: [{ bgg_id: 1, name: "Clockwork Market", play_count: 9 }],
  new_games_count: 3, new_games: [{ bgg_id: 2, name: "Lantern Grove", play_count: 2 }],
  plays_by_month: [1, 2, 3, 4, 5, 6, 7, 8, 9, 0, 0, 0], busiest_month: 9,
  plays_by_weekday: [0, 0, 0, 0, 0, 7, 1], busiest_weekday: 6,
  longest_play: { bgg_id: 1, name: "Clockwork Market", duration_minutes: 195, played_on: "2026-03-14" },
  co_players: [{ name: "Ann", play_count: 12 }],
}

test("a full year gets the whole story and an empty year gets none", () => {
  assert.deepEqual(lib.yearSlideKinds(base), [
    "totals", "top-games", "new-games", "months", "weekday", "longest", "co-players", "closing",
  ])
  assert.deepEqual(lib.yearSlideKinds({ ...base, total_plays: 0 }), [])
})

test("optional slides are skipped and short years get a short story", () => {
  const kinds = lib.yearSlideKinds({ ...base, new_games_count: 0, longest_play: null, co_players: [] })
  assert.deepEqual(kinds, ["totals", "top-games", "months", "weekday", "closing"])
  assert.deepEqual(lib.yearSlideKinds({ ...base, total_plays: 2 }), ["totals", "top-games", "closing"])
})

test("every slide has a spoken summary and missing play time is not zero", () => {
  for (const kind of lib.yearSlideKinds(base)) {
    assert.ok(lib.slideSummary(kind, base).length > 10, kind)
    assert.ok(lib.slideTitle(kind, base))
  }
  const untimed = { ...base, total_duration_minutes: null, duration_plays: 0 }
  assert.match(lib.slideSummary("totals", untimed), /Play time wasn't recorded/)
  assert.doesNotMatch(lib.slideSummary("totals", untimed), /0h|0m/)
})

test("story progress segments always match the slide counter", () => {
  const recaps = [
    base,
    { ...base, new_games_count: 0, longest_play: null, co_players: [] },
    { ...base, total_plays: 2 },
  ]
  for (const recap of recaps) {
    const kinds = lib.yearSlideKinds(recap)
    for (let index = 0; index < kinds.length; index += 1) {
      const { segments, counter } = lib.storyProgress(kinds, index)
      const total = Number(counter.match(/of (\d+)$/)[1])
      assert.equal(segments.length, total)
      assert.equal(segments.length, kinds.length)
      assert.equal(counter, `Slide ${index + 1} of ${kinds.length}`)
      assert.equal(segments.filter(segment => segment === "current").length, 1)
      assert.equal(segments.indexOf("current"), index)
    }
  }
})

test("timed coverage is shown only when some plays were not timed", () => {
  assert.equal(lib.hoursCoverage(base), "Timed on 30 of 40 plays")
  const fullyTimed = { ...base, duration_plays: base.total_plays }
  assert.equal(lib.hoursCoverage(fullyTimed), null)
  assert.doesNotMatch(lib.slideSummary("totals", fullyTimed), /Timed on/)
})

test("the share image facts leave out anything the year has no data for", () => {
  assert.deepEqual(lib.yearCardFacts(base), [
    { value: "Saturdays", label: "Favourite day" },
    { value: "15h", label: "Time recorded" },
    { value: "3h 15m", label: "Longest play" },
  ])
  assert.deepEqual(lib.yearCardTotals(base), [
    { value: "40", label: "plays" }, { value: "12", label: "games" }, { value: "3", label: "new to me" },
  ])
  assert.deepEqual(lib.yearCardTotals({ ...base, total_plays: 1, unique_games: 1, new_games_count: 0 }), [
    { value: "1", label: "play" }, { value: "1", label: "game" },
  ])
  assert.equal(lib.yearCardFacts({ ...base, duration_plays: 40 })[1].label, "Time played")
  // A single timed play is already the total.
  assert.equal(lib.yearCardFacts({ ...base, duration_plays: 1 }).length, 2)
  assert.deepEqual(lib.yearCardFacts({
    ...base, busiest_weekday: null, total_duration_minutes: null, duration_plays: 0, longest_play: null,
  }), [])
})

test("only games first played this year are marked new, in the image and its alt text", () => {
  assert.equal(lib.isNewGame(base, { bgg_id: 2 }), true)
  assert.equal(lib.isNewGame(base, { bgg_id: 1 }), false)
  const recap = { ...base, top_games: [...base.top_games, { bgg_id: 2, name: "Lantern Grove", play_count: 2 }] }
  assert.match(lib.yearRecapAltText(recap, false), /Clockwork Market, 9 plays; Lantern Grove, 2 plays, new\./)
})

test("alt text leaves player names out unless asked", () => {
  assert.doesNotMatch(lib.yearRecapAltText(base, false), /Ann/)
  assert.match(lib.yearRecapAltText(base, true), /Ann/)
})

test("the Pick banner window runs 1 December to 31 January in the user's timezone", () => {
  const at = iso => lib.yearRecapBannerYear(new Date(iso), "Europe/London")
  assert.equal(at("2026-11-30T23:59:00Z"), null)
  assert.equal(at("2026-12-01T00:00:00Z"), 2026)
  assert.equal(at("2026-12-31T23:59:00Z"), 2026)
  assert.equal(at("2027-01-31T12:00:00Z"), 2026)
  assert.equal(at("2027-02-01T00:00:00Z"), null)
  // 23:30 UTC on 30 Nov is already 1 Dec in Auckland.
  assert.equal(lib.yearRecapBannerYear(new Date("2026-11-30T23:30:00Z"), "Pacific/Auckland"), 2026)
  assert.equal(lib.yearRecapYear(new Date("2027-01-10T12:00:00Z"), "Europe/London"), 2026)
  assert.equal(lib.yearRecapYear(new Date("2026-06-10T12:00:00Z"), "Europe/London"), 2026)
})

test("entry copy is built only from recap data and short years stay modest", () => {
  assert.equal(lib.yearEntryHeadline(base), "Your 2026 at the table")
  assert.equal(lib.yearEntryHeadline({ ...base, total_plays: 2 }), "Your 2026 is just getting started")
  assert.deepEqual(lib.yearHeroStats(base), [
    { value: "40", label: "Plays" },
    { value: "12", label: "Games" },
    { value: "15h", label: "Recorded" },
  ])
  // Without recorded time the third hero is "new to you", and never an invented duration.
  assert.deepEqual(lib.yearHeroStats({ ...base, total_duration_minutes: null, duration_plays: 0 }).at(-1), { value: "3", label: "New to you" })
  assert.equal(lib.yearHeroStats({ ...base, total_duration_minutes: null, new_games_count: 0 }).length, 2)
  assert.deepEqual(lib.yearEntryFacts(base), [
    "Top game: Clockwork Market · 9 plays",
    "Busiest month: September · 9 plays",
  ])
  assert.deepEqual(lib.yearEntryFacts({ ...base, total_plays: 2 }), ["Top game: Clockwork Market · 9 plays"])
  const text = JSON.stringify([lib.yearHeroStats(base), lib.yearEntryFacts(base), lib.yearEntryHeadline(base)])
  assert.doesNotMatch(text, /Ann|streak/i)
})
