import { mkdirSync, writeFileSync } from "node:fs"

import { expect, test, type Page } from "@playwright/test"

import { ANALYTICS_ANSWERED, API_ORIGIN, logIn } from "./support"
import { mockDiscover, mockGameDetail, mockShelf, mockStatsFeed } from "./ui-fixtures"

// SP-UI-09 review captures: the five tabs and game detail at 390x844 in light, dark and black, against the real local
// backend with the shelf, Discover, Stats and game history mocked (sign-in is real). Browser viewport evidence only,
// not Simulator or device. SP_UI_09_STAGE names the folder (before | after); SP_UI_09_SHOTS=1 turns the captures on.
const STAGE = process.env.SP_UI_09_STAGE ?? "after"
const SHOTS = `../docs/reviews/SP-UI-09/${STAGE}`
const AUTH_STATE = "test-results/.sp-ui-09-auth.json"
const THEMES = ["light", "dark", "black"] as const
type Theme = (typeof THEMES)[number]

// Installed Google Chrome with the iPhone 15 project's mobile emulation: no Playwright browser download is needed.
test.use({ storageState: AUTH_STATE, viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, browserName: "chromium", channel: "chrome" })

test.beforeAll(async ({ browser }, testInfo) => {
  if (testInfo.project.name !== "iPhone 15" || process.env.SP_UI_09_SHOTS !== "1") return
  mkdirSync(SHOTS, { recursive: true })
  const context = await browser.newContext({ storageState: ANALYTICS_ANSWERED })
  const page = await context.newPage()
  await logIn(page, "local-pro@shelfpick.app")
  await expect(page).toHaveURL(/\/tonight/)
  await context.storageState({ path: AUTH_STATE })
  await context.close()
})

// eslint-disable-next-line no-empty-pattern -- Playwright needs the destructuring form to reach testInfo.
test.beforeEach(({}, testInfo) => {
  test.skip(process.env.SP_UI_09_SHOTS !== "1", "On-demand capture: set SP_UI_09_SHOTS=1")
  test.skip(testInfo.project.name !== "iPhone 15")
})

async function prepare(page: Page, theme: Theme) {
  await page.emulateMedia({ colorScheme: theme === "light" ? "light" : "dark", reducedMotion: "reduce" })
  await page.addInitScript((value) => localStorage.setItem("shelfpick-theme", value), theme)
  await page.route(/\/picker\/options/, (route) => route.fulfill({ json: { categories: [], mechanics: [] } }))
  await mockShelf(page)
  await mockDiscover(page)
  await mockStatsFeed(page, API_ORIGIN)
}

async function settle(page: Page) {
  await page.waitForLoadState("networkidle")
  await page.waitForFunction(() => !document.querySelector('[aria-busy="true"]'))
  await page.waitForFunction(() => Array.from(document.images).every((image) => image.complete))
  await page.waitForTimeout(400)
}

// How many list rows sit wholly inside the viewport, above the fixed tab bar.
function completeRows(page: Page, selector: string) {
  return page.evaluate((rowSelector) => {
    const nav = document.querySelector("nav[aria-label='Primary']")?.getBoundingClientRect()
    const bottom = nav && nav.top > 0 ? nav.top : window.innerHeight
    return Array.from(document.querySelectorAll(rowSelector)).filter((row) => {
      const box = row.getBoundingClientRect()
      return box.height > 0 && box.top >= 0 && box.bottom <= bottom
    }).length
  }, selector)
}

const metrics: Record<string, unknown> = {}

