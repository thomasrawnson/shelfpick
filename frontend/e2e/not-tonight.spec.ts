import { expect, test, type Page } from "@playwright/test"

import { ANALYTICS_ANSWERED, API_ORIGIN, LOCAL_PASSWORD, logIn } from "./support"

// SP-GAME-NIGHT-02 "Not tonight" v1. Real local backend and the Pro fixture's owned games.
// A skipped game stays out of Try another and Start over for this session (at most 6 hours),
// can be brought back, never touches the server, and is cleared on sign-out.
const PRO_EMAIL = "local-pro@shelfpick.app"
const SHOTS = "../docs/tasks/SP-GAME-NIGHT-02-evidence"
const KEY = "shelfpick.picker.not-tonight"

test.use({ viewport: { width: 390, height: 844 } })

const title = (page: Page) => page.locator("#picker-result-title")
const counter = (page: Page) => page.locator(".picker-result-counter")

// Screenshots wait for the screen's entrance animation so they show the settled layout.
async function shot(page: Page, name: string, width: number) {
  await page.setViewportSize({ width, height: width === 375 ? 667 : 844 })
  await page.evaluate(() => Promise.all(document.getAnimations().map((animation) => animation.finished)))
  await page.locator(".picker-result-actions, .picker-all-skipped").first().scrollIntoViewIfNeeded()
  await page.screenshot({ path: `${SHOTS}/${name}-${width}.png` })
}

async function pick(page: Page) {
  await page.goto("/tonight")
  await expect(page.getByRole("heading", { name: "What should we play?" })).toBeVisible()
  await page.getByRole("button", { name: "4 players" }).click()
  await page.locator("button", { hasText: /^\s*≤ 60\s*$/ }).click()
  await page.getByRole("button", { name: "Find a game" }).click()
  await expect(title(page)).toBeVisible()
}

async function startOverWithSameChoices(page: Page) {
  await page.getByRole("button", { name: "Start over" }).click()
  await page.getByRole("button", { name: "4 players" }).click()
  await page.locator("button", { hasText: /^\s*≤ 60\s*$/ }).click()
  await page.getByRole("button", { name: "Find a game" }).click()
}

test.beforeEach(async ({ page }) => {
  await logIn(page, PRO_EMAIL, LOCAL_PASSWORD)
  await expect(page).not.toHaveURL(/\/login/)
})

test("a skipped game stays out after Try another and Start over, and Bring back undoes it", async ({ page }) => {
  await pick(page)
  const first = (await title(page).innerText()).trim()
  const total = Number((await counter(page).innerText()).match(/of (\d+)/)?.[1])
  expect(total).toBeGreaterThan(2)

  // Skipping sends nothing to the server: tastes, rankings and the shelf are untouched.
  const writes: string[] = []
  page.on("request", (request) => {
    if (request.url().startsWith(API_ORIGIN) && request.method() !== "GET") writes.push(`${request.method()} ${request.url()}`)
  })
  await page.getByRole("button", { name: `Not tonight: skip ${first} for tonight` }).click()
  const second = (await title(page).innerText()).trim()
  expect(second).not.toBe(first)
  await expect(counter(page)).toHaveText(`Pick 1 of ${total - 1}`)
  await expect(page.getByRole("status").filter({ hasText: `${first} skipped for tonight.` })).toBeVisible()
  expect(writes).toEqual([])
  await shot(page, "not-tonight-skipped", 390)
  await shot(page, "not-tonight-skipped", 375)
  await page.setViewportSize({ width: 390, height: 844 })

  // Try another walks the rest of the list without the skipped game.
  const seen = [second]
  const next = page.getByRole("button", { name: /^(Try another|No more matches)$/ })
  while (await next.isEnabled()) {
    await page.getByRole("button", { name: "Try another" }).click()
    seen.push((await title(page).innerText()).trim())
  }
  expect(seen).not.toContain(first)
  expect(seen).toHaveLength(total - 1)

  // Start over with the same choices: the skipped game is still out.
  await startOverWithSameChoices(page)
  await expect(title(page)).toHaveText(second)
  await expect(page.getByText(`${first} skipped for tonight.`)).toBeVisible()

  // Reloading keeps tonight's skips.
  await page.reload()
  await pick(page)
  await expect(title(page)).toHaveText(second)

  // Bring back shows the skipped game again and clears the line.
  await page.getByRole("button", { name: "Bring back" }).click()
  await expect(title(page)).toHaveText(first)
  await expect(counter(page)).toHaveText(`Pick 1 of ${total}`)
  await expect(page.getByText("skipped for tonight.")).toHaveCount(0)
  expect(await page.evaluate((key) => sessionStorage.getItem(key), KEY)).toBeNull()
})

test("skipping every match offers to bring them back", async ({ page }) => {
  await pick(page)
  const first = (await title(page).innerText()).trim()
  const total = Number((await counter(page).innerText()).match(/of (\d+)/)?.[1])
  for (let skipped = 0; skipped < total; skipped += 1) {
    await page.getByRole("button", { name: /^Not tonight: skip / }).click()
  }
  await expect(page.getByRole("heading", { name: "Every match is skipped" })).toBeVisible()
  await expect(page.getByText(`You've ruled out all ${total} games that fit these choices tonight.`)).toBeVisible()
  await shot(page, "not-tonight-all-skipped", 390)
  await shot(page, "not-tonight-all-skipped", 375)
  await page.setViewportSize({ width: 390, height: 844 })
  // Keyboard: the bring-back action is reachable and works with Enter.
  await page.getByRole("button", { name: "Bring back skipped games" }).focus()
  await page.keyboard.press("Enter")
  await expect(title(page)).toBeVisible()
  await expect(counter(page)).toHaveText(`Pick ${total} of ${total}`)
  await page.getByRole("button", { name: "Start over" }).click()
  await pick(page)
  await expect(title(page)).toHaveText(first)
})

test("skips end after six hours, in a new session and on sign-out", async ({ page, browser }) => {
  await pick(page)
  const first = (await title(page).innerText()).trim()
  await page.getByRole("button", { name: `Not tonight: skip ${first} for tonight` }).click()
  await expect(title(page)).not.toHaveText(first)

  // A new browser session starts with nothing skipped.
  const other = await browser.newContext({ viewport: { width: 390, height: 844 }, storageState: ANALYTICS_ANSWERED })
  const otherPage = await other.newPage()
  await logIn(otherPage, PRO_EMAIL, LOCAL_PASSWORD)
  await expect(otherPage).not.toHaveURL(/\/login/)
  await pick(otherPage)
  await expect(title(otherPage)).toHaveText(first)
  await other.close()

  // Past the six-hour window, the skip is gone.
  await page.evaluate((key) => {
    const skips = JSON.parse(sessionStorage.getItem(key) ?? "{}")
    skips.startedAt = Date.now() - 6 * 60 * 60 * 1000 - 1000
    sessionStorage.setItem(key, JSON.stringify(skips))
  }, KEY)
  await page.reload()
  await pick(page)
  await expect(title(page)).toHaveText(first)

  // Sign-out clears tonight's skips.
  await page.getByRole("button", { name: `Not tonight: skip ${first} for tonight` }).click()
  expect(await page.evaluate((key) => sessionStorage.getItem(key), KEY)).not.toBeNull()
  await page.goto("/settings/profile")
  await page.getByRole("button", { name: "Log out", exact: true }).click()
  await expect(page).toHaveURL(/\/login/)
  expect(await page.evaluate((key) => sessionStorage.getItem(key), KEY)).toBeNull()
})
