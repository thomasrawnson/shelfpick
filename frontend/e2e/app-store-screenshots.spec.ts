import { execFileSync } from "node:child_process"
import { readFileSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

import { expect, test, type Browser, type Locator, type Page } from "@playwright/test"

import { ANALYTICS_ANSWERED, API_ORIGIN, BACKEND_DIR, WEB_ORIGIN, backendEnv, backendPython, logIn } from "./support"
import { GAMES, NAMES, mockDiscover, mockShelf, mockStatsFeed } from "./ui-fixtures"

// Store screenshots with captions, for the App Store (iPhone 6.3" slot, 1206x2622) and Google Play
// (1080x1920): the default product page and the
// custom product pages in docs/marketing/custom-product-pages.md. Run on demand, with the scoresheets
// seeded (backend: python -m scripts.seed_scoresheets):
//   APP_STORE_SHOTS=1 npx playwright test e2e/app-store-screenshots.spec.ts --project="iPhone 15"
// Browser captures of the web build with mocked data. They are NOT Simulator or device captures.
//   Default: invented games (no third-party artwork; box art in docs/marketing/covers), written to *-next.
//   STORE_COVERS=real: nine real games with their BoardGameGeek-hosted covers, written to *-covers
//   (git-ignored; publisher box art is third-party content). Needs e2e/.store-games.json from
//   e2e/store_games.py, run from backend/.
const REAL = process.env.STORE_COVERS === "real"
const SUFFIX = REAL ? "covers" : "next"
const OUT = process.env.APP_STORE_SHOTS_DIR ?? `../docs/screenshots/app-store-${SUFFIX}`
const PLAY_OUT = process.env.PLAY_SHOTS_DIR ?? `../docs/screenshots/play-store-${SUFFIX}`
const catalog: typeof GAMES = REAL ? JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), ".store-games.json"), "utf8")) : GAMES
const PRO = "local-pro@shelfpick.app"
const FREE = "local-free@shelfpick.app"
type Screen = { viewport: { width: number; height: number }; deviceScaleFactor: number }
const screenOf = (width: number, height: number): Screen => ({ viewport: { width, height }, deviceScaleFactor: 3 })
const SCREEN: Screen = { viewport: { width: 402, height: 874 }, deviceScaleFactor: 3 }

// Installed Google Chrome, so no Playwright browser download is needed.
test.use({ ...SCREEN, browserName: "chromium", channel: "chrome" })
test.setTimeout(120_000)

// eslint-disable-next-line no-empty-pattern -- Playwright needs the destructuring form to reach testInfo.
test.beforeEach(({}, testInfo) => {
  test.skip(process.env.APP_STORE_SHOTS !== "1", "On-demand capture: set APP_STORE_SHOTS=1")
  test.skip(testInfo.project.name !== "iPhone 15")
})

test.afterEach(async ({ browser }) => {
  for (const context of browser.contexts()) await context.close()
})

test.beforeAll(() => {
  if (process.env.APP_STORE_SHOTS !== "1") return
  execFileSync(backendPython(), [path.join(BACKEND_DIR, "../frontend/e2e/scoresheet_games.py")], {
    cwd: BACKEND_DIR,
    env: { ...backendEnv(), PYTHONPATH: BACKEND_DIR },
    encoding: "utf8",
  })
})

const matches = [2, 5, 0].map((index, position) => ({
  game: catalog[index], score: 94 - position * 6,
  reasons: ["Best at 3 players", "Fits in 60 minutes", "Not played this month"],
}))

async function signedIn(browser: Browser, email: string, screen = SCREEN) {
  const context = await browser.newContext({ ...screen, storageState: ANALYTICS_ANSWERED, baseURL: WEB_ORIGIN, colorScheme: "light", reducedMotion: "reduce" })
  const page = await context.newPage()
  await logIn(page, email)
  await expect(page).toHaveURL(/\/tonight/)
  await page.route(/\/auth\/me$/, async (route) => {
    const response = await route.fetch()
    return route.fulfill({ response, json: { ...(await response.json()), preferred_player_count: null, avatar_key: "forest", player_name: "Tom Wales" } })
  })
  await page.route(/\/picker\/options/, (route) => route.fulfill({ json: { categories: [], mechanics: [] } }))
  if (REAL) {
    // The shared mocks name fictional games in stats and recap data; show the real titles there too.
    const swaps = Object.fromEntries(NAMES.map((name, index) => [name, catalog[index].name]))
    await page.addInitScript((names) => {
      const original = window.fetch
      window.fetch = async (...args) => {
        const response = await original(...args)
        if (!(response.headers.get("content-type") ?? "").includes("json")) return response
        let text = await response.clone().text()
        for (const [from, to] of Object.entries(names)) text = text.split(from).join(to)
        return new Response(text, { status: response.status, headers: response.headers })
      }
    }, swaps)
  }
  return page
}

