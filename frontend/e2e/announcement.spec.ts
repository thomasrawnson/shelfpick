import AxeBuilder from "@axe-core/playwright"
import { expect, test, type Page } from "@playwright/test"

import { logIn } from "./support"

// The message card on Tonight. The message file is mocked; everything else is the real local backend.
// Reduced motion skips the screen's fade-in, which would otherwise dim the colours the contrast check reads.
test.use({ contextOptions: { reducedMotion: "reduce" } })

const news = {
  id: "e2e-news", kind: "news", title: "20 new scoresheets",
  message: "Score more of your shelf, with totals added up for you.",
  link: { label: "See your stats", path: "/stats" },
}

async function send(page: Page, message: unknown) {
  await page.unroute("**/announcement.json")
  await page.route("**/announcement.json", route => route.fulfill({ json: message }))
}

const heading = (page: Page) => page.getByRole("heading", { name: "What should we play?" })
const card = (page: Page) => page.locator(".announcement-card")

test("a message shows until dismissed, and the next one shows again", async ({ page }) => {
  await send(page, news)
  await logIn(page, "local-free@shelfpick.app")
  await expect(card(page).getByRole("heading", { name: news.title })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
  const { violations } = await new AxeBuilder({ page }).include(".announcement-card").analyze()
  expect(violations).toEqual([])
  await page.screenshot({ path: test.info().outputPath("news.png") })
  await page.emulateMedia({ colorScheme: "dark" })
  expect((await new AxeBuilder({ page }).include(".announcement-card").analyze()).violations).toEqual([])
  await page.screenshot({ path: test.info().outputPath("news-dark.png") })

  await card(page).getByRole("button", { name: "Dismiss message" }).click()
  await expect(card(page)).toHaveCount(0)
  const loaded = page.waitForResponse("**/announcement.json")
  await page.reload()
  await loaded
  await expect(heading(page)).toBeVisible()
  await expect(card(page)).toHaveCount(0)

  await send(page, { id: "e2e-service", kind: "service", title: "Sync is running slowly", message: "Your plays are safe on this phone. We’re working on a fix." })
  await page.reload()
  await expect(card(page)).toContainText("Sync is running slowly")
  await expect(card(page).locator(".announcement-icon")).toBeVisible()
  await page.screenshot({ path: test.info().outputPath("service.png") })
})

test("the link opens its screen and clears the message", async ({ page }) => {
  await send(page, news)
  await logIn(page, "local-free@shelfpick.app")
  await card(page).getByRole("link", { name: "See your stats" }).click()
  await expect(page).toHaveURL(/\/stats/)
  await page.goto("/tonight")
  await expect(heading(page)).toBeVisible()
  await expect(card(page)).toHaveCount(0)
})

test("large text keeps the message readable", async ({ page }) => {
  await send(page, news)
  await logIn(page, "local-free@shelfpick.app")
  await expect(card(page)).toBeVisible()
  await page.addStyleTag({ content: ":root { font-size: 40px !important; --text-support: .82rem; }" })
  expect(await card(page).evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(0)
  await page.screenshot({ path: test.info().outputPath("large-text.png") })
})

for (const [name, reply] of [
  ["an empty file", { json: null }],
  ["a missing file", { status: 404, body: "Not found" }],
  ["a page instead of the file", { contentType: "text/html", body: "<!doctype html>" }],
] as const) {
  test(`${name} leaves Tonight as it is`, async ({ page }) => {
    await page.route("**/announcement.json", route => route.fulfill(reply))
    const loaded = page.waitForResponse("**/announcement.json")
    await logIn(page, "local-free@shelfpick.app")
    await loaded
    await expect(heading(page)).toBeVisible()
    await expect(card(page)).toHaveCount(0)
  })
}
