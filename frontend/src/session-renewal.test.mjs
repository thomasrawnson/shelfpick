import assert from "node:assert/strict"
import { after, before, beforeEach, test } from "node:test"
import { createServer } from "vite"

let server
let auth
let client
const realFetch = globalThis.fetch

function memoryStorage() {
  const items = new Map()
  return {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => items.set(key, String(value)),
    removeItem: (key) => items.delete(key),
  }
}

const renewed = () => Response.json({ access_token: "renewed-token", token_type: "bearer", user: { id: 1 } })

before(async () => {
  server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom" })
  auth = await server.ssrLoadModule("/src/auth.ts")
  client = await server.ssrLoadModule("/src/api/client.ts")
})

beforeEach(() => { globalThis.localStorage = memoryStorage() })

after(async () => {
  globalThis.fetch = realFetch
  delete globalThis.localStorage
  await server?.close()
})

test("renewing replaces the saved session token", async () => {
  await auth.saveToken("old-token")
  const calls = []
  globalThis.fetch = async (url, options) => {
    calls.push({ url: String(url), method: options.method, authorization: options.headers.get("Authorization") })
    return renewed()
  }

  await client.refreshSession()

  assert.equal(auth.getToken(), "renewed-token")
  assert.equal(calls.length, 1)
  assert.match(calls[0].url, /\/auth\/refresh$/)
  assert.equal(calls[0].method, "POST")
  assert.equal(calls[0].authorization, "Bearer old-token")
})

test("a renewal that fails keeps the current token", async () => {
  await auth.saveToken("old-token")

  globalThis.fetch = async () => Response.json({ detail: "Unavailable" }, { status: 503 })
  await assert.rejects(client.refreshSession(), /Unavailable/)
  assert.equal(auth.getToken(), "old-token")

  globalThis.fetch = async () => { throw new TypeError("offline") }
  await assert.rejects(client.refreshSession(), /Couldn't connect/)
  assert.equal(auth.getToken(), "old-token")
})

test("a reply that arrives after sign-out or a new sign-in is ignored", async () => {
  await auth.saveToken("old-token")
  globalThis.fetch = async () => { await auth.clearToken(); return renewed() }
  await client.refreshSession()
  assert.equal(auth.getToken(), null)

  await auth.saveToken("old-token")
  globalThis.fetch = async () => { await auth.saveToken("other-account-token"); return renewed() }
  await client.refreshSession()
  assert.equal(auth.getToken(), "other-account-token")
})
