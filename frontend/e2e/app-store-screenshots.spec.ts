import { execFileSync } from "node:child_process"
import path from "node:path"

import { expect, test, type Browser, type Page } from "@playwright/test"

import { ANALYTICS_ANSWERED, API_ORIGIN, BACKEND_DIR, WEB_ORIGIN, backendEnv, backendPython, logIn } from "./support"
import { GAMES, cover, mockDiscover, mockShelf, mockStatsFeed } from "./ui-fixtures"

// Store screenshots with captions, for the App Store (iPhone 6.3" slot, 1206x2622) and Google Play
// (1080x1920): the default product page and the
// custom product pages in docs/marketing/custom-product-pages.md. Run on demand, with the scoresheets
// seeded (backend: python -m scripts.seed_scoresheets):
//   APP_STORE_SHOTS=1 npx playwright test e2e/app-store-screenshots.spec.ts --project="iPhone 15"
// Browser captures of the web build with mocked synthetic data (illustrated SVG covers, fictional games;
// no BoardGameGeek artwork). They are NOT Simulator or device captures.
const OUT = process.env.APP_STORE_SHOTS_DIR ?? "../docs/screenshots/app-store-next"
const PLAY_OUT = process.env.PLAY_SHOTS_DIR ?? "../docs/screenshots/play-store-next"
const PRO = "local-pro@shelfpick.app"
const FREE = "local-free@shelfpick.app"
const SCREEN = { viewport: { width: 402, height: 874 }, deviceScaleFactor: 3 }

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
  game: GAMES[index], score: 94 - position * 6,
  reasons: ["Best at 3 players", "Fits in 60 minutes", "Not played this month"],
}))

async function signedIn(browser: Browser, email: string) {
  const context = await browser.newContext({ ...SCREEN, storageState: ANALYTICS_ANSWERED, baseURL: WEB_ORIGIN, colorScheme: "light", reducedMotion: "reduce" })
  const page = await context.newPage()
  await logIn(page, email)
  await expect(page).toHaveURL(/\/tonight/)
  await page.route(/\/auth\/me$/, async (route) => {
    const response = await route.fetch()
    return route.fulfill({ response, json: { ...(await response.json()), preferred_player_count: null, avatar_key: "forest", player_name: "Tom Wales" } })
  })
  await page.route(/\/picker\/options/, (route) => route.fulfill({ json: { categories: [], mechanics: [] } }))
  return page
}

async function mocked(browser: Browser) {
  const page = await signedIn(browser, PRO)
  await mockShelf(page)
  await mockDiscover(page)
  await mockStatsFeed(page, API_ORIGIN)
  return page
}

async function snap(page: Page) {
  await page.waitForLoadState("networkidle")
  await page.waitForFunction(() => !document.querySelector('[aria-busy="true"]'))
  await page.waitForTimeout(500)
  return page.screenshot()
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

async function shortlist(browser: Browser) {
  const page = await mocked(browser)
  await page.route(/\/game-night\/recommendations/, (route) => route.fulfill({ json: matches }))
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
  const fiction: Record<number, number> = { 266192: 3, 204135: 4, 98778: 5 }
  const disguise = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(disguise)
    if (!value || typeof value !== "object") return value
    const copy = Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, disguise(entry)]))
    const index = fiction[copy.bgg_id as number]
    if (index !== undefined && "name" in copy) Object.assign(copy, { name: GAMES[index].name, thumbnail_url: cover(index), image_url: cover(index) })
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
    return route.fulfill({ response, body: (await response.text()).replaceAll("Wingspan", GAMES[3].name) })
  })
  await page.goto("/plays")
  await expect(page.locator(".plays-card").first()).toBeVisible()
  await page.goto("/collection")
  await page.getByText(GAMES[3].name, { exact: true }).first().click()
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
  await page.context().setOffline(true)
  await sheet.getByRole("button", { name: "Save play" }).click()
  await expect(sheet.getByText("Saved on this device")).toBeVisible()
  await sheet.getByRole("button", { name: "Done" }).click()
  await page.getByRole("button", { name: "Plays", exact: true }).click()
  await expect(page.getByText("1 play waiting to sync")).toBeVisible()
  await page.waitForTimeout(500)
  return { scored, offline: await page.screenshot() }
}

