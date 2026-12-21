import { execFileSync } from "node:child_process"
import path from "node:path"

import { expect, test, type Page } from "@playwright/test"

import { API_ORIGIN, BACKEND_DIR, LOCAL_PASSWORD, backendEnv, backendPython, logIn } from "./support"

// SP-PLAYERS-PLACES-01: a player's stats page (from the Plays feed, play results and All players, with a row
// per game), and saved places (the Location picker in Log play, and Settings → Places).
// Real local backend. Only BoardGameGeek title search is stubbed (a catalogue fixture), so opening the game
// makes no outside call. Captures go to docs/screenshots/sp-players-places-01 and nowhere else.
const EMAIL = "local-free@shelfpick.app"
const NAME = "[Local Dev] Borrowed Seven"
const SHOTS = "../docs/screenshots/sp-players-places-01"

// Let entrance animations finish so captures are not taken mid-fade.
async function settled(page: Page): Promise<void> {
  await page.evaluate(() => Promise.all(document.getAnimations().map((animation) => animation.finished)))
}

test.use({ viewport: { width: 390, height: 844 } })

// eslint-disable-next-line no-empty-pattern
test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "iPhone 15", "one phone-size project is enough")
})

function resetFixture(): number {
  const output = execFileSync(backendPython(), [path.join(BACKEND_DIR, "../frontend/e2e/ownership_games.py")], {
    cwd: BACKEND_DIR,
    env: { ...backendEnv(), PYTHONPATH: BACKEND_DIR },
    encoding: "utf8",
  })
  return Number(output.trim().split("\n").pop())
}

async function stubSearch(page: Page, bggId: number) {
  await page.route(/\/collection\/search\?/, async (route) => {
    await route.fulfill({ json: [{ bgg_id: bggId, name: NAME, year_published: 2024, owned: false, wishlisted: false }] })
  })
}

async function signIn(page: Page) {
  await logIn(page, EMAIL, LOCAL_PASSWORD)
  await expect(page).not.toHaveURL(/\/login/)
}

type Place = { id: number; name: string; is_home: boolean; play_count: number }

// Direct API calls, signed in as the page is, to set up and clean up places.
async function api<T>(page: Page, method: "GET" | "POST" | "DELETE", route: string, data?: unknown): Promise<T> {
  const token = await page.evaluate(() => localStorage.getItem("boardgamepicker_access_token"))
  const response = await page.request.fetch(`${API_ORIGIN}${route}`, {
    method,
    headers: { Authorization: `Bearer ${token}` },
    data,
  })
  expect(response.ok(), `${method} ${route} → ${response.status()}`).toBe(true)
  return (response.status() === 204 ? undefined : await response.json()) as T
}

async function removePlacesNamed(page: Page, names: string[]) {
  const places = await api<Place[]>(page, "GET", "/places")
  for (const place of places.filter((item) => names.includes(item.name))) {
    await api(page, "DELETE", `/places/${place.id}`)
  }
}

const sheet = (page: Page) => page.getByRole("dialog")

async function openFixtureSheet(page: Page) {
  await page.goto("/plays")
  await page.getByRole("button", { name: "Log play" }).click()
  await expect(page.getByRole("heading", { name: "Log a play" })).toBeVisible()
  await page.getByLabel("Game title").fill("Borrowed")
  await page.getByRole("button", { name: /Search BoardGameGeek for/ }).click()
  await expect(page.getByRole("status").filter({ hasText: "1 result" })).toBeVisible()
  await page.getByRole("button", { name: `Log a play: ${NAME}, 2024` }).click()
  await expect(sheet(page).getByLabel("Add player")).toBeVisible()
}

async function addPlayers(page: Page, names: string[]) {
  for (const name of names) {
    await sheet(page).getByLabel("Add player").fill(name)
    await sheet(page).getByLabel("Add player").press("Enter")
  }
}

async function logPlay(page: Page, scores: Array<[string, number]>) {
  await openFixtureSheet(page)
  await addPlayers(page, scores.map(([name]) => name))
  for (const [name, score] of scores) await sheet(page).getByLabel(`Score for ${name}`).fill(String(score))
  await sheet(page).getByRole("button", { name: "Save play" }).click()
  await expect(sheet(page).getByText("Play saved")).toBeVisible()
}

