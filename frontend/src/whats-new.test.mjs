import assert from "node:assert/strict"
import test, { after, before } from "node:test"
import { createServer } from "vite"

let server
let notes
let version
before(async () => {
  server = await createServer({ appType: "custom", logLevel: "silent", server: { middlewareMode: true } })
  notes = await server.ssrLoadModule("/src/whats-new.ts")
  version = (await server.ssrLoadModule("/src/app-links.ts")).APP_VERSION
})
after(() => server.close())

function memoryStorage(initial = {}) {
  const values = new Map(Object.entries(initial))
  return { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => { values.set(key, value) } }
}

test("the version being built has its own What's new notes, listed first", () => {
  assert.equal(notes.RELEASES[0].version, version)
  for (const release of notes.RELEASES) assert.ok(release.items.length > 0, release.version)
  assert.equal(new Set(notes.RELEASES.map((release) => release.version)).size, notes.RELEASES.length)
})

test("the update shows once per version and returns after the next update", () => {
  const storage = memoryStorage()
  assert.equal(notes.unseenRelease(storage).version, version)
  notes.markWhatsNewSeen(storage)
  assert.equal(notes.unseenRelease(storage), null)
  assert.equal(notes.unseenRelease(memoryStorage({ [notes.WHATS_NEW_SEEN_KEY]: "0.9" })).version, version)
})

test("blocked storage hides the card instead of showing it on every visit", () => {
  const blocked = { getItem() { throw new Error("blocked") }, setItem() { throw new Error("blocked") } }
  assert.equal(notes.unseenRelease(blocked), null)
  assert.doesNotThrow(() => notes.markWhatsNewSeen(blocked))
})
