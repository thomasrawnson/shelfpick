import assert from "node:assert/strict"
import { test } from "node:test"
import { createBackHandler } from "./native-back.ts"

function setup(overlay: boolean) {
  const calls: string[] = []
  const handle = createBackHandler({
    hasOverlay: () => overlay,
    closeOverlay: () => calls.push("close"),
    goBack: () => calls.push("back"),
    exit: () => calls.push("exit"),
  })
  return { calls, handle }
}

test("Back closes an open sheet or menu before anything else", () => {
  const { calls, handle } = setup(true)
  handle({ canGoBack: true })
  assert.deepEqual(calls, ["close"])
})

test("Back steps through history when there is some", () => {
  const { calls, handle } = setup(false)
  handle({ canGoBack: true })
  assert.deepEqual(calls, ["back"])
})

test("Back leaves the app only when there is no history", () => {
  const { calls, handle } = setup(false)
  handle({ canGoBack: false })
  assert.deepEqual(calls, ["exit"])
})
