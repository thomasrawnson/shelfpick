import { execFileSync } from "node:child_process"
import path from "node:path"

import { expect, test, type Page } from "@playwright/test"

import { BACKEND_DIR, LOCAL_PASSWORD, backendEnv, backendPython, logIn } from "./support"

// SP-PLAY-OWNERSHIP-01 B. Plays belong to the account; ownership is the shelf's business.
// Real local backend throughout. Only BoardGameGeek title search is stubbed, and it points
// at a catalogue fixture, so opening the game for logging makes no outside call.
const FREE_EMAIL = "local-free@shelfpick.app"
const NAME = "[Local Dev] Borrowed Seven"
const SHOTS = "../docs/screenshots/sp-play-ownership-01/b-ownership"
const SIZES = [
  { width: 375, height: 667 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
] as const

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
    await route.fulfill({
      json: [{ bgg_id: bggId, name: NAME, year_published: 2024, owned: false, wishlisted: false }],
    })
  })
}

async function signIn(page: Page) {
  await logIn(page, FREE_EMAIL, LOCAL_PASSWORD)
  await expect(page).not.toHaveURL(/\/login/)
}

async function openChooser(page: Page) {
  await page.goto("/plays")
  await page.getByRole("button", { name: "Log play" }).click()
  await expect(page.getByRole("heading", { name: "Log a play" })).toBeVisible()
}

async function findOnBgg(page: Page) {
  await page.getByLabel("Game title").fill("Borrowed")
  await page.getByRole("button", { name: /Search BoardGameGeek for/ }).click()
  await expect(page.getByRole("status").filter({ hasText: "1 result" })).toBeVisible()
}

async function logTwoPlayers(page: Page, first: string, second: string) {
  const sheet = page.getByRole("dialog")
  for (const name of [first, second]) {
    await sheet.getByLabel("Add player").fill(name)
    await sheet.getByLabel("Add player").press("Enter")
  }
  await sheet.getByRole("button", { name: "Save play" }).click()
  await expect(sheet.getByText("Play saved")).toBeVisible()
  return sheet
}

async function expectNotOnShelf(page: Page) {
  await page.goto("/collection")
  await expect(page.getByRole("heading", { name: "Shelf" })).toBeVisible()
  await expect(page.getByText(NAME)).toHaveCount(0)
}

test("log a game you don't own, then add, remove, undo and keep every play", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "iPhone SE", "one phone-size project is enough")
  const bggId = resetFixture()
  await stubSearch(page, bggId)
  await signIn(page)
  const stamp = Date.now().toString(36)

  // 1. Log a friend's copy from BoardGameGeek: the shelf is unchanged.
  await openChooser(page)
  await expect(page.getByRole("list", { name: "Your games" }).getByText(NAME)).toHaveCount(0)
  await findOnBgg(page)
  await page.getByRole("button", { name: `Log a play: ${NAME}, 2024` }).click()
  const sheet = await logTwoPlayers(page, `Ana ${stamp}`, `Bo ${stamp}`)
  await expect(sheet.getByRole("button", { name: "Add to Owned" })).toBeVisible()
  await sheet.getByRole("button", { name: "Done" }).click()
  const row = page.locator(".plays-card", { hasText: NAME })
  await expect(row).toHaveCount(1)
  await expect(row.getByText("Not owned")).toBeVisible()
  await expectNotOnShelf(page)

  // 2. Played games come back without a search, labelled Played.
  await openChooser(page)
  const played = page.getByRole("list", { name: "Your games" }).getByRole("button", { name: new RegExp(NAME.replace(/[[\]]/g, "\\$&")) })
  await expect(played).toContainText("Played")
  await played.click()
  await logTwoPlayers(page, `Ana ${stamp}`, `Cy ${stamp}`)
  await page.getByRole("dialog").getByRole("button", { name: "Done" }).click()
  await expect(page.locator(".plays-card", { hasText: NAME })).toHaveCount(2)

  // 3. Open it from Plays: not owned, two plays. Add to Owned.
  await page.getByRole("button", { name: `Open ${NAME}` }).first().click()
  await expect(page.getByRole("heading", { name: NAME })).toBeVisible()
  await page.getByRole("button", { name: "Add to Owned" }).click()
  await expect(page.locator(".detail-owned")).toBeVisible()

  // 4. Remove from Owned: the detail stays, plays are kept, Undo puts it back.
  await page.getByRole("button", { name: `More options for ${NAME}` }).click()
  await page.getByRole("menuitem", { name: "Remove from Owned" }).click()
  await page.getByRole("alertdialog").getByRole("button", { name: "Remove from Owned" }).click()
  const notice = page.getByRole("status").filter({ hasText: "Removed from Owned." })
  await expect(notice).toContainText("Your 2 plays are saved.")
  await expect(notice).toBeFocused()
  await page.getByRole("button", { name: "Undo" }).click()
  await expect(page.locator(".detail-ownership")).toBeFocused()
  await expect(page.locator(".detail-owned")).toBeVisible()
  await page.goto("/collection")
  await expect(page.getByText(NAME).first()).toBeVisible()

  // 5. Remove for good, then edit and rematch from Plays: three plays, still not owned.
  await page.getByText(NAME).first().click()
  await page.getByRole("button", { name: `More options for ${NAME}` }).click()
  await page.getByRole("menuitem", { name: "Remove from Owned" }).click()
  await page.getByRole("alertdialog").getByRole("button", { name: "Remove from Owned" }).click()
  await expect(page.getByRole("status").filter({ hasText: "Your 2 plays are saved." })).toBeVisible()
  await expectNotOnShelf(page)

  await page.goto("/plays")
  const first = page.locator(".plays-card", { hasText: NAME }).last()
  await first.getByRole("button", { name: /Edit play$/ }).click()
  const edit = page.getByRole("dialog")
  await edit.getByLabel(`Score for Ana ${stamp}`).fill("21")
  await edit.getByRole("button", { name: "Save changes" }).click()
  await expect(edit).toBeHidden()
  await page.locator(".plays-card", { hasText: NAME }).first().getByRole("button", { name: `Log again: ${NAME}` }).click()
  const rematch = page.getByRole("dialog")
  await expect(rematch.getByPlaceholder("Player name").first()).toHaveValue(`Ana ${stamp}`)
  await rematch.getByRole("button", { name: "Save play" }).click()
  await expect(rematch.getByText("Play saved")).toBeVisible()
  await rematch.getByRole("button", { name: "Done" }).click()
  await expect(page.locator(".plays-card", { hasText: NAME })).toHaveCount(3)
  await expectNotOnShelf(page)
})

