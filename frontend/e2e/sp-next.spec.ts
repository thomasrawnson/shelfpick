import { expect, test, type Page } from "@playwright/test"

import { authForm, logIn, runLocalAccounts, WEB_ORIGIN } from "./support"
import { GAMES, mockShelf } from "./ui-fixtures"

// SP-NEXT acceptance in the browser, against the local backend. Discover results, Picker matches,
// BoardGameGeek sync and billing are mocked, and PostHog is intercepted: nothing leaves this machine.
const SHOTS = "../docs/screenshots/sp-next"
const FREE = "local-free@shelfpick.app"

test.use({ viewport: { width: 390, height: 844 } })
test.beforeEach(({ browserName }, testInfo) => { test.skip(browserName !== "webkit" || testInfo.project.name !== "iPhone 15") })

function mockForYou(page: Page, count: number, locked: number) {
  return page.route(/\/discover\?mode=for_you/, (route) => route.fulfill({
    headers: {
      "access-control-allow-origin": "*",
      "access-control-expose-headers": "X-ShelfPick-Personalisation, X-ShelfPick-Personalisation-Signals, X-ShelfPick-Locked-Results",
      "X-ShelfPick-Personalisation": "personalised",
      "X-ShelfPick-Personalisation-Signals": "collection",
      "X-ShelfPick-Locked-Results": String(locked),
    },
    json: GAMES.slice(0, count).map((game) => ({
      game: { ...game, owned: false }, score: 8, reasons: ["Matches your shelf"], wishlisted: false, source_rank: null,
      section: "Matches your collection",
    })),
  }))
}

const mockHot = (page: Page) => page.route(/\/discover\?mode=hot/, (route) => route.fulfill({
  json: GAMES.slice(0, 4).map((game) => ({
    game: { ...game, owned: false }, score: 0, reasons: ["Currently hot on BoardGameGeek"], wishlisted: false,
    source_rank: null, section: null,
  })),
}))

async function expectBggCredit(page: Page, label: string) {
  const link = page.getByRole("link", { name: /Powered by BoardGameGeek/ })
  await link.scrollIntoViewIfNeeded()
  await expect(link).toHaveAttribute("href", "https://boardgamegeek.com/")
  const logo = link.getByRole("img", { name: "Powered by BoardGameGeek" })
  await expect(logo).toBeVisible()
  await expect.poll(() => logo.evaluate((image: HTMLImageElement) => image.naturalWidth), label).toBeGreaterThan(0)
  expect((await logo.boundingBox())!.width, `${label}: logo width`).toBeGreaterThanOrEqual(150)
}

for (const account of [{ email: FREE, name: "free" }, { email: "local-pro@shelfpick.app", name: "pro" }] as const) {
  test(`${account.name}: Discover offers Hot and For You only, with no Top 100 or unavailable notice`, async ({ page }) => {
    await mockHot(page)
    await mockForYou(page, account.name === "free" ? 3 : 8, account.name === "free" ? 7 : 0)
    await logIn(page, account.email)
    await expect(page).toHaveURL(/\/tonight/)
    await page.goto("/discover")
    const lists = page.getByRole("group", { name: "Discover lists" })
    await expect(lists.getByRole("button")).toHaveText([/^Hot/, /^For You/])
    for (const list of [/^Hot/, /^For You/]) {
      await lists.getByRole("button", { name: list }).click()
      await expect(page.locator(".discover-card").first()).toBeVisible()
      await expect(page.getByText(/top 100|unavailable/i)).toHaveCount(0)
    }
    if (account.name === "free") {
      await expect(page.locator(".discover-card")).toHaveCount(3)
      const locked = page.getByRole("region", { name: "7 more picks are locked" })
      await page.screenshot({ path: `${SHOTS}/for-you-free.png`, fullPage: true })
      await locked.scrollIntoViewIfNeeded()
      await page.screenshot({ path: `${SHOTS}/for-you-free-locked.png` })
      await locked.getByRole("button", { name: "See what Pro includes" }).click()
      await expect(page).toHaveURL(/\/settings\/pro/)
    } else {
      await expect(page.locator(".discover-card")).toHaveCount(8)
      await expect(page.locator(".discover-locked")).toHaveCount(0)
      await page.screenshot({ path: `${SHOTS}/for-you-pro.png` })
    }
  })
}

