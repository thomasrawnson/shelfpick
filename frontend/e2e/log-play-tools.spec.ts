import { expect, test, type Page } from "@playwright/test"

import { API_ORIGIN, logIn } from "./support"

// The Log play layout: timer, start player and scoresheet in one row, bests under each name, and the
// score box in the same place in every row. Real local backend, with built-in scoresheets seeded.
const PRO_EMAIL = "local-pro@shelfpick.app"
const GAME = "Lantern Grove"
const sheet = (page: Page) => page.getByRole("dialog")

async function signIn(page: Page) {
  await logIn(page, PRO_EMAIL)
  await expect(page).not.toHaveURL(/\/login/)
  const token = await page.evaluate(() => localStorage.getItem("boardgamepicker_access_token"))
  await page.request.delete(`${API_ORIGIN}/play-timer`, { headers: { Authorization: `Bearer ${token}` } })
}

async function openForm(page: Page) {
  await page.goto("/collection")
  await page.getByText(GAME).first().click()
  await page.getByRole("button", { name: "Log a play" }).click()
  await expect(sheet(page).getByLabel("Add player")).toBeVisible()
}

async function addPlayers(page: Page, players: [string, string][]) {
  for (const [name] of players) {
    const field = sheet(page).getByLabel("Add player")
    await field.pressSequentially(name, { delay: 20 })
    await expect(field).toHaveValue(name)
    await field.press("Enter")
    await expect(sheet(page).getByLabel(`Score for ${name}`)).toBeVisible()
  }
  for (const [name, score] of players) if (score) await sheet(page).getByLabel(`Score for ${name}`).fill(score)
}

const save = (page: Page, name: string) => page.screenshot({ path: test.info().outputPath(`${name}.png`) })

// Nothing in the sheet is wider than the screen, apart from the chips, which swipe.
const sideways = (page: Page) => sheet(page).locator(".play-sheet-form").evaluate((form) => form.scrollWidth - form.clientWidth)

test("the timer starts, pauses and resumes from the tools row, and finishing fills in the minutes", async ({ page }) => {
  await signIn(page)
  await openForm(page)
  const tools = sheet(page).locator(".play-tools")
  const start = tools.getByRole("button", { name: "Start timer · Pro" })
  const spot = await start.boundingBox()
  await start.click()
  await expect(tools.getByRole("button", { name: /^Pause timer/ })).toBeVisible()
  // The tools stay under the finger when the timer starts.
  expect((await tools.getByRole("button", { name: /^Pause timer/ }).boundingBox())!.y).toBeCloseTo(spot!.y, 0)
  await tools.getByRole("button", { name: /^Pause timer/ }).click()
  await expect(tools.getByRole("button", { name: /^Resume timer/ })).toBeVisible()
  await tools.getByRole("button", { name: /^Resume timer/ }).click()
  await expect(tools.getByRole("button", { name: /^Pause timer/ })).toBeVisible()
  await expect(sheet(page).getByText("The timer for this game is running. Saving finishes it")).toBeVisible()
  await save(page, "timer-running")
  await sheet(page).getByRole("button", { name: "Finish timer now" }).click()
  await expect(tools.getByRole("button", { name: "Time added" })).toBeDisabled()
  await expect(sheet(page).locator(".play-summary-text")).toContainText("0 min")
})

test("saving with the timer running makes one play and leaves no timer", async ({ page }) => {
  await signIn(page)
  const token = await page.evaluate(() => localStorage.getItem("boardgamepicker_access_token"))
  const headers = { Authorization: `Bearer ${token}` }
  const count = async () => (await (await page.request.get(`${API_ORIGIN}/games/99000001/plays`, { headers })).json()).play_count as number
  const before = await count()
  await openForm(page)
  await addPlayers(page, [["Tom", "41"], ["Wales", "38"]])
  await sheet(page).getByRole("button", { name: "Start timer · Pro" }).click()
  await expect(sheet(page).getByRole("button", { name: /^Pause timer/ })).toBeVisible()
  await sheet(page).getByRole("button", { name: "Finish timer and save play" }).click()
  await expect(sheet(page).getByText("Play saved")).toBeVisible()
  expect(await count()).toBe(before + 1)
  await sheet(page).getByRole("button", { name: "Done" }).click()
  await openForm(page)
  await expect(sheet(page).getByRole("button", { name: "Start timer · Pro" })).toBeEnabled()
})

for (const scheme of ["light", "dark"] as const) {
  for (const { width, height, px } of [{ width: 390, height: 844, px: 16 }, { width: 320, height: 568, px: 16 }, { width: 390, height: 844, px: 23 }]) {
    test(`bests sit under names and score boxes line up at ${width}px, ${px}px text (${scheme})`, async ({ page }) => {
      await page.setViewportSize({ width, height })
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" })
      await signIn(page)
      await page.addInitScript((size) => document.addEventListener("DOMContentLoaded", () => {
        document.documentElement.dataset.nativeIos = "true"
        const style = document.createElement("style")
        style.textContent = `:root[data-native-ios] { font-size: ${size}px !important; }`
        document.head.append(style)
      }), px)
      await openForm(page)
      await save(page, "empty")
      expect(await sideways(page)).toBeLessThanOrEqual(0)
      await addPlayers(page, [["Tom", "41"], ["Wales", "38"]])
      await sheet(page).getByRole("button", { name: "Save play" }).click()
      await expect(sheet(page).getByText("Play saved")).toBeVisible()

      await openForm(page)
      await addPlayers(page, [["Tom", ""], ["Wales", ""], ["Newcomer", ""]])
      await sheet(page).getByRole("button", { name: "Pick start player" }).click()
      await expect(sheet(page).locator(".goes-first-mark")).toHaveCount(1)
      const rows = sheet(page).locator(".play-row")
      await expect(rows.nth(0).locator(".play-row-best")).toHaveText("Best 41")
      await expect(rows.nth(2).locator(".play-row-best")).toHaveCount(0)
      await expect(sheet(page).locator(".play-records")).toContainText("Best score ever41")

      const score = sheet(page).getByLabel("Score for Tom")
      const before = await score.boundingBox()
      const edges = await sheet(page).locator(".play-row-score").evaluateAll((boxes) => boxes.map((box) => Math.round(box.getBoundingClientRect().right)))
      expect(new Set(edges).size).toBe(1)
      await page.locator(":focus").blur().catch(() => undefined)
      await sheet(page).locator(".play-sheet-form").evaluate((form) => form.scrollTo(0, 0))
      await save(page, "players")
      await sheet(page).locator(".play-sheet-form").evaluate((form) => form.scrollTo(0, form.scrollHeight))
      await save(page, "players-end")
      expect(await sideways(page)).toBeLessThanOrEqual(0)

      // Typing a score shows ± without moving the box.
      await sheet(page).locator(".play-sheet-form").evaluate((form) => form.scrollTo(0, 0))
      await score.focus()
      await expect(sheet(page).getByRole("button", { name: "Make negative" })).toBeVisible()
      expect((await score.boundingBox())!.x).toBeCloseTo(before!.x, 0)
      await save(page, "typing")
    })
  }
}