// ---- Captions ----

const dataUrl = (image: Buffer) => `data:image/png;base64,${image.toString("base64")}`

// Each caption is rendered for both stores. Google Play wants 9:16; screens are placed whole, never cropped.
const STORES = [
  {
    dir: OUT, width: 402, height: 874, headlineTop: 56, size: 34,
    single: "left:36px;top:140px;width:322px",
    pair: ["left:14px;top:150px;width:268px", "right:14px;top:272px;width:252px"],
  },
  {
    dir: PLAY_OUT, width: 360, height: 640, headlineTop: 34, size: 30,
    single: "left:58px;top:92px;width:236px",
    pair: ["left:20px;top:96px;width:200px", "right:20px;top:192px;width:192px"],
  },
]

// One headline over the screen. Two screens show the host's phone with a friend's phone in front.
async function caption(browser: Browser, file: string, headline: string, screens: Buffer[]) {
  const [first, second] = screens
  const phone = (image: Buffer, style: string) => `<img src="${dataUrl(image)}" style="position:absolute;border:4px solid #1D2A24;border-radius:34px;box-shadow:0 18px 40px rgba(0,0,0,.35);${style}">`
  for (const store of STORES) {
    const { width, height, size } = store
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 3 })
    const page = await context.newPage()
    const phones = second ? phone(first, store.pair[0]) + phone(second, store.pair[1]) : phone(first, store.single)
    await page.setContent(`<meta name="viewport" content="width=device-width,initial-scale=1"><link href="https://fonts.googleapis.com/css2?family=Lora:wght@700&display=block" rel="stylesheet">
      <body style="margin:0;width:${width}px;height:${height}px;overflow:hidden;background:#315C48;position:relative">
      <h1 style="position:absolute;top:${store.headlineTop}px;left:0;width:${width}px;margin:0;text-align:center;white-space:nowrap;color:#fff;font:700 ${size}px Lora,serif"><span>${headline}</span></h1>
      ${phones}</body>`)
    await page.evaluate(async ([start, room]) => {
      await document.fonts.load("700 34px Lora")
      if (!document.fonts.check("700 34px Lora")) throw new Error("Caption font did not load")
      const heading = document.querySelector("h1")!
      const text = heading.firstElementChild as HTMLElement
      let current = start
      while (text.offsetWidth > room && current > 16) heading.style.fontSize = `${--current}px`
    }, [size, width - 28])
    await page.waitForLoadState("networkidle")
    await page.screenshot({ path: `${store.dir}/${file}.png` })
    await context.close()
  }
}

// ---- Page sets ----

test("default product page and group vote page", async ({ browser }) => {
  const pick = await pickResult(browser)
  const qr = await hostQr(browser)
  const ballot = await guestBallot(browser)
  await caption(browser, "default/01-pick", "Pick tonight’s board game in seconds", [pick])
  await caption(browser, "default/02-group-vote", "Group vote, no app needed", [qr, ballot])
  await caption(browser, "default/03-plays", "Log plays, scores and winners", [await playHistory(browser)])
  await caption(browser, "default/04-shelf", "Your board game collection, organised", [await tab(browser, "/shelf")])
  await caption(browser, "default/05-stats", "Your stats, streaks and H-index", [await tab(browser, "/stats")])
  await caption(browser, "default/06-discover", "Find your next board game", [await tab(browser, "/discover")])

  await caption(browser, "group-vote/01-shortlist", "Can’t decide? Let the group vote", [(await shortlist(browser)).image])
  await caption(browser, "group-vote/02-friends-vote", "Friends vote with no app needed", [qr, ballot])
  await caption(browser, "group-vote/03-your-games", "Picks only from games you own", [pick])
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
