import { execFileSync } from "node:child_process"
import path from "node:path"

import { expect, test, type Page } from "@playwright/test"

import { API_ORIGIN, BACKEND_DIR, LOCAL_PASSWORD, backendEnv, backendPython, logIn } from "./support"

// SP-PLAY-POLISH-01: the result after saving a play, the home place, and the start-player pick.
// The home place comes from Settings → Places since SP-PLAYERS-PLACES-01.
// Real local backend. Only BoardGameGeek title search is stubbed (a catalogue fixture), so opening the game
// makes no outside call. Captures go to docs/screenshots/sp-play-polish-01 and nowhere else.
const EMAIL = "local-free@shelfpick.app"
const NAME = "[Local Dev] Borrowed Seven"
const SHOTS = "../docs/screenshots/sp-play-polish-01"
const SIZES = [
  { width: 375, height: 667 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
] as const
// iOS accessibility body size AX1, as the dynamic-type spec emulates it.
const LARGE_TEXT_PX = 28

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

function seedScoresheetGames() {
  execFileSync(backendPython(), [path.join(BACKEND_DIR, "../frontend/e2e/scoresheet_games.py")], {
    cwd: BACKEND_DIR,
    env: { ...backendEnv(), PYTHONPATH: BACKEND_DIR },
    encoding: "utf8",
  })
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

const sheet = (page: Page) => page.getByRole("dialog")

// Opens the Log play sheet for the fixture game through the chooser.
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
    // Typed key by key, as a person would: text put in at once is lost if the saved players arrive
    // in the same few milliseconds, just after the sheet opens.
    await sheet(page).getByLabel("Add player").pressSequentially(name, { delay: 20 })
    await expect(sheet(page).getByLabel("Add player")).toHaveValue(name)
    await sheet(page).getByLabel("Add player").press("Enter")
    await expect(sheet(page).getByLabel("Add player")).toHaveValue("")
    await expect(sheet(page).getByLabel(`Score for ${name}`)).toBeVisible()
  }
}

async function setScores(page: Page, scores: Array<[string, number]>) {
  for (const [name, score] of scores) await sheet(page).getByLabel(`Score for ${name}`).fill(String(score))
}

async function saveAndExpectSaved(page: Page) {
  await sheet(page).getByRole("button", { name: "Save play" }).click()
  await expect(sheet(page).getByText("Play saved")).toBeVisible()
}

const resultRows = (page: Page) => sheet(page).getByRole("region", { name: "Result" }).locator(".play-result-row")

async function expectRow(page: Page, index: number, name: string, score: number, badge: "Top score" | "Personal best" | null) {
  const row = resultRows(page).nth(index)
  await expect(row).toContainText(name)
  await expect(row.locator(".play-result-score")).toHaveText(`Score ${score}`)
  if (badge) await expect(row.locator(".play-result-badge")).toHaveText(badge)
  else await expect(row.locator(".play-result-badge")).toHaveCount(0)
}

// Four players, with an earlier play (done through the same sheet) that two of them beat.
async function logEarlierAndCurrentPlay(page: Page, [ana, bo, cy, di]: string[]) {
  await openFixtureSheet(page)
  await addPlayers(page, [ana, bo, cy, di])
  await setScores(page, [[ana, 10], [bo, 20], [cy, 30], [di, 40]])
  await saveAndExpectSaved(page)
  await sheet(page).getByRole("button", { name: "Done" }).click()
  await expect(sheet(page)).toBeHidden()

  await openFixtureSheet(page)
  await addPlayers(page, [ana, bo, cy, di])
  await setScores(page, [[ana, 15], [bo, 18], [cy, 45], [di, 35]])
  await saveAndExpectSaved(page)
}

