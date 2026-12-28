import { expect, test } from "@playwright/test"

import { APP_VERSION } from "../src/app-links"
import { RELEASES } from "../src/whats-new"
import { API_ORIGIN, WEB_ORIGIN, logIn } from "./support"

// The What's new dialog after an update, and the result that stays up after a timed play. Real local backend.
const updated = { cookies: [], origins: [{ origin: WEB_ORIGIN, localStorage: [
  { name: "shelfpick.analytics.enabled", value: "off" },
  { name: "shelfpick-whats-new-seen", value: "1.0" },
] }] }

test.describe("after an update", () => {
  test.use({ storageState: updated })

  test("Tonight shows the dialog once; Got it keeps it away", async ({ page }) => {
    await logIn(page, "local-free@shelfpick.app")
    const dialog = page.getByRole("dialog", { name: `What’s new in ${APP_VERSION}` })
    await expect(dialog.getByRole("button", { name: "Got it" })).toBeFocused()
    await expect(dialog.getByRole("listitem")).toHaveCount(RELEASES[0].items.length)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
    await page.screenshot({ path: test.info().outputPath("whats-new-dialog.png") })
    await dialog.getByRole("button", { name: "Got it" }).click()
    await expect(dialog).toHaveCount(0)
    await page.reload()
    await expect(page.getByRole("heading", { name: "What should we play?" })).toBeVisible()
    await expect(dialog).toHaveCount(0)
  })

  test("Escape dismisses the update for this version", async ({ page }) => {
    await logIn(page, "local-free@shelfpick.app")
    const dialog = page.getByRole("dialog", { name: `What’s new in ${APP_VERSION}` })
    await expect(dialog).toBeVisible()
    await page.keyboard.press("Escape")
    await expect(dialog).toHaveCount(0)
    await page.reload()
    await expect(page.getByRole("heading", { name: "What should we play?" })).toBeVisible()
    await expect(dialog).toHaveCount(0)
  })

  test("See everything opens the full list", async ({ page }) => {
    await logIn(page, "local-free@shelfpick.app")
    await page.getByRole("link", { name: "See everything" }).click()
    await expect(page.getByRole("heading", { name: `Version ${APP_VERSION}` })).toBeVisible()
    await page.screenshot({ path: test.info().outputPath("whats-new-page.png") })
  })
})

test("a timed play saved from the timer screen keeps its result up until Done", async ({ page }) => {
  await logIn(page, "local-pro@shelfpick.app")
  await expect(page).toHaveURL(/\/tonight/)
  const token = await page.evaluate(() => localStorage.getItem("boardgamepicker_access_token"))
  const headers = { Authorization: `Bearer ${token}` }
  await page.request.delete(`${API_ORIGIN}/play-timer`, { headers })
  const sheet = page.getByRole("dialog")
  await page.goto("/collection")
  await page.getByText("Lantern Grove").first().click()
  await page.getByRole("button", { name: "Log a play" }).click()
  const id = Date.now().toString(36)
  for (const name of [`Ada ${id}`, `Bo ${id}`]) {
    await sheet.getByLabel("Add player").pressSequentially(name, { delay: 20 })
    await sheet.getByLabel("Add player").press("Enter")
    await expect(sheet.getByLabel(`Score for ${name}`)).toBeVisible()
  }
  await sheet.getByRole("button", { name: /start.*timer|timer/i }).first().click()
  await expect(sheet.getByRole("button", { name: "Pause" })).toBeVisible()
  await sheet.getByRole("button", { name: "Cancel" }).click()

  await page.locator(".live-timer-indicator").click()
  await page.getByRole("button", { name: "Finish", exact: true }).click()
  await sheet.getByLabel(`Score for Ada ${id}`).fill("12")
  await sheet.getByLabel(`Score for Bo ${id}`).fill("9")
  const cleared = page.waitForResponse((response) => response.url() === `${API_ORIGIN}/play-timer` && response.request().method() === "GET")
  await sheet.getByRole("button", { name: "Save play" }).click()
  await cleared
  await page.waitForTimeout(500)
  await expect(sheet.locator(".play-result-headline")).toHaveText(`Ada ${id} won`)
  await page.screenshot({ path: test.info().outputPath("timed-play-result.png") })
  await sheet.getByRole("button", { name: "Done" }).click()
  await expect(page.getByRole("heading", { name: "Your history" })).toBeVisible()
  await expect(page.locator(".recent-play-detail", { hasText: `Ada ${id}` })).toBeVisible()
  await page.locator(".game-history").evaluate((element) => element.scrollIntoView({ block: "start" }))
  await page.waitForTimeout(600)
  await page.screenshot({ path: test.info().outputPath("game-page.png") })
})