test("the BoardGameGeek logo is shown and linked wherever BoardGameGeek data first appears", async ({ page }) => {
  await mockShelf(page)
  await mockHot(page)
  await logIn(page, "local-onboarding@shelfpick.app")
  await expect(page).toHaveURL(/\/onboarding/)
  await page.getByRole("button", { name: "Get started" }).click()
  await expectBggCredit(page, "onboarding import")
  await page.screenshot({ path: `${SHOTS}/bgg-onboarding.png` })

  await page.evaluate(() => localStorage.removeItem("boardgamepicker_access_token"))
  await logIn(page, FREE)
  await expect(page).toHaveURL(/\/tonight/)
  for (const [name, path] of [["shelf", "/shelf/owned"], ["discover", "/discover"], ["settings", "/settings"],
    ["settings-about", "/settings/help"], ["settings-sync", "/settings/collection-data"]] as const) {
    await page.goto(path)
    await expectBggCredit(page, name)
    await page.screenshot({ path: `${SHOTS}/bgg-${name}.png` })
  }
})

// The whole install-to-purchase path, each step done twice.
async function walkFunnel(page: Page, choice: "Share usage data" | "Not now", settle: () => Promise<void>) {
  const free = { app_user_id: "00000000-0000-4000-8000-000000000001", billing_available: true, pro: false, source: null, plan: null, expires_at: null }
  await mockShelf(page)
  await mockHot(page)
  await page.route("**/auth/register", (route) => route.fulfill({ status: 201, json: { message: "Check your email to continue." } }))
  await page.route("**/collection/sync", (route) => route.fulfill({
    json: { username: "sample", games_synced: 3, games_added: 3, games_removed: 0, games_updated: 0 },
  }))
  await page.route(/\/picker\/options/, (route) => route.fulfill({ json: { categories: [], mechanics: [] } }))
  await page.route(/\/picker\?/, (route) => route.fulfill({
    json: { matches: [{ game: GAMES[0], score: 90, reasons: ["Great at 3 players"] }], guidance: null, session_id: null },
  }))
  await page.route("**/billing/account", (route) => route.fulfill({ json: free }))
  await page.route("**/billing/sync", (route) => route.fulfill({ json: free }))

  // 1. First open, and the person's choice.
  await page.goto("/login")
  await page.getByRole("button", { name: choice }).click()
  await settle()

  // 2. Register (twice).
  for (const attempt of [1, 2]) {
    await page.goto("/login")
    await page.getByRole("button", { name: "Register" }).click()
    const form = authForm(page)
    await form.getByLabel("Email").fill(`funnel-${attempt}@shelfpick.app`)
    await form.getByLabel("Name", { exact: true }).fill("Funnel")
    await form.getByLabel("New password", { exact: true }).fill("ShelfPickLocal123!")
    await form.getByRole("checkbox").check()
    await form.locator('button[type="submit"]').click()
    await expect(page.getByRole("status").filter({ hasText: "Check your email" })).toBeVisible()
    await settle()
  }

  await logIn(page, FREE)
  await expect(page).toHaveURL(/\/tonight/)

  // 3. Import a collection (twice).
  await page.goto("/settings/collection-data")
  for (let attempt = 0; attempt < 2; attempt += 1) {
    await page.getByPlaceholder("Your BGG username").fill("sample")
    const synced = page.waitForResponse("**/collection/sync")
    await page.getByRole("button", { name: /sync/i }).first().click()
    await synced
    await settle()
  }

  // 4. First pick (twice).
  for (let attempt = 0; attempt < 2; attempt += 1) {
    await page.goto("/tonight")
    await page.getByRole("button", { name: "3 players" }).click()
    await page.getByRole("button", { name: "Find a game" }).click()
    const time = page.getByRole("heading", { name: /How much time/ })
    if (await time.waitFor({ timeout: 2_000 }).then(() => true, () => false)) {
      await page.getByRole("button", { name: /Standard/ }).click()
      await page.getByRole("button", { name: "Find a game" }).click()
    }
    await expect(page.locator(".picker-result-card")).toBeVisible()
    await settle()
  }

  // 5. Come back later (twice): the app was last active more than half an hour ago.
  for (let attempt = 0; attempt < 2; attempt += 1) {
    await page.evaluate(() => {
      if (localStorage.getItem("shelfpick.analytics.last-active")) {
        localStorage.setItem("shelfpick.analytics.last-active", String(Date.now() - 31 * 60 * 1000))
      }
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" })
      document.dispatchEvent(new Event("visibilitychange"))
    })
    await settle()
  }

  // 6 and 7. The paywall, then a purchase (twice).
  for (let attempt = 0; attempt < 2; attempt += 1) {
    await page.goto("/settings")
    await page.getByRole("link", { name: /^Unlock ShelfPick Pro/ }).click()
    await page.getByRole("button", { name: /Buy for \[lifetime price\]/ }).click()
    await settle()
  }
}

