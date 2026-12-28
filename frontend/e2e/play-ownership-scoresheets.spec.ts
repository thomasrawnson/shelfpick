import { execFileSync } from "node:child_process"
import path from "node:path"

import { expect, test, type Locator, type Page } from "@playwright/test"

import { BACKEND_DIR, LOCAL_PASSWORD, backendEnv, backendPython, logIn } from "./support"

// SP-PLAY-OWNERSHIP-01 C: Flip 7, Hot Streak and Skull King scoresheets in the Log play
// sheet, against the real local backend (which recalculates every total). Flip 7 and
// Hot Streak are owned; Skull King is a borrowed game logged from Plays. Only
// BoardGameGeek title search is stubbed, pointing at the catalogue fixture.
const EMAIL = "local-free@shelfpick.app"
const SHOTS = "../docs/screenshots/sp-play-ownership-01/c-scoresheets"
const SIZES = [
  { width: 375, height: 667 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
] as const
const FLIP_7 = 420087
const HOT_STREAK = 446497
const SKULL_KING = 150145

let names: Record<number, string> = {}

// eslint-disable-next-line no-empty-pattern -- Playwright needs the destructuring form to reach testInfo.
test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "iPhone SE", "one phone-size project is enough")
  const output = execFileSync(backendPython(), [path.join(BACKEND_DIR, "../frontend/e2e/ownership_scoresheet_games.py")], {
    cwd: BACKEND_DIR,
    env: { ...backendEnv(), PYTHONPATH: BACKEND_DIR },
    encoding: "utf8",
  })
  names = JSON.parse(output.trim().split("\n").pop() ?? "{}")
})

const sheet = (page: Page) => page.getByRole("dialog")
const keypad = (page: Page) => sheet(page).locator(".math-keyboard")
const KEY_NAMES: Record<string, string> = { "+": "plus", "-": "minus", "*": "times", ".": "decimal point" }

function escape(text: string) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

async function signIn(page: Page) {
  await logIn(page, EMAIL, LOCAL_PASSWORD)
  await expect(page).not.toHaveURL(/\/login/)
}

async function openOwned(page: Page, bggId: number) {
  await page.goto("/collection")
  await page.getByText(names[bggId]).first().click()
  await expect(page.getByRole("button", { name: "Log a play" })).toBeVisible()
}

async function startSheet(page: Page, players: string[]) {
  const form = sheet(page)
  for (const name of players) {
    await form.getByLabel("Add player").fill(name)
    await form.getByLabel("Add player").press("Enter")
  }
  await form.getByRole("button", { name: "Use scoresheet" }).click()
  await expect(form.getByRole("table")).toBeVisible()
  return form
}

function cell(form: Locator, row: string, player: string) {
  return form.getByRole("button", { name: new RegExp(`^${escape(row)}, ${escape(player)}(:|$)`) })
}

async function enter(page: Page, row: string, player: string, expression: string) {
  await cell(sheet(page), row, player).click()
  await expect(keypad(page)).toContainText(`${row} for ${player}`)
  await keypad(page).getByRole("button", { name: "Clear", exact: true }).click()
  for (const char of expression) {
    await keypad(page).getByRole("button", { name: KEY_NAMES[char] ?? char, exact: true }).click()
  }
  await keypad(page).getByRole("button", { name: "Done", exact: true }).click()
  await expect(keypad(page)).toHaveCount(0)
}

const computed = (form: Locator, label: string) => form.locator(`td[aria-label="${label}"]`)

function total(form: Locator, player: string) {
  return form.locator(".scoresheet-total-value").and(form.getByLabel(new RegExp(`^${escape(player)} total`)))
}

async function capture(page: Page, name: string, scheme: "light" | "dark") {
  await page.emulateMedia({ colorScheme: scheme })
  for (const size of SIZES) {
    await page.setViewportSize(size)
    await page.waitForTimeout(250)
    await page.screenshot({ path: `${SHOTS}/${size.width}-${name}-${scheme}.png` })
  }
  await page.setViewportSize(SIZES[0])
}