async function mocked(browser: Browser, screen = SCREEN, email = PRO, games = catalog) {
  const page = await signedIn(browser, email, screen)
  await mockShelf(page, games)
  await mockDiscover(page, catalog)
  await mockStatsFeed(page, API_ORIGIN)
  return page
}

async function snap(page: Page) {
  await page.waitForLoadState("networkidle")
  await page.waitForFunction(() => !document.querySelector('[aria-busy="true"]'))
  await page.waitForFunction(() => Array.from(document.images).every((image) => image.complete))
  await page.waitForTimeout(500)
  return page.screenshot()
}

// The full width of the page between two elements, for cards that show part of a screen.
async function strip(page: Page, from: Locator, to: Locator, padding = 18) {
  await snap(page)
  const [top, bottom] = [await from.boundingBox(), await to.boundingBox()]
  const y = Math.max(0, top!.y - padding)
  return page.screenshot({ clip: { x: 0, y, width: page.viewportSize()!.width, height: bottom!.y + bottom!.height + padding - y } })
}

// ---- Screens ----

async function pickResult(browser: Browser) {
  const page = await mocked(browser)
  await page.route(/\/picker\?/, (route) => route.fulfill({ json: { matches, guidance: null, session_id: null } }))
  await page.goto("/tonight")
  await page.getByRole("button", { name: "3 players" }).click()
  await page.getByRole("button", { name: "Find a game" }).click()
  await expect(page.getByRole("heading", { name: matches[0].game.name })).toBeVisible()
  return snap(page)
}

async function shortlist(browser: Browser, signedInPage?: Page, found = matches) {
  const page = signedInPage ?? await mocked(browser)
  await page.route(/\/game-night\/recommendations/, (route) => route.fulfill({ json: found }))
  await page.goto("/game-night")
  await page.getByRole("button", { name: /Choose players/ }).click()
  const selection = page.locator(".picker-selection-screen")
  for (const name of ["Ann", "Bob", "Cleo"]) await selection.getByRole("button", { name: new RegExp(name) }).click()
  await selection.getByRole("button", { name: /Back/ }).click()
  await page.getByRole("button", { name: /^Continue with/ }).click()
  await page.getByRole("button", { name: /All night/ }).click()
  await page.getByRole("button", { name: "Find games" }).click()
  await expect(page.getByRole("heading", { name: "Your shortlist" })).toBeVisible()
  return { page, image: await snap(page) }
}

const candidates = matches.map(({ game }) => ({
  bgg_id: game.bgg_id, name: game.name, thumbnail_url: game.thumbnail_url, min_players: game.min_players,
  max_players: game.max_players, min_play_time: game.min_play_time, max_play_time: game.max_play_time, complexity: game.complexity,
}))
const voting = { status: "open", candidates, participant_count: 3, ballots_submitted: 2, results: null }

async function hostQr(browser: Browser) {
  const { page } = await shortlist(browser)
  const host = {
    ...voting, session_id: "store-shot", expires_at: "2026-12-12T02:00:00Z", participant_names: ["Ann", "Bob", "Cleo"],
    join_url: "https://plutonightlabs.com/shelfpick/join/abc123",
  }
  await page.route(/\/game-night\/voting(\/sessions\/[^/]+)?$/, (route) => route.fulfill({ json: host }))
  await page.getByRole("button", { name: "Open phone voting" }).click()
  await expect(page.getByRole("img", { name: /Scan to join/ })).toBeVisible()
  return snap(page)
}

async function guestBallot(browser: Browser) {
  const context = await browser.newContext({ ...SCREEN, storageState: ANALYTICS_ANSWERED, colorScheme: "light", reducedMotion: "reduce" })
  const page = await context.newPage()
  await page.route(`${API_ORIGIN}/game-night/voting/**`, (route) => route.fulfill({
    json: { ...voting, guest: { display_name: "Cleo", current_vote: null, has_submitted: false } },
  }))
  await page.addInitScript(() => sessionStorage.setItem("shelfpick.game-night.guest.store-shot", "store-shot"))
  await page.goto(`${WEB_ORIGIN}/game-night/join/store-shot`)
  await page.getByRole("radio").first().check()
  return snap(page)
}

