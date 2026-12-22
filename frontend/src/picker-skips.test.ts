import assert from "node:assert/strict"
import test from "node:test"

import {
  NO_SKIPS,
  activeSkips,
  SKIP_WINDOW_MS,
  clearTonightSkips,
  readTonightSkips,
  skipForTonight,
  skippedLine,
  withoutSkipped,
} from "./picker-skips.ts"

function memoryStorage() {
  const values = new Map<string, string>()
  return {
    values,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value) },
    removeItem: (key: string) => { values.delete(key) },
  }
}

const HANABI = { bggId: 98778, name: "Hanabi" }
const HARBOUR = { bggId: 99000003, name: "Harbour Council" }
const match = (bggId: number) => ({ game: { bgg_id: bggId } })

test("a skipped game stays out of every list until tonight's window ends", () => {
  const storage = memoryStorage()
  const start = 1_000_000
  let skips = skipForTonight(NO_SKIPS, HANABI, start, storage)
  assert.deepEqual(withoutSkipped([match(98778), match(99000003)], skips), [match(99000003)])

  // A later screen (Start over, a new pick) reads the same skips back.
  assert.deepEqual(readTonightSkips(start + 60_000, storage), skips)

  // The window starts at the first skip; later skips do not extend it.
  skips = skipForTonight(skips, HARBOUR, start + SKIP_WINDOW_MS - 1000, storage)
  assert.equal(skips.startedAt, start)
  assert.equal(readTonightSkips(start + SKIP_WINDOW_MS - 1, storage).games.length, 2)
  assert.deepEqual(readTonightSkips(start + SKIP_WINDOW_MS, storage), NO_SKIPS)
  assert.equal(storage.values.size, 0)
})

test("skipping twice changes nothing; bringing games back clears the list", () => {
  const storage = memoryStorage()
  const once = skipForTonight(NO_SKIPS, HANABI, 5, storage)
  assert.equal(skipForTonight(once, HANABI, 6, storage), once)
  assert.deepEqual(clearTonightSkips(storage), NO_SKIPS)
  assert.deepEqual(readTonightSkips(7, storage), NO_SKIPS)
  assert.equal(storage.values.size, 0)
})

test("unreadable, future-dated or missing storage means nothing is skipped", () => {
  const storage = memoryStorage()
  storage.setItem("shelfpick.picker.not-tonight", "{not json")
  assert.deepEqual(readTonightSkips(10, storage), NO_SKIPS)
  storage.setItem("shelfpick.picker.not-tonight", JSON.stringify({ startedAt: 50, games: [HANABI] }))
  assert.deepEqual(readTonightSkips(10, storage), NO_SKIPS)
  storage.setItem("shelfpick.picker.not-tonight", JSON.stringify({ startedAt: 1, games: [{ bggId: "x" }] }))
  assert.deepEqual(readTonightSkips(10, storage), NO_SKIPS)
  // No storage at all: the skip still works for the open screen.
  const skips = skipForTonight(NO_SKIPS, HANABI, 1, null)
  assert.equal(skips.games.length, 1)
  assert.deepEqual(readTonightSkips(2, null), NO_SKIPS)
})

test("the skipped line names one game, or counts several", () => {
  const one = skipForTonight(NO_SKIPS, HANABI, 1, null)
  assert.equal(skippedLine(one), "Hanabi skipped for tonight.")
  assert.equal(skippedLine(skipForTonight(one, HARBOUR, 2, null)), "2 games skipped for tonight.")
})

test("with nothing skipped the list is returned as it is", () => {
  const list = [match(1), match(2)]
  assert.equal(withoutSkipped(list, NO_SKIPS), list)
})

test("an open screen drops skips once tonight's window has passed", () => {
  const skips = skipForTonight(NO_SKIPS, HANABI, 0, null)
  assert.equal(activeSkips(skips, SKIP_WINDOW_MS - 1), skips)
  assert.deepEqual(activeSkips(skips, SKIP_WINDOW_MS), NO_SKIPS)
  // A skip after the window starts a new one instead of extending the old list.
  const fresh = skipForTonight(skips, HARBOUR, SKIP_WINDOW_MS + 5, null)
  assert.deepEqual(fresh, { startedAt: SKIP_WINDOW_MS + 5, games: [HARBOUR] })
})
