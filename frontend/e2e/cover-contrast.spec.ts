import { expect, test, type Page } from "@playwright/test"

import { ANALYTICS_ANSWERED, logIn } from "./support"
import { contrast, paint, surfaceBehind } from "./colour"
import { GAMES } from "./ui-fixtures"

// SP-NEXT: game detail and the pick result tint themselves from the cover. Measured on the painted
// page in every theme, with covers from very dark to very pale: text 4.5:1, controls 3:1.
const COVERS = {
  black: "#000000", "near-black": "#0A0A12", "deep navy": "#08143A", "dark red": "#3A0508",
  white: "#FFFFFF", cream: "#FFF8E7", "pale pink": "#FFD6E0", "pale mint": "#E4FFF1",
  yellow: "#FFE600", cyan: "#00F0FF", lime: "#B6FF00", magenta: "#FF00C8", grey: "#808080",
}
const THEMES = ["light", "dark", "black"] as const
const AUTH_STATE = "test-results/.cover-contrast-auth.json"
test.use({ storageState: AUTH_STATE, viewport: { width: 390, height: 844 } })

test.beforeAll(async ({ browser }, testInfo) => {
  if (testInfo.project.name !== "iPhone 15") return
  const context = await browser.newContext({ storageState: ANALYTICS_ANSWERED })
  const page = await context.newPage()
  await logIn(page, "local-free@shelfpick.app")
  await expect(page).toHaveURL(/\/tonight/)
  await context.storageState({ path: AUTH_STATE })
  await context.close()
})

test.beforeEach(({ browserName }, testInfo) => { test.skip(browserName !== "webkit" || testInfo.project.name !== "iPhone 15") })

const coverImage = (color: string) => `data:image/svg+xml;utf8,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400"><rect width="400" height="400" fill="${color}"/></svg>`,
)}`

async function mockCover(page: Page, image: string | null) {
  const game = { ...GAMES[0], image_url: image, thumbnail_url: image }
  await page.route(/\/games(\?.*)?$/, route => route.fulfill({ json: [game] }))
  await page.route("**/collection/stats**", route => route.fulfill({ json: [] }))
  await page.route(/\/picker\/options/, route => route.fulfill({ json: { categories: [], mechanics: [] } }))
  await page.route(/\/picker\?/, route => route.fulfill({
    json: { matches: [{ game, score: 90, reasons: ["Great at 3 players"] }], guidance: null, session_id: null },
  }))
  return game
}

// Colours are read once the theme has settled, so the cross-fade between themes is switched off.
async function setTheme(page: Page, theme: (typeof THEMES)[number]) {
  await page.addStyleTag({ content: "*, *::before, *::after { transition: none !important; animation: none !important; }" })
  await page.evaluate((value) => (window as unknown as { shelfPickTheme: { setPreference(v: string): void } })
    .shelfPickTheme.setPreference(value), theme)
  await expect(page.locator("html")).toHaveAttribute("data-theme", theme)
}

async function measure(page: Page, selector: string, minimum: number, label: string) {
  await expect(page.locator(selector).first(), `${label}: ${selector}`).toBeVisible()
  const ratio = contrast(await paint(page, selector, "color"), await surfaceBehind(page, selector))
  expect.soft(ratio, `${label}: ${selector}`).toBeGreaterThanOrEqual(minimum)
}

async function checkDetail(page: Page, label: string) {
  await measure(page, ".detail-year", 4.5, label)
  await measure(page, ".detail-title h1", 4.5, label)
  await measure(page, ".detail-meta", 4.5, label)
  await measure(page, ".game-detail .primary-button", 4.5, label)
}

async function checkPick(page: Page, label: string) {
  await measure(page, ".picker-result-mode", 4.5, label)
  await measure(page, ".picker-result-title", 4.5, label)
  await measure(page, ".picker-view-game", 4.5, label)
  await measure(page, ".picker-primary-reason", 4.5, label)
  await measure(page, ".log-play-button", 4.5, label)
  await measure(page, ".picker-share-icon-button", 3, label)
}

async function openPick(page: Page) {
  await page.goto("/tonight")
  await page.getByRole("button", { name: "3 players" }).click()
  await page.getByRole("button", { name: "Find a game" }).click()
  await expect(page.getByRole("heading", { name: /How much time/ })).toBeVisible()
  await page.getByRole("button", { name: /Standard/ }).click()
  await page.getByRole("button", { name: "Find a game" }).click()
  await expect(page.locator(".picker-result-card")).toBeVisible()
}

for (const [name, color] of Object.entries(COVERS)) {
  test(`${name} cover keeps text and controls readable in every theme`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" })
    const game = await mockCover(page, coverImage(color))

    await page.goto(`/shelf/owned/${game.bgg_id}`)
    await expect(page.locator(".game-detail.has-cover-accent")).toBeVisible()
    for (const theme of THEMES) {
      await setTheme(page, theme)
      await checkDetail(page, `${name}, ${theme}, detail`)
    }

    await openPick(page)
    for (const theme of THEMES) {
      await setTheme(page, theme)
      await checkPick(page, `${name}, ${theme}, pick`)
    }
  })
}

test("a saturated cover is really sampled, not replaced by the fallback palette", async ({ page }) => {
  const game = await mockCover(page, coverImage(COVERS.magenta))
  await page.goto(`/shelf/owned/${game.bgg_id}`)
  await expect.poll(() => page.locator(".game-detail").evaluate(
    (element) => (element as HTMLElement).style.getPropertyValue("--cover-accent"),
  )).toBe("#FF00C8")
})

test("a missing cover keeps its placeholder text readable on the tint", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  const game = await mockCover(page, null)
  await page.goto(`/shelf/owned/${game.bgg_id}`)
  for (const theme of THEMES) {
    await setTheme(page, theme)
    await measure(page, ".detail-cover .game-artwork-placeholder-copy strong", 4.5, `no cover, ${theme}`)
    await measure(page, ".detail-cover .game-artwork-placeholder-copy small", 4.5, `no cover, ${theme}`)
  }
  await openPick(page)
  for (const theme of THEMES) {
    await setTheme(page, theme)
    await measure(page, ".picker-cover-placeholder", 4.5, `no cover, ${theme}`)
  }
})
