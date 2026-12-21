import assert from "node:assert/strict"
import test from "node:test"

import {
  homePlace,
  initialPlace,
  orderPlaces,
  placeChoices,
  placePlaysLabel,
  placesSummary,
  samePlaceName,
  withPlace,
} from "./places.ts"

type Place = { id: number; name: string; is_home: boolean; play_count: number; last_used_at: string | null }

function place(id: number, name: string, extra: Partial<Place> = {}): Place {
  return { id, name, is_home: false, play_count: 0, last_used_at: null, ...extra }
}

const pub = place(1, "The Pub", { last_used_at: "2026-12-01T20:00:00Z", play_count: 4 })
const flat = place(2, "Our flat", { is_home: true, last_used_at: "2026-10-01T20:00:00Z", play_count: 9 })
const cafe = place(3, "Dice Cafe", { last_used_at: "2026-12-10T20:00:00Z", play_count: 1 })
const club = place(4, "Board game club")

test("places list home first, then most recently used, then unused A to Z", () => {
  assert.deepEqual(orderPlaces([club, pub, cafe, flat]).map((item) => item.id), [2, 3, 1, 4])
  const alpha = place(5, "Attic")
  assert.deepEqual(orderPlaces([club, alpha]).map((item) => item.name), ["Attic", "Board game club"])
  assert.equal(homePlace([pub, flat]), flat)
  assert.equal(homePlace([pub, cafe]), null)
})

test("a new play starts at the game's last place, then the home place, then nothing", () => {
  assert.equal(initialPlace("Pub", "Home"), "Pub")
  assert.equal(initialPlace(" Pub ", "Home"), "Pub")
  assert.equal(initialPlace("", "Home"), "Home")
  assert.equal(initialPlace(null, "Home"), "Home")
  assert.equal(initialPlace(undefined, " Home "), "Home")
  assert.equal(initialPlace("   ", "Home"), "Home")
  assert.equal(initialPlace(null, null), "")
  assert.equal(initialPlace(null, ""), "")
})

test("with nothing typed the picker offers every place and no new one", () => {
  const choices = placeChoices([pub, cafe, flat], "")
  assert.deepEqual(choices.places.map((item) => item.name), ["Our flat", "Dice Cafe", "The Pub"])
  assert.equal(choices.add, null)
  assert.equal(placeChoices([pub], "   ").add, null)
})

test("typing filters places and offers the text as a new place unless it already exists", () => {
  const some = placeChoices([pub, cafe, flat, club], "c")
  assert.deepEqual(some.places.map((item) => item.name), ["Dice Cafe", "Board game club"])
  assert.equal(some.add, "c")
  // Matching ignores case and extra spaces, so an existing name is never added twice.
  const exact = placeChoices([pub, cafe], "  the   PUB ")
  assert.deepEqual(exact.places.map((item) => item.name), ["The Pub"])
  assert.equal(exact.add, null)
  const fresh = placeChoices([pub], "  Grandma's  ")
  assert.deepEqual(fresh.places, [])
  assert.equal(fresh.add, "Grandma's")
  assert.equal(placeChoices([], "x".repeat(250)).add?.length, 200)
  assert.equal(samePlaceName("The  Pub", "the pub"), true)
})

test("a changed place replaces its old copy and only one place stays home", () => {
  const madeHome = withPlace([pub, flat, cafe], { ...pub, is_home: true })
  assert.deepEqual(madeHome.map((item) => [item.name, item.is_home]), [["The Pub", true], ["Dice Cafe", false], ["Our flat", false]])
  const added = withPlace([pub], club)
  assert.deepEqual(added.map((item) => item.id), [1, 4])
  const unset = withPlace([flat], { ...flat, is_home: false })
  assert.equal(homePlace(unset), null)
})

test("the Settings row names the home place, else counts places", () => {
  assert.equal(placesSummary([pub, flat]), "Our flat")
  assert.equal(placesSummary([pub]), "1 place")
  assert.equal(placesSummary([pub, cafe]), "2 places")
  assert.equal(placesSummary([]), "None yet")
  assert.equal(placePlaysLabel(0), "No plays yet")
  assert.equal(placePlaysLabel(1), "1 play")
  assert.equal(placePlaysLabel(9), "9 plays")
})