async function playHistory(browser: Browser) {
  const page = await mocked(browser)
  await page.goto("/plays")
  await expect(page.locator(".plays-card").first()).toBeVisible()
  return snap(page)
}

async function tab(browser: Browser, route: string) {
  const page = await mocked(browser)
  await page.goto(route)
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible()
  return snap(page)
}

async function recapStory(browser: Browser) {
  const page = await mocked(browser)
  await page.goto("/stats")
  await page.locator(".stats-sections").getByText("Recaps", { exact: true }).click()
  await page.getByRole("button", { name: "View my year" }).click()
  const story = page.getByRole("dialog", { name: "2026 Year in Review" })
  const first = await snap(page)
  const next = story.getByRole("button", { name: "Next", exact: true })
  while (!(await page.getByRole("button", { name: "Share my year" }).isVisible())) await next.click()
  await page.getByRole("button", { name: "Share my year" }).click()
  await expect(page.getByRole("dialog", { name: "Share 2026" }).getByRole("img")).toBeVisible()
  return { first, share: await snap(page) }
}

// The scoresheet screens use the seeded sheet, shown under a fictional title and cover.
async function scoreScreens(browser: Browser) {
  const page = await signedIn(browser, FREE)
  // The seeded sheets sit on three local games; show them as catalog games 3 to 5.
  const shown: Record<number, number> = { 266192: 3, 204135: 4, 98778: 5 }
  const disguise = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(disguise)
    if (!value || typeof value !== "object") return value
    const copy = Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, disguise(entry)]))
    const index = shown[copy.bgg_id as number]
    if (index !== undefined && "name" in copy) Object.assign(copy, { name: catalog[index].name, thumbnail_url: catalog[index].thumbnail_url, image_url: catalog[index].image_url })
    return copy
  }
  await page.route(/\/games(\?.*)?$/, async (route) => {
    const response = await route.fetch()
    return route.fulfill({ response, json: disguise(await response.json()) })
  })
  await page.route(/\/players(\?.*)?$/, (route) => route.fulfill({ json: [] }))
  // Earlier plays use the seeded ids on this shelf, so each row shows its disguised title and cover.
  const earlier = [204135, 98778, 266192, 204135].map((bggId, n) => ({
    id: n + 1, bgg_id: bggId, played_at: `2026-12-0${8 - n}T19:00:00Z`, player_count: 3, duration_minutes: 45,
    location: null, source: "app", outcome_type: "competitive", coop_result: null,
    participants: ["Ann", "Bob", "Cleo"].map((name, p) => ({ id: p + 1, name, score: null, is_winner: p === n % 3, outcome: p === n % 3 ? "win" : "loss", team: null, rank: null, role: null })),
  }))
  await page.route(/\/plays(\?.*)?$/, (route) => route.request().method() === "GET" && new URL(route.request().url()).origin === API_ORIGIN
    ? route.fulfill({ json: { total: earlier.length, plays: earlier } })
    : route.fallback())
  await page.route(`${API_ORIGIN}/scoresheets**`, async (route) => {
    const response = await route.fetch()
    return route.fulfill({ response, body: (await response.text()).replaceAll("Wingspan", catalog[3].name) })
  })
  await page.goto("/plays")
  await expect(page.locator(".plays-card").first()).toBeVisible()
  await page.goto("/collection")
  await page.getByText(catalog[3].name, { exact: true }).first().click()
  await page.getByRole("button", { name: "Log a play" }).click()
  const sheet = page.getByRole("dialog")
  for (const name of ["Ann", "Bob", "Cleo"]) {
    await sheet.getByLabel("Add player").fill(name)
    await sheet.getByLabel("Add player").press("Enter")
  }
  await sheet.getByRole("button", { name: "Use scoresheet" }).click()
  const keypad = sheet.locator(".math-keyboard")
  const scores: Array<[string, string[]]> = [["Birds", ["52", "48", "39"]], ["Bonus cards", ["11", "7", "14"]], ["Eggs", ["14", "18", "12"]]]
  for (const [row, values] of scores) {
    for (const [index, player] of ["Ann", "Bob", "Cleo"].entries()) {
      await sheet.getByRole("button", { name: new RegExp(`^${row}, ${player}:`) }).click()
      await keypad.getByRole("button", { name: "Clear", exact: true }).click()
      for (const digit of values[index]) await keypad.getByRole("button", { name: digit, exact: true }).click()
      await keypad.getByRole("button", { name: "Done", exact: true }).click()
    }
  }
  await expect(sheet.getByText("Calculated: Ann wins.")).toBeVisible()
  await sheet.getByText("Calculated: Ann wins.").scrollIntoViewIfNeeded()
  const scored = await snap(page)
  // Covers for the earlier plays are cached before the connection goes, as they would be on a phone.
  await page.evaluate((urls) => Promise.all(urls.map((url) => new Promise((done) => {
    const image = new Image()
    image.onload = image.onerror = done
    image.src = url
  }))), [3, 4, 5].map((index) => catalog[index].thumbnail_url))
  await page.context().setOffline(true)
  await sheet.getByRole("button", { name: "Save play" }).click()
  await expect(sheet.getByText("Saved on this device")).toBeVisible()
  await sheet.getByRole("button", { name: "Done" }).click()
  await page.getByRole("button", { name: "Plays", exact: true }).click()
  await expect(page.getByText("1 play waiting to sync")).toBeVisible()
  await page.waitForTimeout(500)
  return { scored, offline: await page.screenshot() }
}

