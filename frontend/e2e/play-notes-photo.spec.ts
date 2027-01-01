import { execFileSync } from "node:child_process"
import path from "node:path"

import { expect, test, type Page } from "@playwright/test"

import { BACKEND_DIR, LOCAL_PASSWORD, backendEnv, backendPython, logIn } from "./support"

// Notes, the on-phone photo and the Take Time chapter grid. Real local backend with the built-in sheets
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

// Once for a tick, twice for a cross.
async function mark(page: Page, chapter: number, clock: number, state: "passed" | "not passed") {
  const box = sheet(page).getByRole("button", { name: `Chapter ${chapter}, Clock ${clock}:` })
  await box.click()
  if (state === "not passed") await box.click()
  await expect(box).toHaveAccessibleName(`Chapter ${chapter}, Clock ${clock}: ${state}`)
}

test("the website offers notes but no photo", async ({ page }) => {
  await openGame(page, false)
  await expect(sheet(page).getByLabel("Notes")).toBeVisible()
  await expect(sheet(page).getByRole("button", { name: "Add photo" })).toHaveCount(0)
})

test("log Take Time on its chapter grid with notes and a photo, then change and remove them", async ({ page }) => {
  await openGame(page, true)
  for (const name of ["Ana", "Ben"]) {
    await sheet(page).getByLabel("Add player").pressSequentially(name, { delay: 20 })
    await sheet(page).getByLabel("Add player").press("Enter")
    await expect(sheet(page).getByLabel(`Score for ${name}`)).toBeVisible()
  }

  await sheet(page).getByRole("button", { name: "Use scoresheet" }).click()
  for (const clock of [1, 2, 3, 4]) await mark(page, 1, clock, "passed")
  await mark(page, 2, 1, "passed")
  await mark(page, 2, 2, "passed")
  await mark(page, 2, 3, "not passed")
  await mark(page, 2, 4, "passed")
  await expect(sheet(page).getByText("Next up: Chapter 3, Clock 1")).toBeVisible()
  await expect(sheet(page).getByText("Team score 7", { exact: true })).toBeVisible()
  await sheet(page).getByRole("region", { name: "Take Time scoresheet" }).scrollIntoViewIfNeeded()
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
  const blanks = Array(8).fill(null)
  expect(JSON.parse(body).participants[0].score_breakdown).toEqual({
    clock_1: [true, true, ...blanks], clock_2: [true, true, ...blanks], clock_3: [true, false, ...blanks], clock_4: [true, true, ...blanks],
  })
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

  // The next play starts from where this one stopped.
  await page.getByRole("button", { name: "Log a play" }).click()
  await sheet(page).getByRole("button", { name: "Use scoresheet" }).click()
  await expect(sheet(page).getByText("Next up: Chapter 3, Clock 1")).toBeVisible()
  await expect(sheet(page).getByRole("button", { name: "Chapter 1, Clock 4: passed in an earlier play" })).toBeVisible()
  await mark(page, 3, 1, "passed")
  await expect(sheet(page).getByText("Next up: Chapter 3, Clock 2")).toBeVisible()
  await expect(sheet(page).getByText("Team score 1", { exact: true })).toBeVisible()
  await sheet(page).getByText("Next up").scrollIntoViewIfNeeded()
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/next.png` })
})
