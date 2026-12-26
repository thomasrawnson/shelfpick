import { execFileSync } from "node:child_process"
import path from "node:path"

import { expect, test, type Page } from "@playwright/test"

import { BACKEND_DIR, LOCAL_PASSWORD, backendEnv, backendPython, logIn } from "./support"

// A host picks the games for a group vote, and Stats lists the most played games.
// Real local backend; the vote itself needs E2E_PHONE_VOTING_ENABLED=true.
const VOTING = process.env.E2E_PHONE_VOTING_ENABLED === "true"
const SHOTS = process.env.E2E_SHOTS

test.use({ viewport: { width: 390, height: 844 }, contextOptions: { reducedMotion: "reduce" } })

test.beforeAll(() => {
  execFileSync(backendPython(), [path.join(BACKEND_DIR, "../frontend/e2e/scoresheet_games.py")], {
    cwd: BACKEND_DIR,
    env: { ...backendEnv(), PYTHONPATH: BACKEND_DIR },
    encoding: "utf8",
  })
})

async function shot(page: Page, name: string) {
  if (!SHOTS) return
  await page.waitForTimeout(600)
  await page.screenshot({ path: `${SHOTS}/${name}.png` })
}

test("a host chooses their own games and guests vote on exactly those", async ({ page, browser }) => {
  await logIn(page, "local-free@shelfpick.app", LOCAL_PASSWORD)
  await expect(page).toHaveURL(/\/tonight/)
  await page.goto("/tonight?mode=vote")
  const own = page.getByRole("button", { name: "Choose the games myself" })
  await expect(own).toBeDisabled()
  await page.getByRole("button", { name: /Choose players/ }).click()
  await page.getByRole("button", { name: /Free Host/ }).click()
  await page.getByRole("button", { name: /Back/ }).click()
  await shot(page, "players")
  await own.click()

  await expect(page.getByRole("heading", { name: "Choose the games" })).toBeVisible()
  const rows = page.locator(".vote-games-screen .picker-selection-row")
  await expect(rows.nth(3)).toBeVisible()
  await shot(page, "choose-empty")
  await expect(page.getByRole("button", { name: "Choose at least 3 games" })).toBeDisabled()
  const names: string[] = []
  for (const index of [3, 0, 1]) {
    names.push(await rows.nth(index).locator("strong").innerText())
    await rows.nth(index).click()
  }
  const use = page.getByRole("button", { name: "Use these 3 games" })
  await expect(use).toBeInViewport({ ratio: 1 })
  // The bar follows a short list and rests on the tab bar under a long one; it never goes behind the tabs.
  const bar = (await page.locator(".vote-games-footer").boundingBox())!
  const tabs = (await page.locator(".app-nav").boundingBox())!
  expect(bar.y + bar.height).toBeLessThanOrEqual(tabs.y + 1)
  await shot(page, "choose-three")
  await use.click()
  await expect(page.locator(".game-night-shortlist h2")).toHaveText(names)
  await shot(page, "shortlist")

  // Editing starts from the current list.
  await page.getByRole("button", { name: "Change the games" }).click()
  await expect(page.locator(".picker-selection-row[aria-pressed=true]")).toHaveCount(3)
  await page.getByRole("button", { name: "Use these 3 games" }).click()

  if (!VOTING) return
  await page.getByRole("button", { name: "Open phone voting" }).click()
  const oldLink = await page.getByLabel("Join link").inputValue()
  const guest = await (await browser.newContext()).newPage()
  await guest.goto(oldLink)
  await guest.getByLabel(/Nickname/).first().fill("Guest One")
  await guest.getByRole("button", { name: "Join voting" }).click()
  await expect(guest.locator(".game-night-ballot-name")).toHaveText(names)
  await guest.context().close()

  // The same list keeps the vote; a different one ends it and needs a new link.
  await page.getByRole("button", { name: "Back to shortlist" }).click()
  await page.getByRole("button", { name: "Change the games" }).click()
  await expect(page.getByText("Changing the list ends the vote")).toBeVisible()
  await shot(page, "choose-vote-open")
  await page.getByRole("button", { name: "Use these 3 games" }).click()
  await expect(page.getByRole("button", { name: "Return to phone voting" })).toBeVisible()
  await page.getByRole("button", { name: "Change the games" }).click()
  await rows.nth(2).click()
  await page.getByRole("button", { name: "Use these 4 games" }).click()
  await page.getByRole("button", { name: "Open phone voting" }).click()
  expect(await page.getByLabel("Join link").inputValue()).not.toBe(oldLink)
})

test("Stats lists the most played games in order and opens one", async ({ page }) => {
  await logIn(page, "local-free@shelfpick.app", LOCAL_PASSWORD)
  await expect(page).toHaveURL(/\/tonight/)
  const played = Array.from({ length: 10 }, (_, index) => ({ bgg_id: index + 1, name: index === 2 ? "A Very Long Game Name That Has To Shorten: Deluxe Edition" : `Game ${index + 1}`, play_count: 120 - index * 9 }))
  await page.route(/\/insights$/, async (route) => {
    const response = await route.fetch()
    const body = await response.json()
    expect(Array.isArray(body.most_played_games)).toBe(true)
    await route.fulfill({ json: { ...body, total_plays: 700, most_played_games: played } })
  })
  await page.goto("/stats")
  await page.getByRole("group", { name: "Stats sections" }).getByRole("button", { name: "Play", exact: true }).click()
  const card = page.getByRole("article", { name: "Most played games" })
  await expect(card.locator("tbody tr")).toHaveCount(10)
  await expect(card.locator("tbody tr").first()).toContainText("1. Game 1")
  await expect(card.locator("tbody tr").first()).toContainText("120")
  await card.scrollIntoViewIfNeeded()
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/top-ten.png`, fullPage: true })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  await card.getByRole("button", { name: "2. Game 2" }).click()
  await expect(page).toHaveURL(/\/shelf\/.*2$/)
})