test("adding from the save confirmation puts the game on the shelf once", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "iPhone SE", "one phone-size project is enough")
  const bggId = resetFixture()
  await stubSearch(page, bggId)
  await signIn(page)

  await openChooser(page)
  await findOnBgg(page)
  await page.getByRole("button", { name: `Log a play: ${NAME}, 2024` }).click()
  const sheet = await logTwoPlayers(page, "Dee", "Eli")
  await sheet.getByRole("button", { name: "Add to Owned" }).click()
  await expect(sheet.getByText(`${NAME} is now on your shelf.`)).toBeVisible()
  await expect(sheet.getByRole("button", { name: "Add to Owned" })).toHaveCount(0)
  await sheet.getByRole("button", { name: "Done" }).click()
  await expect(page.locator(".plays-card", { hasText: NAME }).getByText("Not owned")).toHaveCount(0)
  await page.goto("/collection")
  await expect(page.getByText(NAME)).toHaveCount(1)
})

test("offline, BoardGameGeek search says it needs a connection", async ({ page, context }, testInfo) => {
  test.skip(testInfo.project.name !== "iPhone SE", "one phone-size project is enough")
  resetFixture()
  await signIn(page)
  await openChooser(page)
  await context.setOffline(true)
  await page.evaluate(() => window.dispatchEvent(new Event("offline")))
  await page.getByLabel("Game title").fill("Borrowed")
  await expect(page.getByText("Searching BoardGameGeek needs a connection.", { exact: false })).toBeVisible()
  await expect(page.getByRole("button", { name: /Search BoardGameGeek for/ })).toHaveCount(0)
  await context.setOffline(false)
})

for (const scheme of ["light", "dark"] as const) {
  test(`ownership screens fit every phone size (${scheme})`, async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "iPhone SE", "one phone-size project is enough")
    const bggId = resetFixture()
    await stubSearch(page, bggId)
    await page.emulateMedia({ colorScheme: scheme })
    await signIn(page)

    // One play to give the detail page history.
    await openChooser(page)
    await findOnBgg(page)
    await page.getByRole("button", { name: `Log a play: ${NAME}, 2024` }).click()
    const sheet = await logTwoPlayers(page, "Fay", "Gus")

    for (const size of SIZES) {
      await page.setViewportSize(size)
      await page.screenshot({ path: `${SHOTS}/${size.width}-saved-${scheme}.png` })
      await expectNoSideScroll(page)
    }
    await sheet.getByRole("button", { name: "Done" }).click()

    await openChooser(page)
    await findOnBgg(page)
    for (const size of SIZES) {
      await page.setViewportSize(size)
      await page.screenshot({ path: `${SHOTS}/${size.width}-chooser-${scheme}.png` })
      await expectNoSideScroll(page)
    }

    await page.goto("/plays")
    for (const size of SIZES) {
      await page.setViewportSize(size)
      await page.screenshot({ path: `${SHOTS}/${size.width}-plays-${scheme}.png` })
      await expectNoSideScroll(page)
    }

    await page.getByRole("button", { name: `Open ${NAME}` }).first().click()
    await page.getByRole("button", { name: "Add to Owned" }).click()
    await page.getByRole("button", { name: `More options for ${NAME}` }).click()
    await page.getByRole("menuitem", { name: "Remove from Owned" }).click()
    await page.getByRole("alertdialog").getByRole("button", { name: "Remove from Owned" }).click()
    await expect(page.getByRole("status").filter({ hasText: "Your play is saved." })).toBeVisible()
    for (const size of SIZES) {
      await page.setViewportSize(size)
      await page.screenshot({ path: `${SHOTS}/${size.width}-removed-${scheme}.png` })
      await expectNoSideScroll(page)
    }
  })
}