test("Flip 7: ×2, seven numbers and bust per round, a tied lead plays on, and an earlier round can be corrected", async ({ page }) => {
  await signIn(page)
  const stamp = Date.now().toString(36)
  const [ana, ben, cy] = [`Ana ${stamp}`, `Ben ${stamp}`, `Cy ${stamp}`]
  await openOwned(page, FLIP_7)
  await page.getByRole("button", { name: "Log a play" }).click()
  const form = await startSheet(page, [ana, ben, cy])
  await expect(cell(form, "Round 1 · Number cards", ana)).toBeVisible()

  // Numbers 1–7 doubled, +4 and the seven-card bonus: 75.
  await enter(page, "Round 1 · Number cards", ana, "28")
  await enter(page, "Round 1 · Bonus cards", ana, "4")
  await cell(form, "Round 1 · ×2 card", ana).click()
  await cell(form, "Round 1 · Seven numbers", ana).click()
  await expect(computed(form, `Round 1 score, ${ana}: 75`)).toBeVisible()
  // A bust scores 0 for the round, whatever was drawn.
  await enter(page, "Round 1 · Number cards", ben, "30")
  await cell(form, "Round 1 · Bust", ben).click()
  await expect(computed(form, `Round 1 score, ${ben}: 0`)).toBeVisible()
  // A blank is not 0: Cy's round is unfinished until entered.
  await expect(computed(form, `Round 1 score, ${cy}: not finished`)).toBeVisible()
  await enter(page, "Round 1 · Number cards", cy, "12")
  await enter(page, "Round 1 · Bonus cards", cy, "0")
  await expect(computed(form, `Round 1 score, ${cy}: 12`)).toBeVisible()

  // Round 2 takes Ana and Ben to 205 each: a tied lead plays another round.
  await form.getByRole("button", { name: "Add round" }).click()
  await enter(page, "Round 2 · Number cards", ana, "130")
  await enter(page, "Round 2 · Bonus cards", ana, "0")
  await enter(page, "Round 2 · Number cards", ben, "205")
  await enter(page, "Round 2 · Bonus cards", ben, "0")
  await expect(total(form, ana)).toHaveText("205")
  await expect(total(form, ben)).toHaveText("205")
  await expect(form.getByText("Tied for the lead: play another round. Tap Add round for it.")).toBeVisible()
  await capture(page, "flip7-tied", "light")
  await capture(page, "flip7-tied", "dark")

  // Correct round 1: Ben didn't bust after all. Totals and the winner follow.
  await cell(form, "Round 1 · Bust", ben).click()
  await expect(total(form, ben)).toHaveText("235")
  await expect(form.getByText(/Tied for the lead/)).toHaveCount(0)
  await expect(form.getByText(`Calculated: ${ben} wins.`)).toBeVisible()

  await form.getByRole("button", { name: "Save play" }).click()
  await expect(form.getByText("Play saved")).toBeVisible()
  await form.getByRole("button", { name: "Done" }).click()

  // Reopen: the saved entries come back, Cy's blank round 2 still blank.
  const saved = page.locator(".recent-play-detail", { hasText: ana })
  await expect(saved.locator(".history-player", { hasText: ben })).toContainText("235")
  await saved.getByRole("button", { name: "Edit" }).click()
  const edit = sheet(page)
  await expect(cell(edit, "Round 1 · Number cards", ana)).toHaveAccessibleName(`Round 1 · Number cards, ${ana}: 28`)
  await expect(cell(edit, "Round 2 · Number cards", cy)).toHaveAccessibleName(`Round 2 · Number cards, ${cy}: empty`)
  await expect(computed(edit, `Round 2 score, ${cy}: not finished`)).toBeVisible()
  await edit.getByRole("button", { name: "Cancel" }).click()

  // Log again from Plays keeps the players and starts a clean sheet.
  await page.goto("/plays")
  await page.getByRole("button", { name: `Log again: ${names[FLIP_7]}` }).first().click()
  const rematch = sheet(page)
  await rematch.getByRole("button", { name: "Use scoresheet" }).click()
  await expect(cell(rematch, "Round 1 · Number cards", ana)).toHaveAccessibleName(`Round 1 · Number cards, ${ana}: empty`)
  await expect(cell(rematch, "Round 1 · Bust", ben)).toHaveAttribute("aria-pressed", "false")
  await expect(cell(rematch, "Round 2 · Number cards", ana)).toHaveCount(0)
})