async function interceptPostHog(page: Page) {
  const bodies: string[] = []
  // posthog-js drops events from automated browsers.
  await page.addInitScript(() => Object.defineProperty(navigator, "webdriver", { get: () => false }))
  await page.context().route(/posthog\.com/, (route) => {
    bodies.push(route.request().postData() ?? "")
    return route.fulfill({ status: 200, headers: { "access-control-allow-origin": WEB_ORIGIN, "access-control-allow-credentials": "true" }, json: { status: 1 } })
  })
  type Event = { event: string; properties: Record<string, unknown> }
  const events = (): Event[] => bodies.flatMap((body) => {
    if (!body) return []
    const text = body.startsWith("data=") ? Buffer.from(decodeURIComponent(body.slice(5)), "base64").toString() : body
    const parsed = JSON.parse(text) as Event | Event[] | { batch: Event[] }
    return Array.isArray(parsed) ? parsed : "batch" in parsed ? parsed.batch : [parsed]
  })
  return { bodies, events }
}

const FUNNEL = ["app_installed", "account_created", "collection_import_completed", "first_pick_shown", "second_session",
  "paywall_viewed", "purchase_completed"]

test.describe("funnel events", () => {
  test.use({ storageState: { cookies: [], origins: [] } })
  test.setTimeout(150_000)
  test.use({ actionTimeout: 15_000 })

  test("with consent, each of the seven steps is sent exactly once", async ({ page }) => {
    runLocalAccounts("reset-rate-limits")
    const posthog = await interceptPostHog(page)
    // The SDK sends in batches every few seconds.
    await walkFunnel(page, "Share usage data", () => page.waitForTimeout(3_500))
    await expect.poll(() => posthog.events().some((event) => event.event === "purchase_completed")).toBe(true)
    await page.waitForTimeout(4_000)
    const counts = Object.fromEntries(FUNNEL.map((name) => [name, posthog.events().filter((event) => event.event === name).length]))
    expect(counts).toEqual(Object.fromEntries(FUNNEL.map((name) => [name, 1])))
    const sent = (name: string) => posthog.events().find((event) => event.event === name)!.properties
    expect(sent("collection_import_completed").source).toBe("bgg")
    expect(sent("paywall_viewed").entry).toBe("settings")
    expect(sent("purchase_completed").product).toBe("com.plutonightlabs.shelfpick.pro.lifetime")
    expect(JSON.stringify(posthog.events())).not.toContain("@shelfpick.app")
  })

  test("without consent, nothing is sent", async ({ page }) => {
    runLocalAccounts("reset-rate-limits")
    const posthog = await interceptPostHog(page)
    await walkFunnel(page, "Not now", () => page.waitForTimeout(500))
    await page.waitForTimeout(5_000)
    expect(posthog.bodies).toEqual([])
    expect(await page.evaluate(() => Object.keys(localStorage).filter((key) => /analytics\.(sent|last-active)|^ph_/.test(key)))).toEqual([])
  })
})