async function expectNoSideScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(overflow).toBeLessThanOrEqual(0)
}

test("a solo play keeps the automa's score, and a win reads as won", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "iPhone SE", "one phone-size project is enough")
  const bggId = resetFixture()
  await stubSearch(page, bggId)
  await signIn(page)
  await openChooser(page)
  await findOnBgg(page)
  await page.getByRole("button", { name: `Log a play: ${NAME}, 2024` }).click()

  const sheet = page.getByRole("dialog")
  await expect(sheet.getByLabel("Score for the automa")).toHaveCount(0)
  await sheet.getByLabel("Result type").selectOption("solo")
  await sheet.getByLabel("Add player").fill("Fay")
  await sheet.getByLabel("Add player").press("Enter")
  await sheet.getByLabel("Score for Fay").fill("62")
  await sheet.getByLabel("Score for the automa").fill("48")
  await sheet.getByRole("radio", { name: "Won" }).check()
  await sheet.getByRole("button", { name: "Save play" }).click()
  await expect(sheet.getByText("Fay won")).toBeVisible()
  await expect(sheet.locator(".play-result-row", { hasText: "Automa" })).toContainText("48")
  await sheet.getByRole("button", { name: "Done" }).click()

  // It is still there in the game's history, and when the play is edited.
  await page.getByRole("button", { name: `Open ${NAME}` }).first().click()
  const entry = page.locator(".recent-play-detail").first()
  await expect(entry.locator(".recent-play-type")).toHaveText("Solo · Won")
  await expect(entry.locator(".history-player", { hasText: "Automa" })).toContainText("48")
  await entry.getByRole("button", { name: "Edit" }).click()
  await expect(page.getByRole("dialog").getByLabel("Score for the automa")).toHaveValue("48")
})

test("solo difficulty is saved, kept for a rematch and compared by level", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "iPhone SE", "one phone-size project is enough")
  const bggId = resetFixture()
  await stubSearch(page, bggId)
  await signIn(page)
  await openChooser(page)
  await findOnBgg(page)
  await page.getByRole("button", { name: `Log a play: ${NAME}, 2024` }).click()

  const sheet = page.getByRole("dialog")
  await expect(sheet.getByLabel("Difficulty", { exact: false })).toHaveCount(0)
  await sheet.getByLabel("Result type").selectOption("solo")
  await sheet.getByLabel("Add player").fill("Fay")
  await sheet.getByLabel("Add player").press("Enter")
  await sheet.getByRole("button", { name: "Hard", exact: true }).click()
  await sheet.getByRole("radio", { name: "Lost" }).check()
  await page.screenshot({ path: testInfo.outputPath("form.png"), fullPage: true })
  await sheet.getByRole("button", { name: "Save play" }).click()
  await expect(sheet.getByText("Fay lost on Hard")).toBeVisible()

  // A rematch keeps the level; this one is changed to a level typed in the game's own words.
  await sheet.getByRole("button", { name: "Rematch" }).click()
  await expect(sheet.getByRole("button", { name: "Hard", exact: true })).toHaveAttribute("aria-pressed", "true")
  await sheet.getByRole("textbox", { name: "Difficulty" }).fill("Automa Eagle")
  await sheet.getByRole("radio", { name: "Won" }).check()
  await sheet.getByRole("button", { name: "Save play" }).click()
  await expect(sheet.getByText("Fay won on Automa Eagle")).toBeVisible()
  await sheet.getByRole("button", { name: "Done" }).click()

  await page.getByRole("button", { name: `Open ${NAME}` }).first().click()
  const levels = page.getByRole("region", { name: "Solo by difficulty" })
  await expect(levels.getByRole("row", { name: "Hard 1 0 1 0%" })).toBeVisible()
  await expect(levels.getByRole("row", { name: "Automa Eagle 1 1 0 100%" })).toBeVisible()
  await expect(page.locator(".recent-play-type").first()).toHaveText("Solo · Automa Eagle · Won")
  await levels.scrollIntoViewIfNeeded()
  await page.screenshot({ path: testInfo.outputPath("levels.png") })
  await page.locator(".recent-play-detail").first().getByRole("button", { name: "Edit" }).click()
  await expect(page.getByRole("dialog").getByRole("textbox", { name: "Difficulty" })).toHaveValue("Automa Eagle")
  // The levels used at this game are offered first.
  await expect(page.getByRole("dialog").getByRole("group", { name: "Difficulty levels" }).getByRole("button").first()).toHaveText("Automa Eagle")
  await page.screenshot({ path: testInfo.outputPath("edit.png") })
})