// ---- Default page screens ----
// One evening told in order: Harbour Council is picked, voted on, scored, won and recapped. These run on the Free
// account, so nothing shown needs Pro. Answers from the API are mocked; every screen is the app's own.

// Harbour Council takes the BGG id of a game with a built-in scoresheet (Buildings, Ships, Cash, Loans), so its sheet
// and totals are the seeded ones, shown under the invented title.
const SHEET_GAME_ID = 35677
const SHEET_GAME_NAME = "Le Havre"
// The default page shows each invented game with its painted box front; the custom pages keep the plain drawn covers.
const COVER_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "../../docs/marketing/covers")
const coverFile = (name: string) => readFileSync(path.join(COVER_DIR, `${name.toLowerCase().replaceAll(" ", "-")}.jpg`))
const storeGames: typeof GAMES = REAL ? catalog : GAMES.slice(0, 8).map((game) => {
  const art = `data:image/jpeg;base64,${coverFile(game.name).toString("base64")}`
  return { ...game, thumbnail_url: art, image_url: art }
})
const harbour = { ...storeGames[2], bgg_id: SHEET_GAME_ID, max_play_time: 60 }
const GROUP = ["Ann", "Bob", "Cleo"]

// A fuller shelf than the layout fixtures, without their overlong test title. The extra games sort after the ones in view.
const EXTRA_NAMES = [
  "Rookery Row", "Signal Hill Nine", "Tidewater Ledger", "Toadstool Court", "Umber and Oak", "Velvet Turnip", "Wandering Kiln",
  "Whistledown Yard", "Windmill Pact", "Winterfen Post", "Woolgather", "Yarrow Lane", "Yonder Quay", "Zephyr Works", "Zinc and Thistle", "Zither Hall",
]
const storeShelf: typeof GAMES = [
  storeGames[0], storeGames[1], harbour, ...storeGames.slice(3, 8),
  ...(REAL ? [] : EXTRA_NAMES.map((name, n) => ({ ...storeGames[n % 8], id: 100 + n, bgg_id: 2000 + n, name }))),
]

// Scores, order and wording as PickerService returns them for these games with 3 players and 60 minutes.
const storeMatches = [
  { game: harbour, score: 86, reasons: ["Supports 3 players", "Best at 3 players (68% of voters)", "Fits within 60 minutes", "Due another play"] },
  { game: { ...storeGames[5], max_play_time: 60 }, score: 81, reasons: ["Supports 3 players", "Recommended at 3 players (87.2% positive)", "Fits within 60 minutes", "Due another play"] },
  { game: storeGames[0], score: 76, reasons: ["Supports 3 players", "Recommended at 3 players (85.1% positive)", "Fits within 60 minutes", "Due another play"] },
]

const storePage = (browser: Browser, screen: Screen) => mocked(browser, screen, FREE, storeShelf)

async function storePick(browser: Browser, screen: Screen) {
  const page = await storePage(browser, screen)
  await page.route(/\/picker\?/, (route) => route.fulfill({ json: { matches: storeMatches, guidance: null, session_id: null } }))
  await page.goto("/tonight")
  await page.getByRole("button", { name: "3 players" }).click()
  await page.getByRole("group", { name: "Maximum playing time in minutes" }).getByText(/60$/).click()
  await page.getByRole("button", { name: "Find a game" }).click()
  await expect(page.getByRole("heading", { name: harbour.name })).toBeVisible()
  // The full list of reasons, where the screen is tall enough to keep the game above it.
  if (screen.viewport.height > 700) await page.getByText("More reasons", { exact: true }).click()
  await page.getByText("Tonight's pick", { exact: true }).evaluate((element) => { element.style.scrollMarginTop = "24px"; element.scrollIntoView({ block: "start" }) })
  return snap(page)
}