test.describe("Result after saving a play", () => {
  for (const scheme of ["light", "dark"] as const) {
    test(`four players: winner, order, scores, badges, then a clean rematch (${scheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme })
      const bggId = resetFixture()
      await stubSearch(page, bggId)
      await signIn(page)
      const stamp = Date.now().toString(36)
      const [ana, bo, cy, di] = [`Ana ${stamp}`, `Bo ${stamp}`, `Cy ${stamp}`, `Di ${stamp}`]

      await logEarlierAndCurrentPlay(page, [ana, bo, cy, di])

      const result = sheet(page).getByRole("region", { name: "Result" })
      await expect(result.locator(".play-result-headline")).toHaveText(`${cy} won`)
      await expect(resultRows(page)).toHaveCount(4)
      await expectRow(page, 0, cy, 45, "All-time best")
      await expectRow(page, 1, di, 35, null)
      await expectRow(page, 2, bo, 18, null)
      await expectRow(page, 3, ana, 15, "Personal best")
      await expect(resultRows(page).nth(1)).toContainText("Best 40")
      await expect(result.locator(".play-result-best")).toContainText(`New all-time best45${cy}previously 40 by ${di}`)
      await expect(result.getByRole("heading", { name: "This group" })).toBeVisible()
      await expect(result.getByText("2 plays")).toBeVisible()

      // Rematch: the same four players, no scores, and no result section.
      await sheet(page).getByRole("button", { name: "Rematch" }).click()
      await expect(sheet(page).getByRole("region", { name: "Result" })).toHaveCount(0)
      await expect(sheet(page).getByText("Play saved")).toHaveCount(0)
      const names = sheet(page).getByPlaceholder("Player name")
      await expect(names).toHaveCount(4)
      for (const [index, name] of [ana, bo, cy, di].entries()) await expect(names.nth(index)).toHaveValue(name)
      const scores = sheet(page).locator(".play-row-score")
      await expect(scores).toHaveCount(4)
      for (let index = 0; index < 4; index += 1) await expect(scores.nth(index)).toHaveValue("")
    })
  }
})

test.describe("Result when saved offline", () => {
  const tab = (page: Page, name: string) => page.getByRole("button", { name, exact: true })

  async function openWingspan(page: Page) {
    await tab(page, "Shelf").click()
    await page.getByText("Wingspan").first().click()
    await expect(page.getByRole("button", { name: "Log a play" })).toBeVisible()
  }

  async function serverPlaysNamed(page: Page, name: string): Promise<number> {
    const token = await page.evaluate(() => localStorage.getItem("boardgamepicker_access_token"))
    const response = await page.request.get(`${API_ORIGIN}/games/266192/plays`, { headers: { Authorization: `Bearer ${token}` } })
    const history = await response.json() as { recent_plays: Array<{ participants: Array<{ name: string }> }> }
    return history.recent_plays.filter((play) => play.participants.some((participant) => participant.name === name)).length
  }

  test("shows rows and the sync note, no badges or group, then syncs exactly once", async ({ page, context }) => {
    seedScoresheetGames()
    await signIn(page)
    const stamp = Date.now().toString(36)
    const [ana, ben, cy] = [`Ana ${stamp}`, `Ben ${stamp}`, `Cy ${stamp}`]

    // Online first, so the shelf and the game are saved on the device.
    await openWingspan(page)
    await page.getByRole("button", { name: "Log a play" }).click()
    await expect(sheet(page).getByLabel("Add player")).toBeVisible()
    await sheet(page).getByRole("button", { name: "Cancel" }).click()
    await tab(page, "Plays").click()
    await expect(page.getByRole("heading", { name: "Plays", exact: true })).toBeVisible()

    const posts: number[] = []
    page.on("response", (response) => {
      if (response.request().method() === "POST" && new URL(response.url()).pathname === "/plays") posts.push(response.status())
    })

    await context.setOffline(true)
    await openWingspan(page)
    await page.getByRole("button", { name: "Log a play" }).click()
    await addPlayers(page, [ana, ben, cy])
    await setScores(page, [[ana, 52], [ben, 48], [cy, 30]])
    await sheet(page).getByRole("button", { name: "Save play" }).click()

    await expect(sheet(page).getByText("Saved on this device")).toBeVisible()
    await expect(resultRows(page)).toHaveCount(3)
    await expectRow(page, 0, ana, 52, null)
    await expectRow(page, 1, ben, 48, null)
    await expectRow(page, 2, cy, 30, null)
    await expect(sheet(page).locator(".play-result-badge")).toHaveCount(0)
    await expect(sheet(page).getByText("This group")).toHaveCount(0)
    await expect(sheet(page).getByText("Stats appear once this play syncs.")).toBeVisible()
    expect(posts).toEqual([])
    await sheet(page).getByRole("button", { name: "Done" }).click()

    await context.setOffline(false)
    await expect(page.getByText("1 play waiting to sync")).toHaveCount(0)
    await expect.poll(() => posts.length).toBe(1)
    await expect.poll(() => serverPlaysNamed(page, ana)).toBe(1)
    await openWingspan(page)
    const entry = page.locator(".recent-play-detail", { hasText: ana })
    await expect(entry).toHaveCount(1)
    await expect(entry.getByText("Pending sync")).toHaveCount(0)
    expect(posts).toHaveLength(1)

    await entry.getByRole("button", { name: /More options for the .* play/ }).click()
    await page.getByRole("menuitem", { name: "Delete play" }).click()
    await page.getByRole("alertdialog", { name: "Delete this play?" }).getByRole("button", { name: "Delete play" }).click()
    await expect(page.getByRole("alertdialog", { name: "Delete this play?" })).toHaveCount(0)
  })
})

test.describe("Home place", () => {
  // The home place is now the saved place marked Home in Settings → Places (SP-PLAYERS-PLACES-01).
  async function setHomePlace(page: Page, value: string) {
    await page.goto("/settings/places")
    await page.getByLabel("Add a place").fill(value)
    await page.getByRole("button", { name: "Add", exact: true }).click()
    await expect(page.getByText(`Added ${value}.`)).toBeVisible()
    await page.getByRole("button", { name: `Make ${value} home` }).click()
    await expect(page.getByText(`${value} is your home place.`)).toBeVisible()
  }

  const summaryText = (page: Page) => sheet(page).locator(".play-summary-text")

  test("a first play starts at the home place, the game's last place wins after that, and editing keeps the saved place", async ({ page }) => {
    const bggId = resetFixture()
    await stubSearch(page, bggId)
    await signIn(page)
    const stamp = Date.now().toString(36)
    const home = `Home ${stamp}`
    const cafe = `Cafe ${stamp}`
    const [ana, bo, cy, di] = [`Ana ${stamp}`, `Bo ${stamp}`, `Cy ${stamp}`, `Di ${stamp}`]
    await setHomePlace(page, home)

    // Never played: the home place is filled in, and saved with the play.
    await openFixtureSheet(page)
    await expect(summaryText(page)).toContainText(home)
    await addPlayers(page, [ana, bo])
    await saveAndExpectSaved(page)
    await sheet(page).getByRole("button", { name: "Done" }).click()

    // A second play moves to another place.
    await openFixtureSheet(page)
    await expect(summaryText(page)).toContainText(home)
    await sheet(page).locator(".play-summary-button").click()
    await sheet(page).getByPlaceholder("e.g. The Dice Cup").fill(cafe)
    await addPlayers(page, [cy, di])
    await saveAndExpectSaved(page)
    await sheet(page).getByRole("button", { name: "Done" }).click()

    // The game's last place wins over the home place.
    await openFixtureSheet(page)
    await expect(summaryText(page)).toContainText(cafe)
    await expect(summaryText(page)).not.toContainText(home)
    await sheet(page).getByRole("button", { name: "Cancel" }).click()

    // Editing the first play keeps the place it was saved with, not the game's last place.
    await page.goto("/plays")
    await page.locator(".plays-card", { hasText: NAME }).last().getByRole("button", { name: /Edit play$/ }).click()
    await expect(sheet(page).getByText("Edit play")).toBeVisible()
    await expect(sheet(page).getByPlaceholder("Player name").first()).toHaveValue(ana)
    await expect(summaryText(page)).toContainText(home)
    await expect(summaryText(page)).not.toContainText(cafe)
    await sheet(page).locator(".play-summary-button").click()
    await expect(sheet(page).getByPlaceholder("e.g. The Dice Cup")).toHaveValue(home)
  })
})

test.describe("Pick start player", () => {
  const marks = (page: Page) => sheet(page).locator(".goes-first-mark")

  async function openWithPlayers(page: Page, names: string[]) {
    const bggId = resetFixture()
    await stubSearch(page, bggId)
    await signIn(page)
    await openFixtureSheet(page)
    await addPlayers(page, names)
  }

  // The name in the row that carries the "Goes first" mark.
  async function markedName(page: Page): Promise<string> {
    return sheet(page).locator(".play-row", { has: page.locator(".goes-first-mark") }).getByPlaceholder("Player name").inputValue()
  }

  test("marks one named player, can pick again, and the mark clears when that player is removed or renamed", async ({ page }) => {
    const stamp = Date.now().toString(36)
    const names = [`Ana ${stamp}`, `Bo ${stamp}`, `Cy ${stamp}`, `Di ${stamp}`]
    await openWithPlayers(page, names)

    const pick = sheet(page).getByRole("button", { name: "Pick start player" })
    await expect(pick).toBeEnabled()
    await pick.click()
    await expect(sheet(page).getByRole("button", { name: "Pick again" })).toBeVisible()
    await expect(marks(page)).toHaveCount(1)
    await expect(sheet(page).locator(".start-highlight")).toHaveCount(0)
    expect(names).toContain(await markedName(page))

    await sheet(page).getByRole("button", { name: "Pick again" }).click()
    await expect(sheet(page).getByRole("button", { name: "Pick again" })).toBeEnabled()
    await expect(marks(page)).toHaveCount(1)

    // Removing the picked player clears the mark.
    const removed = await markedName(page)
    await sheet(page).getByRole("button", { name: "Edit", exact: true }).click()
    await sheet(page).getByRole("button", { name: `Remove ${removed}` }).click()
    await expect(marks(page)).toHaveCount(0)
    await sheet(page).getByRole("button", { name: "Done", exact: true }).click()
    await expect(sheet(page).getByPlaceholder("Player name")).toHaveCount(3)

    // Renaming the picked player clears it too.
    await sheet(page).getByRole("button", { name: "Pick start player" }).click()
    await expect(marks(page)).toHaveCount(1)
    await sheet(page).locator(".play-row", { has: page.locator(".goes-first-mark") }).getByPlaceholder("Player name").fill(`Renamed ${stamp}`)
    await expect(marks(page)).toHaveCount(0)
  })

  test("the button is there before anyone is added, and works once two players are named", async ({ page }) => {
    const stamp = Date.now().toString(36)
    await openWithPlayers(page, [])
    const pick = sheet(page).getByRole("button", { name: "Pick start player" })
    const hint = sheet(page).getByText("Name two or more players to pick who goes first.")
    await expect(pick).toBeDisabled()
    await expect(hint).toBeVisible()
    await pick.scrollIntoViewIfNeeded()
    await page.screenshot({ path: test.info().outputPath("before-players.png") })
    await addPlayers(page, [`Ana ${stamp}`])
    await expect(pick).toBeDisabled()
    await addPlayers(page, [`Bo ${stamp}`])
    await expect(pick).toBeEnabled()
    await expect(hint).toHaveCount(0)
    await pick.click()
    await expect(marks(page)).toHaveCount(1)
    await page.screenshot({ path: test.info().outputPath("picked.png") })
  })

  test("with reduced motion the pick does not animate", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" })
    const stamp = Date.now().toString(36)
    await openWithPlayers(page, [`Ana ${stamp}`, `Bo ${stamp}`, `Cy ${stamp}`])

    const pick = sheet(page).getByRole("button", { name: "Pick start player" })
    await pick.click()
    // Checked straight after the click: no animation state at all.
    expect(await sheet(page).locator("[data-animating='true']").count()).toBe(0)
    expect(await sheet(page).locator(".start-highlight").count()).toBe(0)
    await expect(marks(page)).toHaveCount(1)
    await expect(sheet(page).locator("[data-animating='true']")).toHaveCount(0)
  })

  test("with motion allowed the pick animates, then settles on one player", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" })
    const stamp = Date.now().toString(36)
    await openWithPlayers(page, [`Ana ${stamp}`, `Bo ${stamp}`, `Cy ${stamp}`])

    await sheet(page).getByRole("button", { name: "Pick start player" }).click()
    await expect(sheet(page).locator("[data-animating='true']")).toHaveCount(1)
    await expect(sheet(page).locator("[data-animating='true']")).toHaveCount(0, { timeout: 5_000 })
    await expect(marks(page)).toHaveCount(1)
    await expect(sheet(page).locator(".start-highlight")).toHaveCount(0)
  })
})

// Captures only: these write to docs/screenshots/sp-play-polish-01 and assert the screens render.
test.describe("Captures", () => {
  for (const scheme of ["light", "dark"] as const) {
    for (const size of SIZES) {
      test(`result, goes-first and home place at ${size.width}x${size.height} with large text (${scheme})`, async ({ page }) => {
        test.setTimeout(120_000)
        await page.setViewportSize(size)
        await page.emulateMedia({ colorScheme: scheme })
        await page.addInitScript((px) => {
          document.addEventListener("DOMContentLoaded", () => {
            document.documentElement.dataset.nativeIos = "true"
            const style = document.createElement("style")
            style.dataset.e2e = "dynamic-type"
            style.textContent = `:root[data-native-ios] { font-size: ${px}px !important; }`
            document.head.append(style)
          })
        }, LARGE_TEXT_PX)
        const bggId = resetFixture()
        await stubSearch(page, bggId)
        await signIn(page)
        const tag = `${size.width}x${size.height}-${scheme}`
        const names = ["Ana", "Bo", "Cy", "Di"]

        // The Places settings page, with Home marked as home.
        await page.goto("/settings/places")
        await page.getByLabel("Add a place").fill("Home")
        await page.getByRole("button", { name: "Add", exact: true }).click()
        await expect(page.getByText(/^(Added Home\.|Home is already in your places\.)$/)).toBeVisible()
        const makeHome = page.getByRole("button", { name: "Make Home home" })
        if (await makeHome.count()) await makeHome.click()
        await expect(page.getByRole("button", { name: "Stop using Home as home" })).toBeVisible()
        await page.screenshot({ path: `${SHOTS}/home-place-${tag}.png` })

        await logEarlierAndCurrentPlay(page, names)
        await expect(sheet(page).getByRole("region", { name: "Result" })).toBeVisible()
        await sheet(page).locator(".play-saved").evaluate((element) => element.scrollTo(0, 0))
        await page.screenshot({ path: `${SHOTS}/result-${tag}.png` })

        // The form with a "Goes first" mark.
        await sheet(page).getByRole("button", { name: "Rematch" }).click()
        await sheet(page).getByRole("button", { name: "Pick start player" }).click()
        await expect(sheet(page).locator(".goes-first-mark")).toHaveCount(1)
        await sheet(page).locator(".goes-first-mark").scrollIntoViewIfNeeded()
        await page.screenshot({ path: `${SHOTS}/goes-first-${tag}.png` })
      })
    }
  }
})

// iPhone number pads have no minus key: the ± button shows while a score is typed.
test("a minus score through the ± button", async ({ page }) => {
  const bggId = resetFixture()
  await stubSearch(page, bggId)
  await signIn(page)
  const stamp = Date.now().toString(36)
  const [ana, bo] = [`Ana ${stamp}`, `Bo ${stamp}`]

  await openFixtureSheet(page)
  await addPlayers(page, [ana, bo])
  const anaScore = sheet(page).getByLabel(`Score for ${ana}`)
  await expect(sheet(page).getByRole("button", { name: "Make negative" })).toHaveCount(0)
  await anaScore.fill("5")
  const sign = sheet(page).getByRole("button", { name: "Make negative" })
  await expect(sign).toBeVisible()
  await page.screenshot({ path: "../docs/screenshots/sp-players-places-01/score-minus-button.png" })
  await sign.click()
  await expect(anaScore).toHaveValue("-5")
  await expect(anaScore).toBeFocused()
  await expect(sheet(page).getByRole("button", { name: "Make positive" })).toBeVisible()
  await sheet(page).getByLabel(`Score for ${bo}`).fill("3")
  await expect(sheet(page).getByRole("button", { name: /Make (negative|positive)/ })).toHaveCount(1)

  await saveAndExpectSaved(page)
  await expect(sheet(page).getByRole("region", { name: "Result" }).locator(".play-result-headline")).toHaveText(`${bo} won`)
  await expect(resultRows(page).nth(1)).toContainText(ana)
  await expect(resultRows(page).nth(1).locator(".play-result-score")).toHaveText(/Score [-−]5/)
})
