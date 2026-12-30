import AxeBuilder from "@axe-core/playwright"
import { expect, test, type Page } from "@playwright/test"

import { logIn, ANALYTICS_ANSWERED } from "./support"
import { cover, GAMES } from "./ui-fixtures"

// SHELF-PLAYS-001: the Plays history grouped by month and day, three lines a row, Log again behind a swipe.
const SHOTS = "test-results/shelf-plays-001"
const AUTH_STATE = "test-results/.plays-history-auth.json"
test.use({ storageState: AUTH_STATE })

test.beforeAll(async ({ browser }) => {
  const context = await browser.newContext({ storageState: ANALYTICS_ANSWERED })
  const page = await context.newPage()
  await logIn(page, "local-free@shelfpick.app")
  await expect(page).toHaveURL(/\/tonight/)
  await context.storageState({ path: AUTH_STATE })
  await context.close()
})

type Row = { game: number; at: string; minutes?: number; people?: string[]; win?: string[]; tie?: string[]; coop?: "won" | "lost" }
const LONG = "Bartholomew Featherstonehaugh-Cholmondeley the Third"
const FAMILY = ["Dad", "Monika", "Tom", "Mum", "Wales", "James", "Sister"]
const NAMES = ["Final Titan", "Quest", "Flip 7: With A Vengeance", GAMES[8].name, "Solo Peak"]

const ROWS: Row[] = [
  { game: 0, at: "2026-12-26T21:00:00", minutes: 58, people: ["Sister", "James", "Tom"], win: ["James"] },
  { game: 1, at: "2026-12-26T20:00:00", people: FAMILY, tie: ["Dad", "Tom", "James"] },
  { game: 1, at: "2026-12-26T19:00:00", minutes: 35, people: FAMILY, tie: ["Dad", "Monika", "Wales", "Sister"] },
  { game: 2, at: "2026-12-26T18:00:00", people: ["Dad", "Sister", "Mum", "Wales", "Tom"], win: ["Dad"] },
  { game: 0, at: "2026-12-25T20:00:00", minutes: 37, people: ["Sister", "Tom"], win: ["Tom"] },
  { game: 1, at: "2026-12-25T19:00:00", minutes: 42, people: ["Mum", "Dad", "James", "Tom", "Sister"], win: ["Mum"] },
  { game: 3, at: "2026-12-20T19:00:00", minutes: 130, people: [LONG, "Tom", "Mum"], win: [LONG] },
  { game: 0, at: "2026-12-19T19:00:00", people: ["Ann", "Bob"] },
  { game: 2, at: "2026-12-18T19:00:00", minutes: 20, people: FAMILY, win: ["Wales"] },
  { game: 1, at: "2026-12-17T19:00:00", people: ["Ann", "Bob", "Cy", "Di"], win: ["Ann", "Cy"] },
  { game: 4, at: "2026-11-30T19:00:00", minutes: 35, people: ["Tom"], win: ["Tom"] },
  { game: 3, at: "2025-12-31T23:30:00", minutes: 60, people: ["Tom", "Mum"], coop: "won" },
  { game: 3, at: "2025-12-31T21:30:00", minutes: 60, people: ["Tom", "Mum"], coop: "lost" },
]

async function openPlays(page: Page, rows: Row[] = ROWS, laterPages = Promise.resolve()) {
  await page.clock.setFixedTime(new Date("2026-12-28T12:00:00"))
  const games = NAMES.map((name, index) => ({
    ...GAMES[index], bgg_id: 1000 + index, name,
    // The last game has no artwork.
    thumbnail_url: index === 4 ? null : cover(index), image_url: index === 4 ? null : cover(index),
  }))
  const ids = new Map<string, number>()
  const plays = rows.map((row, index) => ({
    id: 9000 - index, bgg_id: 1000 + row.game, played_at: new Date(row.at).toISOString(), player_count: row.people?.length ?? 0,
    duration_minutes: row.minutes ?? null, location: null, source: "app",
    outcome_type: row.coop ? "cooperative" : "competitive", coop_result: row.coop ?? null,
    participants: (row.people ?? []).map((name, n) => {
      if (!ids.has(name)) ids.set(name, ids.size + 1)
      const outcome = row.win?.includes(name) ? "win" : row.tie?.includes(name) ? "draw" : row.win || row.tie ? "loss" : "none"
      return { id: index * 20 + n, player_id: ids.get(name), name, score: null, is_winner: outcome === "win", outcome, team: null, rank: null, role: null }
    }),
  }))
  await page.route(/\/games(\?.*)?$/, route => route.fulfill({ json: games }))
  await page.route(/\/plays\?/, async route => {
    const url = new URL(route.request().url())
    const offset = Number(url.searchParams.get("offset")), limit = Number(url.searchParams.get("limit"))
    if (offset > 0) await laterPages
    return route.fulfill({ json: { total: plays.length, plays: plays.slice(offset, offset + limit) } })
  })
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" })
  await page.goto("/plays")
  await expect(page.locator(".plays-card").first()).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
}

