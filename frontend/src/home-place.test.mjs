import assert from "node:assert/strict"
import { after, before, test } from "node:test"
import { createServer } from "vite"

let server
let home
let createMemoryStore

before(async () => {
  server = await createServer({ server: { middlewareMode: true }, appType: "custom" })
  home = await server.ssrLoadModule("/src/home-place.ts")
  ;({ createMemoryStore } = await server.ssrLoadModule("/src/offline/store.ts"))
})

after(async () => { await server?.close() })

test("home place is empty until it is saved", async () => {
  assert.equal(await home.readHomePlace(1, createMemoryStore()), "")
})

test("saving trims and caps the place at 200 characters", async () => {
  const store = createMemoryStore()
  assert.equal(await home.writeHomePlace(1, "  Our flat  ", store), "Our flat")
  assert.equal(await home.readHomePlace(1, store), "Our flat")
  const long = await home.writeHomePlace(1, "a".repeat(250), store)
  assert.equal(long.length, 200)
  assert.equal((await home.readHomePlace(1, store)).length, 200)
})

test("saving an empty place removes the key", async () => {
  const store = createMemoryStore()
  await home.writeHomePlace(1, "Home", store)
  assert.equal(await home.writeHomePlace(1, "   ", store), "")
  assert.deepEqual(store.dump(), {})
  assert.equal(await home.readHomePlace(1, store), "")
})

test("each account has its own home place", async () => {
  const store = createMemoryStore()
  await home.writeHomePlace(1, "Home", store)
  await home.writeHomePlace(2, "Office", store)
  assert.equal(await home.readHomePlace(1, store), "Home")
  assert.equal(await home.readHomePlace(2, store), "Office")
  await home.clearHomePlace(1, store)
  assert.equal(await home.readHomePlace(1, store), "")
  assert.equal(await home.readHomePlace(2, store), "Office")
})

test("a failing store reads as empty", async () => {
  const broken = { get: async () => { throw new Error("no storage") }, set: async () => {}, remove: async () => {} }
  assert.equal(await home.readHomePlace(1, broken), "")
})

test("a new play starts at the game's last place, then home, then nothing", () => {
  assert.equal(home.initialPlace("Pub", "Home"), "Pub")
  assert.equal(home.initialPlace(" Pub ", "Home"), "Pub")
  assert.equal(home.initialPlace("", "Home"), "Home")
  assert.equal(home.initialPlace(null, "Home"), "Home")
  assert.equal(home.initialPlace(undefined, "Home"), "Home")
  assert.equal(home.initialPlace("   ", "Home"), "Home")
  assert.equal(home.initialPlace(null, ""), "")
})