const storeVote = {
  status: "open", participant_count: 3, ballots_submitted: 2, results: null,
  candidates: storeMatches.map(({ game }) => ({
    bgg_id: game.bgg_id, name: game.name, thumbnail_url: game.thumbnail_url, min_players: game.min_players,
    max_players: game.max_players, min_play_time: game.min_play_time, max_play_time: game.max_play_time, complexity: game.complexity,
  })),
}

// The join link uses a reserved domain, so the code on the image can never open a page.
async function storeInvite(browser: Browser, screen: Screen) {
  const { page } = await shortlist(browser, await storePage(browser, screen), storeMatches)
  await page.route(/\/game-night\/voting(\/sessions\/[^/]+)?$/, (route) => route.fulfill({ json: {
    ...storeVote, session_id: "store-shot", expires_at: "2030-01-01T02:00:00Z", participant_names: GROUP, join_url: "https://shelfpick.example/join/sample",
  } }))
  await page.getByRole("button", { name: "Open phone voting" }).click()
  await expect(page.getByRole("img", { name: /Scan to join/ })).toBeVisible()
  return strip(page, page.getByText("Phone voting", { exact: true }), page.getByText("Join link"), 14)
}

async function storeBallot(browser: Browser, screen: Screen) {
  const context = await browser.newContext({ ...screen, storageState: ANALYTICS_ANSWERED, colorScheme: "light", reducedMotion: "reduce" })
  const page = await context.newPage()
  await page.route(`${API_ORIGIN}/game-night/voting/**`, (route) => route.fulfill({
    json: { ...storeVote, guest: { display_name: "Cleo", current_vote: null, has_submitted: false } },
  }))
  await page.addInitScript(() => sessionStorage.setItem("shelfpick.game-night.guest.store-shot", "store-shot"))
  await page.goto(`${WEB_ORIGIN}/game-night/join/store-shot`)
  await page.getByRole("radio").first().check()
  return strip(page, page.getByText("ShelfPick Game Night", { exact: true }), page.getByRole("button", { name: "Submit vote" }), 14)
}

// The confirmation after a BoardGameGeek import, and the shelf it fills.
async function storeImport(browser: Browser, screen: Screen) {
  const page = await storePage(browser, screen)
  await page.route(/\/collection\/sync/, (route) => route.fulfill({ json: { username: "sample", games_synced: storeShelf.length } }))
  await page.goto("/settings/collection-data")
  await page.getByLabel("BGG username").fill("sample")
  await page.getByRole("button", { name: "Sync collection" }).click()
  await expect(page.getByText("Collection synced")).toBeVisible()
  await snap(page)
  const imported = await page.locator(".setup-success").screenshot()
  // Play counts that agree with the monthly recap; the other games are unplayed.
  const counts = new Map([[storeGames[0], 14], [storeGames[1], 6], [harbour, 9], [storeGames[3], 1], [storeGames[5], 5]])
  await page.route("**/collection/stats**", (route) => route.fulfill({
    json: storeShelf.map((game) => ({ bgg_id: game.bgg_id, play_count: counts.get(game) ?? 0, last_played_at: counts.has(game) ? "2026-11-21T19:00:00Z" : null })),
  }))
  await page.goto("/shelf")
  await page.getByRole("button", { name: "Show as grid" }).click()
  await expect(page.getByRole("button", { name: "Show as list" })).toBeVisible()
  return { imported, shelf: await snap(page) }
}