test("Hot Streak: the $10 start, a loss you can't cover, and a play saved offline that syncs once", async ({ page, context }) => {
  await signIn(page)
  const stamp = Date.now().toString(36)
  const [ana, ben] = [`Ana ${stamp}`, `Ben ${stamp}`]
  await openOwned(page, HOT_STREAK)
  await page.getByRole("button", { name: "Log a play" }).click()
  const form = await startSheet(page, [ana, ben])
  await expect(computed(form, `Start, ${ana}: 10`)).toBeVisible()

  // +3, −3, +7 on the $10 start leaves $17.
  await enter(page, "Cash change · round 1", ana, "3")
  await enter(page, "Cash change · round 2", ana, "-3")
  await enter(page, "Cash change · round 3", ana, "7")
  await expect(total(form, ana)).toHaveText("17")

  // Ben is down to $3; a loss of 5 is refused, the 3 actually paid is accepted.
  await enter(page, "Cash change · round 1", ben, "-7")
  await enter(page, "Cash change · round 2", ben, "-5")
  const problem = form.getByRole("alert").filter({ hasText: "can't go below 0" })
  await expect(problem).toContainText(`${ben}: Round 2 takes the total below 0.`)
  await capture(page, "hotstreak-floor", "light")
  await capture(page, "hotstreak-floor", "dark")
  await form.getByRole("button", { name: "Save play" }).click()
  await expect(form.getByText("Play saved")).toHaveCount(0)
  await enter(page, "Cash change · round 2", ben, "-3")
  await expect(problem).toHaveCount(0)
  // Race three: a doubled −3 and an ordinary +2 cost 4, but Ben has nothing left: enter 0.
  await enter(page, "Cash change · round 3", ben, "0")
  await expect(total(form, ben)).toHaveText("0")
  await expect(form.getByText(`Calculated: ${ana} wins.`)).toBeVisible()

  // The connection drops before Save: it waits on the device and syncs once.
  const posts: number[] = []
  page.on("response", (response) => {
    if (response.request().method() === "POST" && new URL(response.url()).pathname === "/plays") posts.push(response.status())
  })
  await context.setOffline(true)
  await form.getByRole("button", { name: "Save play" }).click()
  await expect(form.getByText("Saved on this device")).toBeVisible()
  await form.getByRole("button", { name: "Done" }).click()
  expect(posts).toEqual([])
  await context.setOffline(false)
  await expect.poll(() => posts.length).toBe(1)
  expect(posts[0]).toBe(201)

  await openOwned(page, HOT_STREAK)
  const saved = page.locator(".recent-play-detail", { hasText: ana })
  await expect(saved).toHaveCount(1)
  await expect(saved.locator(".history-player", { hasText: ana })).toContainText("17")
  await expect(saved.locator(".history-player", { hasText: ana })).toContainText("Won")
})

test("Hot Streak: Next goes to the next player, keeps them in view, then starts the next round", async ({ page }) => {
  await signIn(page)
  const stamp = Date.now().toString(36)
  const players = ["Al", "Bo", "Cy", "Di", "Ed", "Flo"].map((name) => `${name} ${stamp}`)
  await openOwned(page, HOT_STREAK)
  await page.getByRole("button", { name: "Log a play" }).click()
  const form = await startSheet(page, players)

  await cell(form, "Cash change · round 1", players[0]).click()
  for (const [index, player] of players.entries()) {
    await expect(keypad(page)).toContainText(`Cash change · round 1 for ${player}`)
    // The whole cell sits between the pinned labels and the table's right edge.
    await expect.poll(() => cell(form, "Cash change · round 1", player).evaluate((element) => {
      const box = element.getBoundingClientRect()
      const grid = element.closest(".scoresheet-scroll")!.getBoundingClientRect()
      const label = element.closest("tr")!.querySelector(".scoresheet-category")!.getBoundingClientRect()
      return box.left >= label.right - 1 && box.right <= grid.right + 1
    })).toBe(true)
    await keypad(page).getByRole("button", { name: String(index + 1), exact: true }).click()
    if (index === players.length - 1) await page.screenshot({ path: test.info().outputPath("last-player.png") })
    await keypad(page).getByRole("button", { name: "Next", exact: true }).click()
  }
  await expect(keypad(page)).toContainText(`Cash change · round 2 for ${players[0]}`)
  await expect(cell(form, "Cash change · round 2", players[0])).toBeInViewport({ ratio: 1 })
  await page.waitForTimeout(500)
  await page.screenshot({ path: test.info().outputPath("next-round.png") })
  await keypad(page).getByRole("button", { name: "Done", exact: true }).click()
  await expect(total(form, players[5])).toHaveText("16")
})