test.describe("Player stats", () => {
  for (const scheme of ["light", "dark"] as const) {
    test(`open a player from results, the Plays feed and All players; every game has its own row (${scheme})`, async ({ page }) => {
      test.setTimeout(90_000)
      await page.emulateMedia({ colorScheme: scheme })
      const bggId = resetFixture()
      await stubSearch(page, bggId)
      await signIn(page)
      const stamp = Date.now().toString(36)
      const [ana, bo] = [`Ana ${stamp}`, `Bo ${stamp}`]

      // Two plays: Ana wins one, Bo wins the other.
      await logPlay(page, [[ana, 30], [bo, 20]])
      await sheet(page).getByRole("button", { name: "Done" }).click()
      await logPlay(page, [[ana, 10], [bo, 40]])

      // Results: once the play is matched to saved players, each name opens their stats.
      const anaLink = sheet(page).getByRole("region", { name: "Result" }).getByRole("link", { name: `See ${ana}'s stats` })
      await expect(anaLink).toBeVisible()
      await anaLink.click()
      await expect(page).toHaveURL(/\/stats\/players\/\d+$/)
      await expect(page.getByRole("heading", { level: 1, name: ana })).toBeVisible()
      const games = page.getByRole("article", { name: "Games played" })
      const row = games.getByRole("button", { name: new RegExp(NAME.replace(/[[\]]/g, "\\$&")) })
      await expect(row).toContainText("2 plays · 1 win")
      await expect(row).toContainText("50% of 2 decided")
      await expect(page.getByText("Most played together")).toHaveCount(0)
      await settled(page)
      await page.screenshot({ path: `${SHOTS}/player-profile-${scheme}.png`, fullPage: true })

      // Back steps back to where it was opened.
      await page.getByRole("button", { name: "← Back" }).click()
      await expect(page).toHaveURL(/\/plays$/)

      // Plays feed: player names are their own links, apart from the edit button.
      const card = page.locator(".plays-card", { hasText: NAME }).first()
      await expect(card.getByRole("button", { name: /Edit play$/ })).toBeVisible()
      await expect(card.getByRole("button", { name: /Edit play$/ }).getByRole("link")).toHaveCount(0)
      const boLink = card.getByRole("link", { name: `See ${bo}'s stats` })
      const box = await boLink.boundingBox()
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44)
      await settled(page)
      await page.screenshot({ path: `${SHOTS}/plays-feed-players-${scheme}.png` })
      await boLink.click()
      await expect(page.getByRole("heading", { level: 1, name: bo })).toBeVisible()

      // "Plays with" opens the other player; a game row opens the game.
      await page.getByRole("article", { name: "Plays with" }).getByRole("link", { name: new RegExp(ana) }).click()
      await expect(page.getByRole("heading", { level: 1, name: ana })).toBeVisible()
      await page.getByRole("article", { name: "Games played" }).getByRole("button", { name: new RegExp(NAME.replace(/[[\]]/g, "\\$&")) }).click()
      await expect(page).toHaveURL(new RegExp(`/shelf/owned/${bggId}$`))

      // All players, from the Stats tab's Players section.
      await page.goto("/stats")
      await page.getByRole("group", { name: "Stats sections" }).getByRole("button", { name: "Players", exact: true }).click()
      await page.getByRole("link", { name: "See all players" }).click()
      await expect(page).toHaveURL(/\/stats\/players$/)
      await expect(page.getByRole("heading", { level: 1, name: "All players" })).toBeVisible()
      await expect(page.getByRole("link", { name: /, you\. See stats$/ })).toHaveCount(1)
      await settled(page)
      await page.screenshot({ path: `${SHOTS}/all-players-${scheme}.png` })
      await page.getByRole("link", { name: `${bo}. See stats` }).click()
      await expect(page.getByRole("heading", { level: 1, name: bo })).toBeVisible()

      // A deep link has nowhere to step back to, so Back goes to Stats.
      // A fresh tab: reloading the same URL in this tab keeps its history state.
      const deep = await page.context().newPage()
      await deep.goto(page.url())
      await deep.getByRole("button", { name: "← Back" }).click()
      await expect(deep).toHaveURL(/\/stats$/)
      await deep.close()
    })
  }
})

