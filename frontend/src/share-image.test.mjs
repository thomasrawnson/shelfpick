import assert from "node:assert/strict"
import { after, before, test } from "node:test"
import { createServer } from "vite"

let server
let images

before(async () => {
  server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom" })
  images = await server.ssrLoadModule("/src/share-image.ts")
})

after(async () => { await server?.close() })

test("closing the share sheet is a cancellation in browsers and in the Android app", () => {
  assert.equal(images.isShareCancellation(new DOMException("cancelled", "AbortError")), true)
  assert.equal(images.isShareCancellation(new Error("Share canceled")), true)
  assert.equal(images.isShareCancellation(new Error("share failed")), false)
})

test("outside the Android app, sharing needs a browser that accepts files, and downloads stay", (t) => {
  const file = new File(["x"], "card.png", { type: "image/png" })
  const original = Object.getOwnPropertyDescriptor(globalThis, "navigator")
  t.after(() => Object.defineProperty(globalThis, "navigator", original))
  const withNavigator = (value) => Object.defineProperty(globalThis, "navigator", { value, configurable: true })

  assert.equal(images.CAN_DOWNLOAD_IMAGE, true)
  withNavigator({})
  assert.equal(images.canShareImage(file), false)
  withNavigator({ share: async () => {}, canShare: () => false })
  assert.equal(images.canShareImage(file), false)
  withNavigator({ share: async () => {}, canShare: () => true })
  assert.equal(images.canShareImage(file), true)
  assert.equal(images.canShareImage(null), false)
})
