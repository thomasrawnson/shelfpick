import { expect, test, type Page, type Route } from "@playwright/test"

import { LOCAL_PASSWORD, logIn } from "./support"
import { GAMES, cover, mockShelf } from "./ui-fixtures"

// SP-PLAY-OWNERSHIP-01 A. Shelf → Add game must only ever offer actions for the title currently in the box.
// BoardGameGeek search and the add call are stubbed so each response's timing and outcome is controlled;
// sign-in, the shelf and everything else use the real local backend.
const FREE_EMAIL = "local-free@shelfpick.app"

const FLIP_7 = [{ bgg_id: 420087, name: "Flip 7", year_published: 2024, owned: false, wishlisted: false }]
const SKULL_KING = [
  { bgg_id: 150145, name: "Skull King", year_published: 2013, owned: false, wishlisted: false },
  { bgg_id: 380607, name: "Skull King", year_published: 2023, owned: false, wishlisted: false },
]

type SearchReply = { status?: number, json: unknown, delayMs?: number }

// Answers each /collection/search by its query; unknown queries fail loudly.
async function stubSearch(page: Page, replies: Record<string, SearchReply | (() => SearchReply)>) {
  const seen: string[] = []
  await page.route(/\/collection\/search\?/, async (route: Route) => {
    const query = new URL(route.request().url()).searchParams.get("query") ?? ""
    seen.push(query)
    const entry = replies[query]
    const reply = typeof entry === "function" ? entry() : entry
    if (!reply) {
      await route.fulfill({ status: 500, json: { detail: `unexpected query ${query}` } })
      return
    }
    if (reply.delayMs) await new Promise((resolve) => setTimeout(resolve, reply.delayMs))
    await route.fulfill({ status: reply.status ?? 200, json: reply.json }).catch(() => {})
  })
  return seen
}

// Records every add-to-Owned write and answers with a minimal game.
async function stubAdds(page: Page, status = 200, delayMs = 0) {
  const writes: number[] = []
  await page.route(/\/collection\/games\/\d+$/, async (route) => {
    if (route.request().method() !== "POST") return route.fallback()
    const bggId = Number(route.request().url().split("/").pop())
    writes.push(bggId)
    if (delayMs) await new Promise((resolve) => setTimeout(resolve, delayMs))
    const hit = [...FLIP_7, ...SKULL_KING].find((game) => game.bgg_id === bggId)
    if (status !== 200) {
      await route.fulfill({ status, json: { detail: "BoardGameGeek is busy. Try again." } })
      return
    }
    await route.fulfill({
      json: { bgg_id: bggId, name: hit?.name ?? "Game", year_published: hit?.year_published, owned: true, categories: [], mechanics: [] },
    })
  })
  return writes
}

async function openSearch(page: Page) {
  await logIn(page, FREE_EMAIL, LOCAL_PASSWORD)
  await expect(page).not.toHaveURL(/\/login/)
  await page.goto("/collection")
  await page.getByRole("button", { name: "Add game" }).click()
  return page.locator("#add-game-panel")
}

async function searchFor(page: Page, title: string) {
  const panel = page.locator("#add-game-panel")
  await panel.getByLabel("Game title").fill(title)
  await panel.getByLabel("Game title").press("Enter")
}

test.use({ viewport: { width: 375, height: 667 } })

test("a failed search never leaves the previous title's actions behind", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "iPhone SE", "one phone project covers this flow")
  let skullKingFails = true
  await stubSearch(page, {
    "Flip 7": { json: FLIP_7 },
    "Skull King": () => skullKingFails
      ? { status: 503, json: { detail: "BoardGameGeek is unavailable. Try again shortly." } }
      : { json: SKULL_KING },
  })
  const writes = await stubAdds(page)
  const panel = await openSearch(page)

  await searchFor(page, "Flip 7")
  await expect(panel.getByRole("button", { name: "Add to Owned: Flip 7, 2024" })).toBeEnabled()

  await searchFor(page, "Skull King")
  await expect(panel.getByRole("alert")).toContainText("Couldn't search BoardGameGeek")
  await expect(panel.getByText("Flip 7", { exact: true })).toHaveCount(0)
  await expect(panel.getByRole("button", { name: /^Add to Owned/ })).toHaveCount(0)
  await expect(panel.getByLabel("Game title")).toHaveValue("Skull King")

  skullKingFails = false
  await panel.getByRole("button", { name: "Try again" }).click()
  await expect(panel.getByRole("alert")).toHaveCount(0)
  await expect(panel.getByRole("status")).toContainText('2 results for "Skull King"')
  await panel.getByRole("button", { name: "Add to Owned: Skull King, 2023" }).click()
  await expect(panel.getByRole("status")).toContainText("Skull King added to Owned")
  expect(writes).toEqual([380607])
})