const row = (page: Page, index: number) => page.locator(".plays-card").nth(index)
// What a person can see on the third line.
const people = (page: Page, index: number) => row(page, index).locator(".plays-people").evaluate(line =>
  [...line.querySelectorAll<HTMLElement>(".plays-result, [data-name], .plays-more")]
    .filter(part => getComputedStyle(part).visibility !== "hidden")
    .map(part => [...part.childNodes].filter(node => !(node instanceof Element && node.classList.contains("sr-only"))).map(node => node.textContent).join(""))
    .join("|"))

test("groups by month and day with whole-month totals", async ({ page }) => {
  await openPlays(page)
  await expect(page.locator(".plays-count")).toHaveText("13")
  await expect(page.locator(".plays-month h2")).toHaveText(["December 2026", "November 2026", "December 2025"])
  await expect(page.locator(".plays-month-summary")).toHaveText([
    "10 plays · 4 games · 5h 22m recorded", "1 play · 1 game · 35m", "2 plays · 1 game · 2h",
  ])
  await expect(page.locator(".plays-day-head").first()).toHaveText("Saturday 264 plays")
  await expect(page.locator(".plays-day-head").nth(1)).toHaveText("Friday 252 plays")
  await expect(page.locator(".plays-day").first().locator("strong")).toHaveText(["Final Titan", "Quest", "Quest", "Flip 7: With A Vengeance"])
  await page.screenshot({ path: `${SHOTS}/${test.info().project.name}.png` })
  await page.screenshot({ path: `${SHOTS}/${test.info().project.name}-full.png`, fullPage: true })
  await page.getByRole("button", { name: "30 days" }).click()
  await expect(page.locator(".plays-month h2")).toHaveText(["December 2026", "November 2026"])
  await page.getByRole("button", { name: "Filters", exact: true }).click()
  await page.getByLabel("Player", { exact: true }).selectOption("Monika")
  await expect(page.locator(".plays-month-summary")).toHaveText(["3 plays · 2 games · 55m recorded"])
  await expect(page.locator(".plays-count")).toHaveText("3 of 13")
  await page.getByLabel("Game", { exact: true }).selectOption("1004")
  await expect(page.getByText("No plays match")).toBeVisible()
  await expect(page.locator(".plays-month")).toHaveCount(0)
})

test("the people line covers wins, ties, team wins, co-op and no result, and never overflows", async ({ page }) => {
  await openPlays(page)
  expect(await people(page, 0)).toBe("|James| · Sister| · Tom")
  // Only the players who tied are named; everyone else is in the count.
  expect(await people(page, 1)).toBe("Tied| · Dad|, Tom|, James|+4")
  expect(await people(page, 4)).toBe("|Tom| · Sister")
  expect(await people(page, 7)).toBe("Ann| · Bob")
  await expect(row(page, 7).locator("svg")).toHaveCount(0)
  expect(await people(page, 9)).toBe("|Ann|, Cy| · Bob| · Di")
  expect(await people(page, 11)).toBe("Won together| · Tom| · Mum")
  expect(await people(page, 12)).toBe("Lost together| · Tom| · Mum")
  for (let index = 0; index < ROWS.length; index += 1) {
    const text = await people(page, index)
    // Shown names and +N always add up to everyone who played.
    const shown = text.split("|").filter(part => ROWS[index].people!.includes(part.replace(/^( · |, )/, ""))).length
    expect(shown + Number(/\+(\d+)$/.exec(text)?.[1] ?? 0), text).toBe(ROWS[index].people!.length)
    const inside = await row(page, index).locator(".plays-people").evaluate(line => {
      const edge = line.getBoundingClientRect().right + 1
      return [...line.querySelectorAll("[data-name], .plays-more")].filter(part => getComputedStyle(part).visibility !== "hidden").every(part => part.getBoundingClientRect().right <= edge)
    })
    expect(inside, `row ${index}: ${text}`).toBe(true)
  }
  // Rows without a wrapped title keep the compact height.
  expect((await row(page, 0).boundingBox())!.height).toBeLessThanOrEqual(86)
})