test("Skull King from a borrowed copy: bids against cards dealt, the working per round, and the shelf untouched", async ({ page }) => {
  await page.route(/\/collection\/search\?/, async (route) => {
    await route.fulfill({
      json: [{ bgg_id: SKULL_KING, name: names[SKULL_KING], year_published: 2013, owned: false, wishlisted: false }],
    })
  })
  await signIn(page)
  const stamp = Date.now().toString(36)
  const [ana, ben] = [`Ana ${stamp}`, `Ben ${stamp}`]

  await page.goto("/plays")
  await page.getByRole("button", { name: "Log play" }).click()
  await page.getByLabel("Game title").fill("Skull")
  await page.getByRole("button", { name: /Search BoardGameGeek for/ }).click()
  await page.getByRole("button", { name: new RegExp(`^Log a play: ${escape(names[SKULL_KING])}`) }).click()
  const form = await startSheet(page, [ana, ben])

  // Round 1 deals one card.
  await enter(page, "Round 1 · Bid", ana, "1")
  await enter(page, "Round 1 · Tricks won", ana, "1")
  await expect(computed(form, `Round 1 score, ${ana}: 20`)).toBeVisible()
  await enter(page, "Round 1 · Bid", ben, "0")
  await enter(page, "Round 1 · Tricks won", ben, "1")
  await expect(computed(form, `Round 1 score, ${ben}: -10`)).toBeVisible()

  // Round 2 deals two cards, so a bid of 3 is refused.
  await enter(page, "Round 2 · Bid", ben, "3")
  await expect(form.getByRole("alert").filter({ hasText: "Round 2 deals 2 cards, so bid can't be 3." })).toBeVisible()
  await enter(page, "Round 2 · Bid", ben, "1")
  await enter(page, "Round 2 · Tricks won", ben, "1")
  await enter(page, "Round 2 · Bid", ana, "0")
  await enter(page, "Round 2 · Tricks won", ana, "0")
  await expect(computed(form, `Round 2 score, ${ana}: 20`)).toBeVisible()

  // Exact two with a 20 bonus gives 60; two bid, three taken loses 10 and the bonus.
  await enter(page, "Round 3 · Bid", ana, "2")
  await enter(page, "Round 3 · Tricks won", ana, "2")
  await enter(page, "Round 3 · Bonus", ana, "20")
  await expect(computed(form, `Round 3 score, ${ana}: 60`)).toBeVisible()
  await enter(page, "Round 3 · Bid", ben, "2")
  await enter(page, "Round 3 · Tricks won", ben, "3")
  await enter(page, "Round 3 · Bonus", ben, "20")
  await expect(computed(form, `Round 3 score, ${ben}: -10`)).toBeVisible()
  await expect(computed(form, `Round 4 score, ${ana}: not finished`)).toBeVisible()
  await expect(total(form, ana)).toHaveText("100")
  await expect(total(form, ben)).toHaveText("0")
  await cell(form, "Round 3 · Bonus", ben).scrollIntoViewIfNeeded()
  await capture(page, "skullking-working", "light")
  await capture(page, "skullking-working", "dark")

  await form.getByRole("button", { name: "Save play" }).click()
  await expect(form.getByText("Play saved")).toBeVisible()
  await expect(form.getByRole("button", { name: "Add to Owned" })).toBeVisible()
  await form.getByRole("button", { name: "Done" }).click()

  // The play is saved against the borrowed game; the shelf is unchanged.
  await expect(page.locator(".plays-card", { hasText: names[SKULL_KING] }).first()).toContainText("Not owned")
  await page.goto("/collection")
  await expect(page.getByRole("heading", { name: "Shelf" })).toBeVisible()
  await expect(page.getByText(names[SKULL_KING])).toHaveCount(0)
})