// Fills in the built-in scoresheet, then saves the play and shows its result.
async function storeScoring(browser: Browser, screen: Screen, sheetHeight: number) {
  const page = await storePage(browser, screen)
  const play = (id: number, day: string, scores: number[]) => ({
    id, bgg_id: SHEET_GAME_ID, played_at: `${day}T19:00:00Z`, player_count: 3, duration_minutes: 55, location: null, source: "app",
    outcome_type: "competitive", coop_result: null,
    participants: GROUP.map((name, n) => {
      const won = scores[n] === Math.max(...scores)
      return { id: id * 10 + n, name, score: scores[n], is_winner: won, outcome: won ? "win" : "loss", team: null, rank: 1 + scores.filter((score) => score > scores[n]).length, role: null }
    }),
  })
  const earlier = [play(804, "2026-10-24", [103, 119, 97]), play(803, "2026-09-12", [111, 98, 104]), play(802, "2026-08-15", [92, 107, 88]), play(801, "2026-07-04", [84, 90, 101])]
  const latest = play(805, "2026-11-28", [126, 125, 100])
  // The colours the app gives these names when it saves them as players.
  await page.route(/\/players(\?.*)?$/, (route) => route.fulfill({ json: [["Ann", "dice"], ["Bob", "clay"], ["Cleo", "meeple"]].map(([name, avatar_key], n) => ({ id: n + 1, name, avatar_key })) }))
  let saved = false
  await page.route(/\/games\/35677\/plays/, (route) => {
    const plays = saved ? [latest, ...earlier] : earlier
    return route.fulfill({ json: { bgg_id: SHEET_GAME_ID, play_count: plays.length, last_played_at: plays[0].played_at, average_players: 3, average_duration_minutes: 55, recent_plays: plays } })
  })
  await page.route(/\/plays$/, (route) => {
    if (route.request().method() !== "POST" || new URL(route.request().url()).origin !== API_ORIGIN) return route.fallback()
    // The app worked these totals out from the sheet; the mocked answer must agree with them.
    expect(route.request().postDataJSON().scoresheet_id).toBeGreaterThan(0)
    saved = true
    return route.fulfill({ status: 201, json: latest })
  })
  await page.route(`${API_ORIGIN}/scoresheets**`, async (route) => {
    const response = await route.fetch()
    return route.fulfill({ response, body: (await response.text()).replaceAll(SHEET_GAME_NAME, harbour.name) })
  })
  await page.goto("/collection")
  await page.getByText(harbour.name, { exact: true }).first().click()
  await page.getByRole("button", { name: "Log a play" }).click()
  const sheet = page.getByRole("dialog")
  for (const name of GROUP) {
    await sheet.getByLabel("Add player").fill(name)
    await sheet.getByLabel("Add player").press("Enter")
  }
  await sheet.getByRole("button", { name: "Use scoresheet" }).click()
  const keypad = sheet.locator(".math-keyboard")
  const entries: Array<[string, string[]]> = [["Buildings", ["74", "62", "58"]], ["Ships", ["38", "46", "30"]], ["Cash", ["21", "17", "26"]], ["Loans", ["1", "0", "2"]]]
  for (const [row, values] of entries) {
    for (const [index, player] of GROUP.entries()) {
      await sheet.getByRole("button", { name: new RegExp(`^${row}, ${player}:`) }).click()
      await keypad.getByRole("button", { name: "Clear", exact: true }).click()
      for (const digit of values[index]) await keypad.getByRole("button", { name: digit, exact: true }).click()
      await keypad.getByRole("button", { name: "Done", exact: true }).click()
    }
  }
  await expect(sheet.getByText("Calculated: Ann wins.")).toBeVisible()
  await page.setViewportSize({ width: screen.viewport.width, height: sheetHeight })
  const outcome = sheet.getByText("Calculated: Ann wins.")
  let scoresheet!: Buffer
  // The sheet can still move after it scrolls, so take the picture again until the last line sits where it should.
  await expect(async () => {
    await outcome.evaluate((element) => { element.style.scrollMarginBottom = "16px"; element.scrollIntoView({ block: "end" }) })
    scoresheet = await strip(page, page.locator("body"), outcome, 14)
    const { y, height } = (await outcome.boundingBox())!
    expect(Math.abs(sheetHeight - 16 - y - height)).toBeLessThan(2)
  }).toPass({ timeout: 20_000 })
  await page.setViewportSize(screen.viewport)
  await sheet.getByRole("button", { name: "Save play" }).click()
  await expect(sheet.locator(".play-result-headline")).toHaveText("Ann won")
  await expect(sheet.getByRole("heading", { name: "This group" })).toBeVisible()
  await expect(sheet.locator(".play-result-score")).toHaveText(["Score 126", "Score 125", "Score 100"])
  return { scoresheet, result: await strip(page, page.locator("body"), sheet.locator(".play-result-group"), 6) }
}