test("a slow earlier search cannot replace a newer one", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "iPhone SE", "one phone project covers this flow")
  await stubSearch(page, {
    "Flip 7": { json: FLIP_7, delayMs: 1_500 },
    "Skull King": { json: SKULL_KING },
  })
  const panel = await openSearch(page)

  await searchFor(page, "Flip 7")
  await expect(panel.getByRole("status")).toContainText('Searching for "Flip 7"')
  await searchFor(page, "Skull King")
  await expect(panel.getByRole("status")).toContainText('2 results for "Skull King"')
  await page.waitForTimeout(2_000)
  await expect(panel.getByText("Flip 7", { exact: true })).toHaveCount(0)
  await expect(panel.getByRole("status")).toContainText('2 results for "Skull King"')
})

test("a late failure from an abandoned search is not shown", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "iPhone SE", "one phone project covers this flow")
  await stubSearch(page, {
    "Flip 7": { status: 503, json: { detail: "BoardGameGeek is unavailable." }, delayMs: 1_500 },
    "Skull King": { json: SKULL_KING },
  })
  const panel = await openSearch(page)

  await searchFor(page, "Flip 7")
  await searchFor(page, "Skull King")
  await expect(panel.getByRole("status")).toContainText('2 results for "Skull King"')
  await page.waitForTimeout(2_000)
  await expect(panel.getByRole("alert")).toHaveCount(0)
  await expect(panel.getByRole("button", { name: "Add to Owned: Skull King, 2013" })).toBeEnabled()
})

test("editing or clearing the title withdraws results and ignores the pending reply", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "iPhone SE", "one phone project covers this flow")
  await stubSearch(page, {
    "Flip 7": { json: FLIP_7 },
    "Skull King": { json: SKULL_KING, delayMs: 1_500 },
  })
  const writes = await stubAdds(page)
  const panel = await openSearch(page)

  await searchFor(page, "Flip 7")
  await expect(panel.getByRole("button", { name: "Add to Owned: Flip 7, 2024" })).toBeVisible()
  // Editing the text withdraws the old rows before anything new is searched.
  await panel.getByLabel("Game title").press("End")
  await panel.getByLabel("Game title").press("Backspace")
  await expect(panel.getByRole("button", { name: /^Add to Owned/ })).toHaveCount(0)

  await searchFor(page, "Skull King")
  await panel.getByLabel("Game title").fill("")
  await page.waitForTimeout(2_000)
  await expect(panel.getByRole("button", { name: /^Add to Owned/ })).toHaveCount(0)
  await expect(panel.getByRole("status")).not.toContainText("results")
  expect(writes).toEqual([])
})

test("closing during a search and reopening starts clean", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "iPhone SE", "one phone project covers this flow")
  await stubSearch(page, { "Flip 7": { json: FLIP_7, delayMs: 1_000 } })
  const panel = await openSearch(page)
  await searchFor(page, "Flip 7")
  await panel.getByRole("button", { name: "Close" }).click()
  await page.waitForTimeout(1_500)
  await page.getByRole("button", { name: "Add game" }).click()
  await expect(panel.getByLabel("Game title")).toHaveValue("")
  await expect(panel.getByRole("button", { name: /^Add to Owned/ })).toHaveCount(0)
})

test("a failed add keeps the results and says what failed", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "iPhone SE", "one phone project covers this flow")
  await stubSearch(page, { "Skull King": { json: SKULL_KING } })
  const writes = await stubAdds(page, 503, 800)
  const panel = await openSearch(page)

  await searchFor(page, "Skull King")
  const add = panel.getByRole("button", { name: "Add to Owned: Skull King, 2013" })
  // A second tap while the first is in flight sends nothing.
  await add.click()
  const inFlight = panel.getByRole("button", { name: "Adding to Owned...: Skull King, 2013" })
  await expect(inFlight).toBeDisabled()
  await inFlight.dispatchEvent("click")
  await expect(panel.getByRole("alert")).toContainText("Couldn't add Skull King (2013) to Owned")
  await expect(panel.getByRole("alert")).not.toContainText("search")
  await expect(panel.getByRole("button", { name: "Try again" })).toHaveCount(0)
  await expect(add).toBeEnabled()
  expect(writes).toEqual([150145])
})

