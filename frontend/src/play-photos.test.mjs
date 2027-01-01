import assert from "node:assert/strict"
import { test } from "node:test"

import { canKeepPhotos, fitWithin, photoKey } from "./play-photos.ts"

test("a photo is filed under the server id, or the client id while the play waits", () => {
  assert.equal(photoKey({ id: 42 }), "42")
  assert.equal(photoKey({ id: -9, pending: true, client_id: "abc" }), "abc")
})

test("a large photo shrinks to its longest side and a small one is left alone", () => {
  assert.deepEqual(fitWithin(4032, 3024, 1600), { width: 1600, height: 1200 })
  assert.deepEqual(fitWithin(3024, 4032, 1600), { width: 1200, height: 1600 })
  assert.deepEqual(fitWithin(800, 600, 1600), { width: 800, height: 600 })
})

test("photos are offered in the phone apps only", () => {
  assert.equal(canKeepPhotos(), false)
})
