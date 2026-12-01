import AxeBuilder from "@axe-core/playwright"
import { expect, test, type Page } from "@playwright/test"

import { API_ORIGIN, disposableEmail, logInToOnboarding, runLocalAccounts } from "./support"

// The pages opened from sign-up and password reset emails. They send people back to the app;
// web sign-in stays as a quiet link.
const CONFIRM_VERIFICATION = `${API_ORIGIN}/auth/verification/confirm`
const RETURN_TO_APP = "Open ShelfPick on your phone and sign in."
const webLink = (page: Page) => page.getByRole("link", { name: "Using ShelfPick on the web? Log in" })

async function reply(page: Page, url: string, status: number, json: object) {
  await page.route(url, (route) => route.fulfill({ status, json, headers: { "access-control-allow-origin": "*" } }))
}

async function expectUsableInBothThemes(page: Page, label: string) {
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme })
    await expect(page.locator("html")).toHaveAttribute("data-theme", colorScheme)
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze()
    expect(results.violations.map((violation) => violation.id), `${label} ${colorScheme}: axe`).toEqual([])
    expect(await page.locator(".phone").evaluate((el) => el.scrollWidth - el.clientWidth), `${label} ${colorScheme}: overflow`).toBeLessThanOrEqual(0)
    await expect(webLink(page)).toBeInViewport({ ratio: 1 })
    expect((await webLink(page).boundingBox())!.height, `${label} ${colorScheme}: touch target`).toBeGreaterThanOrEqual(44)
  }
}

test("a real sign-up link verifies the account and sends the person back to the app", async ({ page }, testInfo) => {
  const email = disposableEmail(testInfo.project.name)
  const password = `E2e disposable ${Date.now()}`
  runLocalAccounts("reset-rate-limits")
  const registration = await page.request.post(`${API_ORIGIN}/auth/register`, {
    data: { email, display_name: "E2E Disposable", password, age_13_or_over: true },
  })
  expect(registration.status()).toBe(201)
  const token = runLocalAccounts("verification-token", email)

  // The Vite dev server's StrictMode confirms twice and the token works once, so both calls
  // get the real backend's first answer. A production build confirms once.
  let confirmation: ReturnType<Parameters<Parameters<Page["route"]>[1]>[0]["fetch"]> | undefined
  await page.route(CONFIRM_VERIFICATION, async (route) => {
    confirmation ??= route.fetch()
    await route.fulfill({ response: await confirmation })
  })
  await page.goto(`/verify-email?token=${token}`)
  await expect(page.getByRole("heading", { name: "Email verified" })).toBeVisible()
  await expect(page.getByRole("status")).toHaveText(RETURN_TO_APP)
  await expect(page.getByRole("button")).toHaveCount(0)
  await expect(page).toHaveURL(/\/verify-email/)
  await expectUsableInBothThemes(page, "Verified")

  await webLink(page).click()
  await expect(page).toHaveURL(/\/login$/)
  await logInToOnboarding(page, email, password)
})

test("a bad or missing token explains what to do in the app or on the web", async ({ page }) => {
  for (const path of ["/verify-email?token=not-a-real-verification-token-0000000000", "/verify-email"]) {
    await page.goto(path)
    await expect(page.getByRole("alert")).toHaveText("This verification link is invalid, expired or already used.")
    await expect(page.getByText(`Already verified? ${RETURN_TO_APP}`)).toBeVisible()
    await expect(page.getByText("Need a new link? In ShelfPick, choose Register and sign up again with the same email address. Your original password still applies.")).toBeVisible()
    await expectUsableInBothThemes(page, path)
  }
})

test("a connection failure asks the person to open the link again", async ({ page }) => {
  await page.route(CONFIRM_VERIFICATION, (route) => route.abort())
  await page.goto("/verify-email?token=any-token")
  await expect(page.getByRole("alert")).toHaveText("Couldn't connect to ShelfPick. Check your connection and try again.")
  await expect(page.getByText("Open the link in your email again to retry.")).toBeVisible()
  await expect(page.getByText(RETURN_TO_APP)).toHaveCount(0)
  await expectUsableInBothThemes(page, "Failed")
})

test.describe("a browser that has never answered the analytics question", () => {
  test.use({ storageState: { cookies: [], origins: [] } })

  test("sees each email page at once, sends nothing, and is asked on web sign-in", async ({ page }) => {
    const analytics: string[] = []
    await page.route(/posthog\.com/, (route) => { analytics.push(route.request().url()); return route.abort() })
    await reply(page, CONFIRM_VERIFICATION, 200, { message: "Email verified" })
    const question = page.getByRole("dialog", { name: "Help improve ShelfPick?" })

    await page.goto("/reset-password?token=any-token")
    await expect(page.getByLabel("New password")).toBeVisible()
    await expect(question).toHaveCount(0)

    await page.goto("/verify-email?token=any-token")
    await expect(page.getByRole("heading", { name: "Email verified" })).toBeVisible()
    await expect(question).toHaveCount(0)
    expect(await page.evaluate(() => Object.keys(localStorage).filter((key) => key.includes("analytics") || key.startsWith("ph_") || key.includes("posthog")))).toEqual([])
    expect(analytics).toEqual([])

    await webLink(page).click()
    await expect(page).toHaveURL(/\/login$/)
    await expect(question).toBeVisible()
  })
})

test("a finished password reset sends the person back to the app", async ({ page }) => {
  await reply(page, `${API_ORIGIN}/auth/password-reset/confirm`, 200, { message: "Password updated" })
  await page.goto("/reset-password?token=any-token")
  await page.getByLabel("New password").fill("A new local password 1")
  await page.getByRole("button", { name: "Update password" }).click()
  await expect(page.getByRole("heading", { name: "Password updated" })).toBeVisible()
  await expect(page.getByRole("status")).toHaveText("Open ShelfPick on your phone and sign in with your new password.")
  await expectUsableInBothThemes(page, "Password updated")
  await webLink(page).click()
  await expect(page).toHaveURL(/\/login$/)
})
