import { expect, test, type Page } from "@playwright/test"

import { ANALYTICS_ANSWERED, API_ORIGIN, logIn } from "./support"
import { mockDiscover, mockGameDetail, mockShelf, mockStatsFeed } from "./ui-fixtures"

// Store product-page screenshots. Run on demand:
//   APP_STORE_SHOTS=1 npx playwright test e2e/app-store-screenshots.spec.ts --project="iPhone 15"
//     App Store, iPhone 6.3" slot, 1206x2622, WebKit.
//   APP_STORE_SHOTS=1 STORE_SHOTS_TARGET=android npx playwright test e2e/app-store-screenshots.spec.ts --project="Pixel 7"
//     Google Play, 1080x2400 (a 360x800 viewport at 3x), Chromium.
// Browser captures of the web build against the real local backend sign-in, with mocked synthetic data
// (generated illustrated SVG covers, fictional games; no BoardGameGeek artwork). They are NOT Simulator, emulator
// or device captures.
const TARGETS = {
  ios: { project: "iPhone 15", browser: "webkit", viewport: { width: 402, height: 874 }, out: "../docs/screenshots/app-store-1.3" },
  android: { project: "Pixel 7", browser: "chromium", viewport: { width: 360, height: 800 }, out: "../docs/screenshots/play-store-1.3.2" },
} as const
const TARGET = TARGETS[process.env.STORE_SHOTS_TARGET === "android" ? "android" : "ios"]
const OUT = process.env.APP_STORE_SHOTS_DIR ?? TARGET.out
const AUTH_STATE = "test-results/.app-store-auth.json"
test.use({ storageState: AUTH_STATE, viewport: TARGET.viewport, deviceScaleFactor: 3 })

test.beforeAll(async ({ browser }, testInfo) => {
  if (testInfo.project.name !== TARGET.project) return
  const context = await browser.newContext({ storageState: ANALYTICS_ANSWERED })
  const page = await context.newPage()
  await logIn(page, "local-pro@shelfpick.app")
  await expect(page).toHaveURL(/\/tonight/)
  await context.storageState({ path: AUTH_STATE })
  await context.close()
})

test.beforeEach(({ browserName }, testInfo) => {
  test.skip(process.env.APP_STORE_SHOTS !== "1", "On-demand capture: set APP_STORE_SHOTS=1")
  test.skip(browserName !== TARGET.browser || testInfo.project.name !== TARGET.project)
})

async function settle(page: Page) {
  await page.waitForLoadState("networkidle")
  await page.waitForFunction(() => !document.querySelector('[aria-busy="true"]'))
  await page.waitForTimeout(400)
}

type Scheme = "light" | "dark"

async function mockAccount(page: Page, scheme: Scheme) {
  await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" })
  await mockShelf(page)
  await mockDiscover(page)
  await mockStatsFeed(page, API_ORIGIN)
  await page.route(/\/picker\/options/, (route) => route.fulfill({ json: { categories: [], mechanics: [] } }))
  await page.route(/\/auth\/me$/, async (route) => {
    const response = await route.fetch()
    return route.fulfill({ response, json: { ...(await response.json()), preferred_player_count: null, avatar_key: "forest", player_name: "Tom Wales" } })
  })
}

for (const scheme of ["light", "dark"] as const) {
  const suffix = scheme === "dark" ? "-dark" : ""

  test(`01 Tonight (${scheme})`, async ({ page }) => {
    await mockAccount(page, scheme)
    await page.goto("/tonight")
    await expect(page.getByRole("heading", { name: "What should we play?" })).toBeVisible()
    await page.getByRole("button", { name: "3 players" }).click()
    await page.getByRole("button", { name: "Medium" }).click()
    await settle(page)
    await page.screenshot({ path: `${OUT}/01-tonight${suffix}.png` })
  })

  test(`02 Shelf (${scheme})`, async ({ page }) => {
    await mockAccount(page, scheme)
    await page.goto("/shelf")
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible()
    await settle(page)
    await page.screenshot({ path: `${OUT}/02-shelf${suffix}.png` })
  })

  test(`03 Game detail (${scheme})`, async ({ page }) => {
    await mockAccount(page, scheme)
    await mockGameDetail(page)
    await page.goto("/shelf")
    await page.getByRole("button", { name: /^Clockwork Market/ }).click()
    await expect(page.getByRole("heading", { level: 1, name: "Clockwork Market" })).toBeVisible()
    await settle(page)
    await page.screenshot({ path: `${OUT}/03-game-detail${suffix}.png` })
  })

  test(`04 Plays (${scheme})`, async ({ page }) => {
    await mockAccount(page, scheme)
    await page.goto("/plays")
    await expect(page.locator(".plays-card").first()).toBeVisible()
    await settle(page)
    await page.screenshot({ path: `${OUT}/04-plays${suffix}.png` })
  })

  test(`05 Stats (${scheme})`, async ({ page }) => {
    await mockAccount(page, scheme)
    await page.goto("/stats")
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible()
    await settle(page)
    await page.screenshot({ path: `${OUT}/05-stats${suffix}.png` })
  })

  test(`06 Discover (${scheme})`, async ({ page }) => {
    await mockAccount(page, scheme)
    await page.goto("/discover")
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible()
    await settle(page)
    await page.screenshot({ path: `${OUT}/06-discover${suffix}.png` })
  })
}