test("the row, the cover, a name and Log again each do their own job", async ({ page }) => {
  await openPlays(page)
  const first = row(page, 0)
  const sheet = page.getByRole("dialog")
  const again = first.getByRole("button", { name: "Log again: Final Titan" })
  await expect(again).not.toBeInViewport()
  // A tap on the blank end of the people line still opens the play.
  const box = (await first.boundingBox())!
  await page.mouse.click(box.x + box.width - 6, box.y + box.height - 14)
  await expect(sheet.getByText("Edit play")).toBeVisible()
  // Log again without a swipe, with the same players and nothing saved yet.
  await sheet.getByRole("button", { name: "Log again" }).click()
  await expect(sheet.getByText("Log play")).toBeVisible()
  await expect(sheet.getByPlaceholder("Player name").first()).toHaveValue("Sister")
  await sheet.getByRole("button", { name: "Cancel" }).click()
  await expect(page.locator(".plays-count")).toHaveText("13")

  // The swipe shows one row's action at a time.
  const swipe = (index: number) => row(page, index).locator(".plays-swipe").evaluate(element => {
    element.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }))
    element.scrollTo({ left: 200, behavior: "smooth" })
  })
  await swipe(0)
  await expect(again).toBeInViewport({ ratio: 0.9 })
  await page.screenshot({ path: `${SHOTS}/${test.info().project.name}-swiped.png` })
  await swipe(1)
  await expect(row(page, 1).getByRole("button", { name: "Log again: Quest" })).toBeInViewport({ ratio: 0.9 })
  await expect(again).not.toBeInViewport()
  // The first row closing must not close the second.
  await page.waitForTimeout(600)
  await expect(row(page, 1).getByRole("button", { name: "Log again: Quest" })).toBeInViewport({ ratio: 0.9 })
  await row(page, 1).getByRole("button", { name: "Log again: Quest" }).click()
  await expect(sheet.getByText("Log play")).toBeVisible()
  await sheet.getByRole("button", { name: "Cancel" }).click()

  await first.getByRole("link", { name: "See James's stats" }).click()
  await expect(page).toHaveURL(/\/stats\/players\/\d+$/)
})

test("six plays fit on a large iPhone's first screen", async ({ page }) => {
  // iPhone 16 Pro Max, less the 62px status bar area the app keeps clear.
  await page.setViewportSize({ width: 440, height: 894 })
  await openPlays(page)
  const floor = (await page.getByRole("navigation", { name: "Primary" }).boundingBox())!.y
  const boxes = await page.locator(".plays-card").evaluateAll(cards => cards.map(card => card.getBoundingClientRect().bottom))
  await page.screenshot({ path: `${SHOTS}/${test.info().project.name}-pro-max.png` })
  expect(boxes.filter(bottom => bottom <= floor).length).toBeGreaterThanOrEqual(6)
})

test("totals wait for the whole history, and 1,000 plays mount in batches", async ({ page }) => {
  const many = Array.from({ length: 1000 }, (_, index): Row => ({
    game: index % 4, at: new Date(new Date("2026-12-27T12:00:00").getTime() - Math.floor(index / 8) * 86_400_000).toISOString(), minutes: 30, people: ["Tom", "Mum"], win: ["Tom"],
  }))
  let release = () => {}
  const held = new Promise<void>(resolve => { release = resolve })
  await openPlays(page, many, held)
  await expect(page.locator(".plays-month-summary").first()).toHaveText(/^\s*$/)
  await expect(page.locator(".plays-day-head span")).toHaveCount(0)
  release()
  // 27 December days at 8 plays each, though only the first batch is mounted.
  await expect(page.locator(".plays-month-summary").first()).toHaveText("216 plays · 4 games · 108h")
  expect(await page.locator(".plays-card").count()).toBeLessThan(200)
  const before = await page.locator(".plays-card").count()
  await page.locator(".plays-card").last().scrollIntoViewIfNeeded()
  await expect.poll(() => page.locator(".plays-card").count()).toBeGreaterThan(before)
})

for (const scheme of ["light", "dark"] as const) {
  test(`no accessibility violations (${scheme})`, async ({ page }) => {
    await openPlays(page)
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" })
    const { violations } = await new AxeBuilder({ page }).include(".plays-screen").analyze()
    expect(violations.map(violation => [violation.id, violation.nodes[0].html])).toEqual([])
  })
}

test("at accessibility text sizes every name shows and nothing leaves the screen", async ({ page }) => {
  await openPlays(page)
  for (const px of [28, 40, 53]) {
    await page.evaluate(size => { document.documentElement.style.fontSize = `${size}px` }, px)
    await page.waitForTimeout(150)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
    await expect(row(page, 8).locator("[data-name].is-hidden")).toHaveCount(0)
    await page.screenshot({ path: `${SHOTS}/${test.info().project.name}-text-${px}.png` })
  }
})
