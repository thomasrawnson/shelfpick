import { expect, test, type Page } from "@playwright/test"

import { API_ORIGIN, logIn } from "./support"

// SP-SESSION-01: opening the signed-in app renews its session. Real local backend.
const renewal = (page: Page) => page.waitForResponse(
  (response) => response.url() === `${API_ORIGIN}/auth/refresh` && response.request().method() === "POST",
)

const savedToken = (page: Page) => page.evaluate(() => localStorage.getItem("boardgamepicker_access_token"))

test("the session renews after sign-in and again on the next launch", async ({ page }) => {
  const afterSignIn = renewal(page)
  await logIn(page, "local-free@shelfpick.app")
  const first = await afterSignIn
  expect(first.status()).toBe(200)
  const { access_token: firstToken } = await first.json() as { access_token: string }
  await expect.poll(() => savedToken(page)).toBe(firstToken)

  const onLaunch = renewal(page)
  await page.reload()
  const second = await onLaunch
  expect(second.status()).toBe(200)
  const { access_token: secondToken } = await second.json() as { access_token: string }
  await expect.poll(() => savedToken(page)).toBe(secondToken)
  await expect(page).toHaveURL(/\/tonight/)
})
