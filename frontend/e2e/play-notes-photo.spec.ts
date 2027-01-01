import { execFileSync } from "node:child_process"
import path from "node:path"

import { expect, test, type Page } from "@playwright/test"

import { BACKEND_DIR, LOCAL_PASSWORD, backendEnv, backendPython, logIn } from "./support"

// Notes, the on-phone photo and the clock-by-clock Take Time sheet. Real local backend with the built-in sheets
// seeded. The photo part tells the page it is a phone app, so the browser's own file storage stands in for the phone's.
const NAME = "[Local Dev] Take Time"

test.use({ viewport: { width: 390, height: 844 } })

test.beforeAll(() => {
  execFileSync(backendPython(), [path.join(BACKEND_DIR, "../frontend/e2e/scoresheet_games.py")], {
    cwd: BACKEND_DIR,
    env: { ...backendEnv(), PYTHONPATH: BACKEND_DIR },
    encoding: "utf8",
  })
})

// eslint-disable-next-line no-empty-pattern
test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "iPhone 15", "one phone-size project is enough")
})

const sheet = (page: Page) => page.getByRole("dialog")

async function openGame(page: Page, phoneApp: boolean) {
  await logIn(page, "local-free@shelfpick.app", LOCAL_PASSWORD)
  await expect(page).not.toHaveURL(/\/login/)
  await page.goto("/collection")
  await expect(page.getByText(NAME).first()).toBeVisible()
  if (phoneApp) await beAPhoneApp(page)
  await page.getByText(NAME).first().click()
  await page.getByRole("button", { name: "Log a play" }).click()
  await expect(sheet(page).getByLabel("Add player")).toBeVisible()
}

async function beAPhoneApp(page: Page) {
  await page.evaluate(() => {
    const native = (window as unknown as { Capacitor: { isNativePlatform: () => boolean } }).Capacitor
    native.isNativePlatform = () => true
  })
}

async function picture(page: Page, colour: string) {
  const url = await page.evaluate((fill) => {
    const canvas = document.createElement("canvas")
    canvas.width = 2400
    canvas.height = 1800
    const context = canvas.getContext("2d")!
    context.fillStyle = fill
    context.fillRect(0, 0, 2400, 1800)
    return canvas.toDataURL("image/png")
  }, colour)
  return { name: "table.png", mimeType: "image/png", buffer: Buffer.from(url.split(",")[1], "base64") }
}

async function fillCell(page: Page, label: string, digits: string) {
  await sheet(page).getByRole("button", { name: `${label}, Team: empty` }).click()
  const keypad = sheet(page).locator(".math-keyboard")
  for (const digit of digits) await keypad.getByRole("button", { name: digit, exact: true }).click()
  await keypad.getByRole("button", { name: "Done", exact: true }).click()
}

test("the website offers notes but no photo", async ({ page }) => {
  await openGame(page, false)
  await expect(sheet(page).getByLabel("Notes")).toBeVisible()
  await expect(sheet(page).getByRole("button", { name: "Add photo" })).toHaveCount(0)
})

test("log Take Time clock by clock with notes and a photo, then change and remove them", async ({ page }) => {
  await openGame(page, true)
  for (const name of ["Ana", "Ben"]) {
    await sheet(page).getByLabel("Add player").pressSequentially(name, { delay: 20 })
    await sheet(page).getByLabel("Add player").press("Enter")
    await expect(sheet(page).getByLabel(`Score for ${name}`)).toBeVisible()
  }

  await sheet(page).getByRole("button", { name: "Use scoresheet" }).click()
  await fillCell(page, "Round 1 · Clock", "7")
  await sheet(page).getByRole("button", { name: "Round 1 · Passed, Team" }).click()
  await fillCell(page, "Round 1 · Tries", "3")
  // One tap adds the whole next clock.
  await sheet(page).getByRole("button", { name: "Add round" }).click()
  await fillCell(page, "Round 2 · Clock", "8")
  await fillCell(page, "Round 2 · Tries", "2")
  await expect(sheet(page).getByText("Team score 1", { exact: true })).toBeVisible()
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/clocks.png` })
  await sheet(page).getByRole("radio", { name: "Lost" }).check()

  const notes = `First line ${Date.now()}.\nSecond line.`
  await sheet(page).getByLabel("Notes").fill(notes)
  await sheet(page).getByLabel("Photo of this play").setInputFiles(await picture(page, "#2f6b4f"))
  await expect(sheet(page).getByAltText("Your photo of this play")).toBeVisible()
  await sheet(page).getByRole("button", { name: "Change photo" }).scrollIntoViewIfNeeded()
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/form.png` })

  const sent = page.waitForRequest((request) => request.method() === "POST" && /\/plays$/.test(request.url()))
  await sheet(page).getByRole("button", { name: "Save play" }).click()
  const body = (await sent).postData() ?? ""
  expect(JSON.parse(body).notes).toBe(notes)
  expect(JSON.parse(body).participants[0].score_breakdown).toEqual({ clock_number: [7, 8], passed: [true, false], tries: [3, 2] })
  // The photo never leaves the phone.
  expect(body).not.toContain("data:image")
  await expect(sheet(page).getByText("Play saved")).toBeVisible()
  await sheet(page).getByRole("button", { name: "Done" }).click()

  const play = page.locator(".recent-play-detail", { hasText: notes.split("\n")[0] })
  const shown = play.getByAltText(/Your photo of/)
  await expect(shown).toBeVisible()
  expect(await shown.evaluate((image: HTMLImageElement) => [image.naturalWidth, image.naturalHeight])).toEqual([1600, 1200])
  await shown.scrollIntoViewIfNeeded()
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/history.png` })

  await play.getByRole("button", { name: "Edit", exact: true }).click()
  await expect(sheet(page).getByLabel("Notes")).toHaveValue(notes)
  await expect(sheet(page).getByAltText("Your photo of this play")).toBeVisible()
  await sheet(page).getByRole("button", { name: "Remove photo" }).click()
  const changed = `Changed ${Date.now()}`
  await sheet(page).getByLabel("Notes").fill(changed)
  await sheet(page).getByRole("button", { name: "Save changes" }).click()
  await expect(sheet(page)).toHaveCount(0)
  const edited = page.locator(".recent-play-detail", { hasText: changed })
  await expect(edited).toBeVisible()
  await expect(edited.getByAltText(/Your photo of/)).toHaveCount(0)
})
