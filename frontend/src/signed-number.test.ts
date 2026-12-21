import assert from "node:assert/strict"
import test from "node:test"

import { flipSign } from "./signed-number.ts"

test("flipSign makes a number negative and back", () => {
  assert.equal(flipSign("12"), "-12")
  assert.equal(flipSign("-12"), "12")
  assert.equal(flipSign("2.5"), "-2.5")
})

test("flipSign on an empty box starts a negative number", () => {
  assert.equal(flipSign(""), "-")
  assert.equal(flipSign("-"), "")
  assert.equal(flipSign("  7 "), "-7")
})