async function storeMonth(browser: Browser, screen: Screen) {
  const page = await storePage(browser, screen)
  const played = [harbour, storeGames[0], storeGames[1], storeGames[5]].map((game, n) => ({ bgg_id: game.bgg_id, name: game.name, play_count: [5, 3, 2, 2][n], image_url: REAL ? game.image_url : `https://covers.example/${game.bgg_id}` }))
  await page.route("**/insights/monthly-recap**", (route) => route.fulfill({ json: {
    month: "2026-11", month_label: "November 2026", total_plays: 18, unique_games: 9, total_duration_minutes: 1125, duration_plays: 18,
    most_played: played[0], collage_games: played,
  } }))
  // Real covers come through the backend; the painted ones are answered here.
  if (!REAL) await page.route(/\/export-cover\?/, (route) => {
    const id = Number(new URL(route.request().url()).searchParams.get("url")!.split("/").pop())
    return route.fulfill({ contentType: "image/jpeg", body: coverFile(storeShelf.find((game) => game.bgg_id === id)!.name) })
  })
  await page.goto("/stats")
  await page.locator(".stats-sections").getByText("Recaps", { exact: true }).click()
  const panel = page.locator(".recap-preview", { hasText: "Share this month" })
  await expect(panel.locator("img")).toBeVisible()
  await snap(page)
  const summary = await panel.screenshot()
  await page.getByRole("button", { name: "Share this month" }).click()
  const preview = page.getByRole("dialog", { name: "Share November 2026" }).getByRole("img")
  await expect(preview).toBeVisible()
  // The shared image itself, as the app draws it, at its own resolution.
  const bytes = await preview.evaluate(async (image: HTMLImageElement) => Array.from(new Uint8Array(await (await fetch(image.src)).arrayBuffer())))
  return { summary, recap: Buffer.from(bytes) }
}

// ---- Captions ----

const dataUrl = (image: Buffer) => `data:image/png;base64,${image.toString("base64")}`

// Each caption is rendered for both stores. Google Play wants 9:16; screens are placed whole, never cropped.
const STORES = [
  {
    dir: OUT, width: 402, height: 874, headlineTop: 38, size: 38,
    single: "left:32px;top:138px;width:338px",
    pair: ["left:6px;top:148px;width:252px;transform:rotate(-3deg)", "right:6px;top:392px;width:244px;transform:rotate(2deg)"],
    screen: screenOf(366, 728), sheetHeight: 725, card: "left:22px;top:140px;width:358px",
    invite: "left:22px;top:140px;width:262px", ballot: "left:22px;bottom:22px;width:358px", note: "left:298px;top:210px;width:90px;font-size:21px",
    imported: "left:22px;top:140px;width:358px;border-radius:13px", shelf: "left:22px;top:232px;width:358px",
    recap: "left:32px;top:140px;width:338px", summary: "left:22px;bottom:22px;width:358px",
  },
  {
    dir: PLAY_OUT, width: 360, height: 640, headlineTop: 24, size: 32,
    single: "left:58px;top:106px;width:244px",
    pair: ["left:6px;top:104px;width:222px;transform:rotate(-3deg)", "right:6px;top:330px;width:214px;transform:rotate(2deg)"],
    screen: screenOf(366, 594), sheetHeight: 516, card: "left:20px;top:104px;width:320px",
    invite: "left:20px;top:104px;width:210px", ballot: "left:20px;bottom:16px;width:320px", note: "left:244px;top:130px;width:96px;font-size:19px",
    imported: "left:20px;top:104px;width:320px;border-radius:12px", shelf: "left:20px;top:184px;width:320px",
    recap: "left:58px;top:104px;width:244px", summary: "left:20px;bottom:16px;width:320px",
  },
]

// One Gemini-generated background per page, in docs/marketing/backgrounds (prompts in docs/marketing/custom-product-pages.md).
const BACKGROUND_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "../../docs/marketing/backgrounds")

const phone = (image: Buffer, style: string) => `<img src="${dataUrl(image)}" style="position:absolute;border:4px solid #14201A;border-radius:34px;box-shadow:0 20px 44px rgba(0,0,0,.4);${style}">`