for (const theme of THEMES) {
  test(`SP-UI-09 ${STAGE} captures (${theme})`, async ({ page }) => {
    await prepare(page, theme)

    await page.goto("/tonight")
    await expect(page.getByRole("button", { name: "Find a game" })).toBeVisible()
    await settle(page)
    const find = (await page.getByRole("button", { name: "Find a game" }).boundingBox())!
    const navTop = (await page.getByRole("navigation", { name: "Primary" }).boundingBox())!.y
    metrics[`${theme}.tonight.findGameBottom`] = Math.round(find.y + find.height)
    metrics[`${theme}.tonight.findGameAboveTabBar`] = find.y + find.height <= navTop
    await page.screenshot({ path: `${SHOTS}/tonight-${theme}.png` })
    await page.screenshot({ path: `${SHOTS}/tonight-${theme}-full.png`, fullPage: true })

    await page.goto("/shelf")
    await expect(page.getByRole("button", { name: /^Clockwork Market/ })).toBeVisible()
    await settle(page)
    metrics[`${theme}.shelf.completeGames`] = await completeRows(page, ".collection-list > li, .collection-list > button, .collection-tile")
    await page.screenshot({ path: `${SHOTS}/shelf-${theme}.png` })

    await page.goto("/plays")
    await expect(page.locator(".plays-card, .plays-row").first()).toBeVisible()
    await settle(page)
    await page.screenshot({ path: `${SHOTS}/plays-${theme}.png` })

    await page.goto("/stats")
    await expect(page.getByRole("heading", { name: "Stats", exact: true })).toBeVisible()
    await settle(page)
    metrics[`${theme}.stats.chartBeforeMilestone`] = await page.evaluate(() => {
      const chart = document.querySelector(".stats-chart")?.getBoundingClientRect()
      const milestone = Array.from(document.querySelectorAll("h2, h3")).find((heading) => /milestone|H-index/i.test(heading.textContent ?? ""))?.getBoundingClientRect()
      return Boolean(chart && (!milestone || chart.top < milestone.top))
    })
    await page.screenshot({ path: `${SHOTS}/stats-${theme}.png` })
    await page.screenshot({ path: `${SHOTS}/stats-${theme}-full.png`, fullPage: true })

    await page.goto("/discover")
    await expect(page.getByRole("heading", { name: "Discover", exact: true })).toBeVisible()
    await settle(page)
    await page.screenshot({ path: `${SHOTS}/discover-${theme}.png` })

    await page.unrouteAll({ behavior: "ignoreErrors" })
    await prepare(page, theme)
    await mockGameDetail(page)
    await page.goto("/shelf")
    await page.getByRole("button", { name: /^Clockwork Market/ }).click()
    await expect(page.getByRole("heading", { level: 1, name: "Clockwork Market" })).toBeVisible()
    await settle(page)
    await page.screenshot({ path: `${SHOTS}/detail-${theme}.png` })
    await page.screenshot({ path: `${SHOTS}/detail-${theme}-full.png`, fullPage: true })

    writeFileSync(`${SHOTS}/metrics-${theme}.json`, `${JSON.stringify(Object.fromEntries(Object.entries(metrics).filter(([key]) => key.startsWith(theme))), null, 2)}\n`)
  })
}

// Width sweep: each screen at the brief's widths, light theme, checking for sideways scroll and that the full-width
// tab bar spans the window with the content clear of it. Screenshots go to widths/ for review.
const WIDTHS = [375, 390, 430, 768, 1024, 1440] as const
const SCREENS = ["/tonight", "/shelf", "/plays", "/discover", "/stats"] as const

test(`SP-UI-09 ${STAGE} width sweep`, async ({ page }) => {
  test.setTimeout(180_000)
  await prepare(page, "light")
  const results: Record<string, unknown> = {}
  mkdirSync(`${SHOTS}/widths`, { recursive: true })
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: width < 768 ? 844 : 900 })
    for (const path of SCREENS) {
      await page.goto(path)
      // Lazy artwork below the fold never loads at wide sizes, so wait for the network rather than every image.
      await page.waitForLoadState("networkidle")
      await page.waitForFunction(() => !document.querySelector('[aria-busy="true"]'))
      await page.waitForTimeout(400)
      const check = await page.evaluate(() => {
        const nav = document.querySelector("nav[aria-label='Primary']")!.getBoundingClientRect()
        return {
          sidewaysScroll: document.documentElement.scrollWidth > window.innerWidth,
          navSpansWindow: Math.round(nav.left) === 0 && Math.round(nav.right) === window.innerWidth,
          navAtBottom: Math.round(nav.bottom) === window.innerHeight,
        }
      })
      results[`${width}${path}`] = check
      expect(check.sidewaysScroll, `${width} ${path}`).toBe(false)
      expect(check.navSpansWindow, `${width} ${path}`).toBe(true)
      await page.screenshot({ path: `${SHOTS}/widths/${width}${path.replace("/", "-")}.png` })
    }
  }
  writeFileSync(`${SHOTS}/widths/metrics.json`, `${JSON.stringify(results, null, 2)}\n`)
})
