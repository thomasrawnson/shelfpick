import assert from "node:assert/strict"
import { after, before, test } from "node:test"
import { createServer } from "vite"

let server
let start

before(async () => {
  server = await createServer({ server: { middlewareMode: true }, appType: "custom" })
  start = await server.ssrLoadModule("/src/start-player.ts")
})

after(async () => { await server?.close() })

function seeded(seed) {
  let state = seed
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296
    return state / 4294967296
  }
}

test("picking needs two named players", () => {
  assert.equal(start.pickStartPlayer([]), null)
  assert.equal(start.pickStartPlayer(["Alex"]), null)
  assert.equal(start.pickStartPlayer(["Alex", "  ", ""]), null)
  assert.notEqual(start.pickStartPlayer(["Alex", "Sam"]), null)
})

test("blank names are never chosen", () => {
  const random = seeded(7)
  for (let i = 0; i < 200; i += 1) {
    assert.ok([0, 2].includes(start.pickStartPlayer(["Alex", "", "Sam"], random)))
  }
})

test("an injected random gives a deterministic choice", () => {
  assert.equal(start.pickStartPlayer(["A", "", "B", "C"], () => 0), 0)
  assert.equal(start.pickStartPlayer(["A", "", "B", "C"], () => 0.4), 2)
  assert.equal(start.pickStartPlayer(["A", "", "B", "C"], () => 0.99), 3)
})

test("picks are roughly uniform over named players", () => {
  const random = seeded(42)
  const counts = [0, 0, 0, 0]
  for (let i = 0; i < 4000; i += 1) counts[start.pickStartPlayer(["A", "B", "C", "D"], random)] += 1
  for (const count of counts) assert.ok(count > 800 && count < 1200, `count ${count}`)
})

test("the mark follows a player when someone above is removed", () => {
  const mark = { index: 2, name: "Sam" }
  assert.deepEqual(start.startPlayerAfterChange(mark, ["Alex", "Sam"]), { index: 1, name: "Sam" })
  assert.deepEqual(start.startPlayerAfterChange(mark, ["Alex", "Bo", " sam "]), { index: 2, name: " sam " })
})

test("the mark clears when the player is removed or renamed", () => {
  const mark = { index: 1, name: "Sam" }
  assert.equal(start.startPlayerAfterChange(mark, ["Alex", "Bo"]), null)
  assert.equal(start.startPlayerAfterChange(mark, ["Alex"]), null)
  assert.equal(start.startPlayerAfterChange(mark, ["Alex", "Samuel"]), null)
  assert.equal(start.startPlayerAfterChange(mark, ["Alex", ""]), null)
  assert.equal(start.startPlayerAfterChange(null, ["Alex", "Sam"]), null)
})

test("the highlight sequence ends on the choice and skips blank rows", () => {
  const names = ["Alex", "", "Sam", "Bo"]
  const random = seeded(3)
  for (let i = 0; i < 50; i += 1) {
    const sequence = start.shuffleSequence(names, 3, 9, random)
    assert.equal(sequence.length, 9)
    assert.equal(sequence.at(-1), 3)
    assert.ok(sequence.every((index) => names[index].trim() !== ""))
    assert.ok(sequence.every((index, position) => position === 0 || index !== sequence[position - 1]))
  }
})