// One headline of up to two lines over the body, on the background that matches the file's page.
async function render(browser: Browser, store: (typeof STORES)[number], file: string, headline: string, body: string) {
  const { width, height, size } = store
  const background = `data:image/png;base64,${readFileSync(path.join(BACKGROUND_DIR, `${file.split("/")[0]}.png`)).toString("base64")}`
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 3 })
  const page = await context.newPage()
  await page.setContent(`<meta name="viewport" content="width=device-width,initial-scale=1"><link href="https://fonts.googleapis.com/css2?family=Lora:wght@700&display=block" rel="stylesheet">
    <body style="margin:0;width:${width}px;height:${height}px;overflow:hidden;background:linear-gradient(rgba(0,0,0,.34),rgba(0,0,0,.08) 38%,transparent 60%),url(${background}) center/cover;position:relative">
    <h1 style="position:absolute;top:${store.headlineTop}px;left:20px;width:${width - 40}px;margin:0;text-align:center;text-wrap:balance;color:#fff;font:700 ${size}px/1.1 Lora,serif;text-shadow:0 2px 12px rgba(0,0,0,.25)">${headline}</h1>
    ${body}</body>`)
  await page.evaluate(async (fontSize) => {
    await document.fonts.load("700 38px Lora")
    if (!document.fonts.check("700 38px Lora")) throw new Error("Caption font did not load")
    const heading = document.querySelector("h1")!
    if (heading.getBoundingClientRect().height > fontSize * 1.1 * 2 + 2) throw new Error(`Caption runs to more than two lines: ${heading.textContent}`)
  }, size)
  await page.waitForLoadState("networkidle")
  await page.screenshot({ path: `${store.dir}/${file}.png` })
  await context.close()
}

// Custom pages. Two screens show the host's phone with a friend's phone in front.
async function caption(browser: Browser, file: string, headline: string, screens: Buffer[]) {
  const [first, second] = screens
  for (const store of STORES) {
    await render(browser, store, file, headline, second ? phone(first, store.pair[0]) + phone(second, store.pair[1]) : phone(first, store.single))
  }
}

// Default page. Each screen is laid out by the app at the size it is shown, so its text stays close to full size in the
// store. It sits on a plain card: Google asks for no device imagery.
const card = (image: Buffer, style: string) => `<img src="${dataUrl(image)}" style="position:absolute;border-radius:22px;box-shadow:0 16px 40px rgba(0,0,0,.42);${style}">`
const note = (text: string, style: string) => `<p style="position:absolute;margin:0;color:#fff;font-family:Lora,serif;font-weight:700;line-height:1.2;text-shadow:0 2px 12px rgba(0,0,0,.3);${style}">${text}</p>`

// ---- Page sets ----

test("default product page", async ({ browser }) => {
  test.setTimeout(300_000)
  for (const store of STORES) {
    const { screen } = store
    const page = (file: string, headline: string, ...body: string[]) => render(browser, store, `default/${file}`, headline, body.join(""))
    const tall = screenOf(screen.viewport.width, 900)
    await page("01-pick", "3 players. 1 hour.<br>What fits?", card(await storePick(browser, screen), store.card))
    await page("02-group-vote", "Friends vote without the app",
      card(await storeInvite(browser, tall), store.invite), note("You share a code", store.note), card(await storeBallot(browser, tall), store.ballot))
    const { scoresheet, result } = await storeScoring(browser, screen, store.sheetHeight)
    await page("03-result", "See who won, and by how much", card(result, store.card))
    const { imported, shelf } = await storeImport(browser, screen)
    await page("04-shelf", "Bring your collection over", card(imported, store.imported), card(shelf, store.shelf))
    await page("05-scoresheet", "Keep score as you play", card(scoresheet, store.card))
    const { recap, summary } = await storeMonth(browser, screen)
    await page("06-month", "18 plays in one month", card(recap, store.recap), card(summary, store.summary))
  }
})

test("group vote page", async ({ browser }) => {
  await caption(browser, "group-vote/01-shortlist", "Can’t decide? Let the group vote", [(await shortlist(browser)).image])
  await caption(browser, "group-vote/02-friends-vote", "Friends vote with no app needed", [await hostQr(browser), await guestBallot(browser)])
  await caption(browser, "group-vote/03-your-games", "Picks only from games you own", [await pickResult(browser)])
})

test("year in review page", async ({ browser }) => {
  const recap = await recapStory(browser)
  await caption(browser, "year-in-review/01-recap", "Your 2026 board game recap", [recap.first])
  await caption(browser, "year-in-review/02-stats", "Streaks, trends and H-index", [await tab(browser, "/stats")])
  await caption(browser, "year-in-review/03-share", "Share your recap card", [recap.share])
})

test("score tracker page", async ({ browser }) => {
  const { scored, offline } = await scoreScreens(browser)
  await caption(browser, "score-tracker/01-log", "Log every board game play", [await playHistory(browser)])
  await caption(browser, "score-tracker/02-scores", "Scores tallied, winner worked out", [scored])
  await caption(browser, "score-tracker/03-offline", "Log plays offline, sync later", [offline])
})
