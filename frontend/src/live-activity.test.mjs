import assert from "node:assert/strict"
import { after, before, test } from "node:test"
import { createServer } from "vite"

let server
let createLiveActivitySync
let syncLiveActivity

before(async () => {
  server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom" })
  ;({ createLiveActivitySync, syncLiveActivity } = await server.ssrLoadModule("/src/live-activity.ts"))
})
after(async () => { await server?.close() })

function timer(status, overrides = {}) {
  return {
    public_id: "timer-1",
    status,
    accumulated_seconds: 600,
    running_since: status === "running" ? "2026-12-21T19:00:00.000Z" : null,
    finished_at: status === "finished" ? "2026-12-21T19:30:00.000Z" : null,
    elapsed_seconds: 600,
    draft: { participant_names: ["Alex", "Sam", "Jo"], location: "Home" },
    game: { bgg_id: 13, name: "Catan", image_url: "https://img.example/catan.jpg", thumbnail_url: "https://img.example/catan-t.jpg" },
    ...overrides,
  }
}

function recorder({ isIOS = true, fail = false } = {}) {
  const calls = []
  const sync = createLiveActivitySync({
    isIOS: () => isIOS,
    plugin: {
      async sync(payload) { calls.push(["sync", payload]); if (fail) throw new Error("native"); return { active: true } },
      async end() { calls.push(["end"]); if (fail) throw new Error("native") },
    },
  })
  return { calls, sync }
}

test("start sends the running timer with a count origin from server timestamps", async () => {
  const { calls, sync } = recorder()
  await sync(timer("running"), true)
  assert.deepEqual(calls, [["sync", {
    timerId: "timer-1",
    gameName: "Catan",
    thumbnailUrl: "https://img.example/catan-t.jpg",
    playerCount: 3,
    status: "running",
    countFromMs: Date.parse("2026-12-21T19:00:00.000Z") - 600_000,
    elapsedSeconds: 600,
  }]])
})

test("pause, resume, finish and discard each send the matching call", async () => {
  const { calls, sync } = recorder()
  await sync(timer("running"), true)
  await sync(timer("paused", { accumulated_seconds: 900, elapsed_seconds: 900 }), true)
  await sync(timer("running", { accumulated_seconds: 900, elapsed_seconds: 900, running_since: "2026-12-21T19:20:00.000Z" }), true)
  await sync(timer("finished"), true)
  await sync(timer("running", { public_id: "timer-2" }), true)
  await sync(null, true)
  assert.deepEqual(calls.map(([name, payload]) => [name, payload?.status, payload?.elapsedSeconds]), [
    ["sync", "running", 600],
    ["sync", "paused", 900],
    ["sync", "running", 900],
    ["end", undefined, undefined],
    ["sync", "running", 600],
    ["end", undefined, undefined],
  ])
})

test("a repeated start or refresh of the same state sends nothing more", async () => {
  const { calls, sync } = recorder()
  await sync(timer("running"), true)
  // A later server read reports more time played but the same origin.
  await sync(timer("running", { elapsed_seconds: 660 }), true)
  await sync(timer("running"), true)
  assert.equal(calls.length, 1)
})

test("losing Pro ends the Live Activity without touching the timer", async () => {
  const { calls, sync } = recorder()
  await sync(timer("running"), true)
  await sync(timer("running"), false)
  assert.deepEqual(calls.map(([name]) => name), ["sync", "end"])
})

test("on launch, a timer finished elsewhere ends the Lock Screen timer left from before", async () => {
  // A fresh app run knows nothing about the old activity; the server says
  // there is no timer (or a finished one), so the bridge sends end.
  for (const serverTimer of [null, timer("finished")]) {
    const { calls, sync } = recorder()
    await sync(serverTimer, true)
    assert.deepEqual(calls, [["end"]])
  }
})

test("on launch, a timer still running elsewhere is matched rather than duplicated", async () => {
  const { calls, sync } = recorder()
  await sync(timer("running"), true)
  assert.deepEqual(calls.map(([name, payload]) => [name, payload?.timerId]), [["sync", "timer-1"]])
})

test("nothing is sent on the web or Android", async () => {
  const { calls, sync } = recorder({ isIOS: false })
  await sync(timer("running"), true)
  await sync(null, true)
  assert.equal(calls.length, 0)
})

test("a native failure never reaches the timer screen and is retried on the next change", async () => {
  const { calls, sync } = recorder({ fail: true })
  await sync(timer("running"), true)
  await sync(timer("running"), true)
  assert.equal(calls.length, 2)
})

test("the real bridge is a safe no-op outside iOS", async () => {
  await syncLiveActivity(timer("running"), true)
})
