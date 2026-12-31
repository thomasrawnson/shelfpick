import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import test, { after, before } from "node:test"
import { createServer } from "vite"

let server
let announcement
before(async () => {
  server = await createServer({ appType: "custom", logLevel: "silent", server: { middlewareMode: true } })
  announcement = await server.ssrLoadModule("/src/announcement.ts")
})
after(() => server.close())

const news = { id: "sheets", kind: "news", title: "20 new scoresheets", message: "Score more of your shelf." }
const update = { ...news, id: "update", kind: "update", beforeVersion: "1.4" }

test("the message file on the website is empty or a valid message", async () => {
  const live = JSON.parse(await readFile(new URL("../public/announcement.json", import.meta.url), "utf8"))
  if (live !== null) assert.deepEqual(announcement.parseAnnouncement(live), live)
})

test("complete messages are accepted", () => {
  for (const item of [
    news,
    update,
    { ...news, kind: "service" },
    { ...news, until: "2027-01-10", platforms: ["ios"], link: { label: "See your stats", path: "/stats" } },
  ]) assert.deepEqual(announcement.parseAnnouncement(item), item)
})

test("anything malformed shows nothing", () => {
  for (const item of [
    null, "hello", [], {},
    { ...news, id: "" },
    { ...news, kind: "advert" },
    { ...news, title: "x".repeat(41) },
    { ...news, message: "x".repeat(121) },
    { ...news, until: "10 January" },
    { ...news, platforms: [] },
    { ...news, platforms: ["iphone"] },
    { ...news, link: null },
    { ...news, link: { label: "Go", path: "https://example.com" } },
    { ...news, link: { label: "Go", path: "//example.com" } },
    { ...news, link: { label: "Go", path: "/login" } },
    { ...update, beforeVersion: undefined },
    { ...update, beforeVersion: "latest" },
    { ...update, link: { label: "Go", path: "/stats" } },
  ]) assert.equal(announcement.parseAnnouncement(item), null, JSON.stringify(item))
})

test("a message shows through the whole of its last day", () => {
  const item = { ...news, until: "2027-01-10" }
  assert.equal(announcement.isForThisApp(item, "ios", new Date(2027, 0, 10, 23, 59)), true)
  assert.equal(announcement.isForThisApp(item, "ios", new Date(2027, 0, 11, 0, 0)), false)
})

test("platform and version limits are respected, comparing versions by number", () => {
  const now = new Date()
  assert.equal(announcement.isForThisApp({ ...news, platforms: ["ios"] }, "android", now), false)
  assert.equal(announcement.isForThisApp({ ...news, platforms: ["ios"] }, "ios", now), true)
  const shown = (version, beforeVersion) => announcement.isForThisApp({ ...update, beforeVersion }, "ios", now, version)
  assert.equal(shown("1.3.9", "1.3.10"), true)
  assert.equal(shown("1.3.10", "1.3.9"), false)
  assert.equal(shown("1.4", "1.4.0"), false)
  assert.equal(shown("1.3.9", "1.4"), true)
  assert.equal(announcement.isForThisApp(update, "web", now, "1.0"), false)
})

test("dismissing hides that message only, and blocked storage hides every message", () => {
  const values = new Map()
  const storage = { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => { values.set(key, value) } }
  assert.equal(announcement.isDismissed("sheets", storage), false)
  announcement.dismissAnnouncement("sheets", storage)
  assert.equal(announcement.isDismissed("sheets", storage), true)
  assert.equal(announcement.isDismissed("next", storage), false)
  const blocked = { getItem() { throw new Error("blocked") }, setItem() { throw new Error("blocked") } }
  assert.equal(announcement.isDismissed("sheets", blocked), true)
  assert.doesNotThrow(() => announcement.dismissAnnouncement("sheets", blocked))
})

test("the apps read the live website; the website reads its own file", async () => {
  const original = globalThis.fetch
  const urls = []
  globalThis.fetch = async (url) => { urls.push(url); return new Response(JSON.stringify(news)) }
  try {
    assert.deepEqual(await announcement.fetchAnnouncement(true), news)
    await announcement.fetchAnnouncement(false)
    assert.deepEqual(urls, ["https://board-game-picker-web.onrender.com/announcement.json", "/announcement.json"])
    globalThis.fetch = async () => new Response("<!doctype html>")
    await assert.rejects(announcement.fetchAnnouncement(true))
  } finally {
    globalThis.fetch = original
  }
})