// Evidence: the playtest's failure state after the fix, at the three phone sizes and both schemes.
const SHOTS = "../docs/screenshots/sp-play-ownership-01/a-search"
for (const [width, height] of [[375, 667], [390, 844], [430, 932]] as const) {
  for (const scheme of ["light", "dark"] as const) {
    test(`capture failed search ${width} ${scheme}`, async ({ page }, testInfo) => {
      test.skip(testInfo.project.name !== "iPhone SE", "captures run once")
      await page.setViewportSize({ width, height })
      await page.emulateMedia({ colorScheme: scheme })
      await stubSearch(page, {
        "Flip 7": { json: FLIP_7 },
        "Skull King": { status: 503, json: { detail: "BoardGameGeek is unavailable. Try again shortly." } },
      })
      const panel = await openSearch(page)
      await searchFor(page, "Flip 7")
      await expect(panel.getByRole("button", { name: "Add to Owned: Flip 7, 2024" })).toBeVisible()
      await searchFor(page, "Skull King")
      await expect(panel.getByRole("alert")).toBeVisible()
      await expect(panel.getByRole("button", { name: /^Add to Owned/ })).toHaveCount(0)
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
      await panel.screenshot({ path: `${SHOTS}/${width}-failed-search-${scheme}.png` })
    })
  }
}

test("an owned expansion is labelled on the shelf and has no Log play button", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "iPhone SE", "one phone project covers this flow")
  const expansion = { ...GAMES[1], bgg_id: 193065, name: "Clockwork Market: Night Shift", is_expansion: true }
  await mockShelf(page, [GAMES[0], expansion])
  await page.route(/\/games\/193065\/plays/, route => route.fulfill({
    json: { bgg_id: 193065, play_count: 0, last_played_at: null, average_players: null, average_duration_minutes: null, recent_plays: [] },
  }))
  await logIn(page, FREE_EMAIL, LOCAL_PASSWORD)
  await expect(page).not.toHaveURL(/\/login/)
  await page.goto("/collection")

  await expect(page.getByText("1 game · 1 expansion")).toBeVisible()
  const tile = page.getByRole("button", { name: /^Clockwork Market: Night Shift/ })
  await expect(tile).toContainText("Expansion")

  await page.getByRole("button", { name: "Unplayed" }).click()
  await expect(tile).toHaveCount(0)
  await page.getByRole("button", { name: "All", exact: true }).click()

  await tile.click()
  await expect(page.getByText("Log your plays on the base game.")).toBeVisible()
  await expect(page.getByRole("button", { name: /log play/i })).toHaveCount(0)
})

test("results show a cover, year and publisher, and a missing cover keeps its place", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "iPhone SE", "one phone project covers this flow")
  await stubSearch(page, { "Spirit Island": { json: [
    { bgg_id: 1, name: "Spirit Island", year_published: 2017, item_type: "boardgame", publisher: "Greater Than Games", thumbnail_url: cover(2), owned: true, wishlisted: false },
    { bgg_id: 2, name: "Spirit Island: Branch & Claw", year_published: 2017, item_type: "boardgameexpansion", publisher: "Greater Than Games", thumbnail_url: cover(3), owned: false, wishlisted: false },
    { bgg_id: 3, name: "Spirit Island Fan Set", year_published: null, item_type: "boardgame", owned: false, wishlisted: false },
  ] } })
  const panel = await openSearch(page)
  await searchFor(page, "Spirit Island")
  await expect(panel.getByText("2017 · Greater Than Games · Expansion")).toBeVisible()
  await expect(panel.locator(".search-result-cover img")).toHaveCount(2)
  const boxes = await panel.locator(".search-result-cover").evaluateAll((items) => items.map((item) => item.clientWidth))
  expect(boxes).toEqual([52, 52, 52])
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)
})
