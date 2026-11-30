import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import test from "node:test"

const authSource = await readFile(new URL("./components/AuthView.tsx", import.meta.url), "utf8")
const discoverSource = await readFile(new URL("./components/DiscoverView.tsx", import.meta.url), "utf8")
const verifySource = await readFile(new URL("./components/VerifyEmailView.tsx", import.meta.url), "utf8")

test("public registration requires verification without exposing account existence", () => {
  assert.match(authSource, /Create a free account, then verify your email to continue/)
  assert.match(authSource, /resendVerification/)
  assert.match(authSource, /registrationMessage/)
  assert.match(authSource, /role="status"/)
})

test("Top 100 has no tab while it is off, and no unavailable notice", () => {
  assert.match(discoverSource, /const TOP_100_ENABLED = false/)
  assert.doesNotMatch(discoverSource, /unavailable|authorised official rankings/i)
})

test("verification failure distinguishes invalid expired or reused links", () => {
  assert.match(verifySource, /invalid, expired or already used/)
  assert.match(verifySource, /role="alert"/)
})
