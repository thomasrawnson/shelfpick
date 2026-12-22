import assert from "node:assert/strict"
import { after, before, test } from "node:test"
import { createServer } from "vite"

let server
let pathForAppLink
let listenForAppLinks

before(async () => {
  server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom" })
  ;({ pathForAppLink, listenForAppLinks } = await server.ssrLoadModule("/src/timer-link.ts"))
})
after(async () => { await server?.close() })

function fakeLinks({ isIOS = true, launchUrl = null } = {}) {
  const listeners = new Set()
  return {
    deps: {
      isIOS: () => isIOS,
      launchUrl: async () => launchUrl,
      onOpen: listener => { listeners.add(listener); return () => listeners.delete(listener) },
      launch: { handled: false, open: null },
    },
    send: url => { for (const listener of listeners) listener(url) },
    listenerCount: () => listeners.size,
  }
}

const settle = () => new Promise(resolve => setTimeout(resolve, 0))

test("only shelfpick://timer opens the timer screen", () => {
  assert.equal(pathForAppLink("shelfpick://timer"), "/live-timer")
  assert.equal(pathForAppLink("shelfpick:timer"), "/live-timer")
  assert.equal(pathForAppLink("shelfpick://settings"), null)
  assert.equal(pathForAppLink("https://timer"), null)
  assert.equal(pathForAppLink("not a url"), null)
})

test("a tap while the app runs opens the timer screen", async () => {
  const links = fakeLinks()
  const opened = []
  listenForAppLinks(links.deps, path => opened.push(path))
  links.send("shelfpick://timer")
  links.send("shelfpick://elsewhere")
  assert.deepEqual(opened, ["/live-timer"])
})

test("a tap that launches the app is followed once, by the current listener", async () => {
  const links = fakeLinks({ launchUrl: "shelfpick://timer" })
  const first = []
  const second = []
  // React's development double mount: listen, stop, listen again.
  const stop = listenForAppLinks(links.deps, path => first.push(path))
  stop()
  listenForAppLinks(links.deps, path => second.push(path))
  await settle()
  assert.deepEqual(first, [])
  assert.deepEqual(second, ["/live-timer"])
  // Listening again later (a new navigate function) does not repeat it.
  listenForAppLinks(links.deps, path => second.push(path))
  await settle()
  assert.deepEqual(second, ["/live-timer"])
})

test("stopping removes the listener", () => {
  const links = fakeLinks()
  const stop = listenForAppLinks(links.deps, () => {})
  assert.equal(links.listenerCount(), 1)
  stop()
  assert.equal(links.listenerCount(), 0)
})

test("nothing listens off iOS", async () => {
  const links = fakeLinks({ isIOS: false, launchUrl: "shelfpick://timer" })
  const opened = []
  listenForAppLinks(links.deps, path => opened.push(path))
  await settle()
  assert.equal(links.listenerCount(), 0)
  assert.deepEqual(opened, [])
})