test.describe("Places in Log play", () => {
  test("choose a saved place, add a new one, and type one offline", async ({ page, context }) => {
    test.setTimeout(90_000)
    const bggId = resetFixture()
    await stubSearch(page, bggId)
    await signIn(page)
    const stamp = Date.now().toString(36)
    const pub = `Pub ${stamp}`
    const attic = `Attic ${stamp}`
    const barn = `Barn ${stamp}`
    await api(page, "POST", "/places", { name: pub })

    try {
      await openFixtureSheet(page)
      await sheet(page).getByRole("button", { name: /Date, place and time/ }).click()
      const location = sheet(page).getByRole("combobox", { name: "Location" })
      await location.click()
      const list = sheet(page).getByRole("listbox", { name: "Your places" })
      await expect(list).toBeVisible()
      await expect(list.getByRole("option", { name: "Add a place" })).toBeVisible()
      await settled(page)
      await page.screenshot({ path: `${SHOTS}/location-picker.png` })

      // Typing filters; choosing a place fills the field and closes the list.
      await location.fill(stamp)
      await expect(list.getByRole("option", { name: pub })).toBeVisible()
      await list.getByRole("option", { name: pub }).click()
      await expect(location).toHaveValue(pub)
      await expect(list).toBeHidden()

      // Keyboard: Escape closes the list, not the sheet.
      await location.focus()
      await location.press("ArrowDown")
      await expect(list).toBeVisible()
      await location.press("Escape")
      await expect(list).toBeHidden()
      await expect(sheet(page)).toBeVisible()

      // A new name is offered as a place and saved straight away.
      await location.fill(attic)
      await list.getByRole("option", { name: `Add “${attic}” as a place` }).click()
      await expect(sheet(page).getByText(`${attic} added to your places.`)).toBeVisible()
      await expect(location).toHaveValue(attic)
      expect((await api<Place[]>(page, "GET", "/places")).some((place) => place.name === attic)).toBe(true)

      await addPlayers(page, [`Ana ${stamp}`])
      await sheet(page).getByRole("button", { name: "Save play" }).click()
      await expect(sheet(page).getByText("Play saved")).toBeVisible()
      await sheet(page).getByRole("button", { name: "Done" }).click()

      // Offline: typing still works and the place is saved with the play.
      await openFixtureSheet(page)
      await context.setOffline(true)
      await sheet(page).getByRole("button", { name: /Date, place and time/ }).click()
      await location.fill(barn)
      await list.getByRole("option", { name: `Add “${barn}” as a place` }).click()
      await expect(sheet(page).getByText(`${barn} will be saved as a place with this play.`)).toBeVisible()
      await expect(location).toHaveValue(barn)
      await sheet(page).getByRole("button", { name: "Cancel" }).click()
      await context.setOffline(false)
    } finally {
      await context.setOffline(false)
      await removePlacesNamed(page, [pub, attic, barn])
    }
  })
})

test.describe("Settings → Places", () => {
  for (const scheme of ["light", "dark"] as const) {
    test(`add a place, make it home, then remove it (${scheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme })
      await signIn(page)
      const stamp = Date.now().toString(36)
      const garden = `Garden ${stamp}`

      try {
        await page.goto("/settings")
        await page.getByRole("link", { name: /^Places/ }).click()
        await expect(page).toHaveURL(/\/settings\/places$/)
        await expect(page.getByRole("heading", { level: 1, name: "Places" })).toBeVisible()

        await page.getByLabel("Add a place").fill(garden)
        await page.getByRole("button", { name: "Add", exact: true }).click()
        await expect(page.getByText(`Added ${garden}.`)).toBeVisible()
        // The same name again is not added twice.
        await page.getByLabel("Add a place").fill(garden.toUpperCase())
        await page.getByRole("button", { name: "Add", exact: true }).click()
        await expect(page.getByText(`${garden} is already in your places.`)).toBeVisible()

        await page.getByRole("button", { name: `Make ${garden} home` }).click()
        await expect(page.getByText(`${garden} is your home place.`)).toBeVisible()
        const row = page.locator(".places-row", { hasText: garden })
        await expect(row.getByText("Home", { exact: true })).toBeVisible()
        // Home is listed first, and only one place is home.
        await expect(page.locator(".places-row").first()).toContainText(garden)
        await expect(page.locator(".places-home-tag")).toHaveCount(1)
        await settled(page)
        await page.screenshot({ path: `${SHOTS}/settings-places-${scheme}.png`, fullPage: true })

        await page.getByRole("button", { name: `Remove ${garden}` }).click()
        const confirm = page.getByRole("alertdialog", { name: `Remove ${garden}?` })
        await expect(confirm).toContainText("Plays already logged there keep their location.")
        await settled(page)
        await page.screenshot({ path: `${SHOTS}/settings-places-remove-${scheme}.png` })
        await confirm.getByRole("button", { name: "Remove place" }).click()
        await expect(confirm).toHaveCount(0)
        await expect(page.getByText(`Removed ${garden}. Plays there keep their location.`)).toBeVisible()
        await expect(page.locator(".places-row", { hasText: garden })).toHaveCount(0)
      } finally {
        await removePlacesNamed(page, [garden])
      }
    })
  }
})
