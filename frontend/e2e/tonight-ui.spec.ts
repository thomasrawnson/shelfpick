import { expect, test, type Page } from "@playwright/test"

import { ANALYTICS_ANSWERED, logIn } from "./support"
import { contrast, paint, surfaceBehind } from "./colour"
import { GAMES, settingsCollisions, mockShelf } from "./ui-fixtures"

// SP-UI-03: the Tonight screen at 390x844, light and dark, against the real local backend with the
// shelf and the account profile mocked so the screen starts with no player count chosen.
const STAGE = process.env.SP_UI_03_STAGE ?? "after"
const SHOTS = `../docs/screenshots/sp-ui-03/${STAGE}`
const AUTH_STATE = "test-results/.tonight-ui-auth.json"
test.use({ storageState: AUTH_STATE, viewport: { width: 390, height: 844 } })

test.beforeAll(async ({ browser }, testInfo) => {
  if (testInfo.project.name !== "iPhone 15") return
  const context = await browser.newContext({ storageState: ANALYTICS_ANSWERED })
  const page = await context.newPage()
  await logIn(page, "local-free@shelfpick.app")
  await expect(page).toHaveURL(/\/tonight/)
  await context.storageState({ path: AUTH_STATE })
  await context.close()
})

test.beforeEach(({ browserName }, testInfo) => { test.skip(browserName !== "webkit" || testInfo.project.name !== "iPhone 15") })

async function mockTonight(page: Page) {
  await mockShelf(page)
  await page.route(/\/picker\/options/, (route) => route.fulfill({ json: { categories: [], mechanics: [] } }))
  await page.route(/\/picker\/preview/, route => {
    const query = new URL(route.request().url()).searchParams
    const time = Number(query.get("max_play_time"))
    const eligible = GAMES.filter(game => !time || game.max_play_time <= time)
    return route.fulfill({ json: {
      count: eligible.length,
      covers: eligible.slice(0, 3).map(game => ({ name: game.name, url: game.thumbnail_url })),
    } })
  })
  // No saved group size, so Tonight starts with nothing chosen; a gold avatar shows the neutral fill.
  await page.route(/\/auth\/me$/, async (route) => {
    const response = await route.fetch()
    return route.fulfill({
      response,
      json: { ...(await response.json()), preferred_player_count: null, avatar_key: "gold", player_name: "Tom Wales" },
    })
  })
}

test("Tonight previews matches without starting a pick", async ({ page }) => {
  const sessions: string[] = []
  page.on("request", request => {
    if (new URL(request.url()).pathname === "/picker") sessions.push(request.url())
  })
  await openTonight(page, "dark")
  await page.getByRole("button", { name: "3 players" }).click()
  const time = page.getByRole("group", { name: /Maximum playing time/ })
  await time.getByRole("button", { name: "≤ 60" }).click()
  await expect(page.locator(".tonight-preview")).toContainText("4 games fit")
  await expect(page.locator(".tonight-box")).toHaveCount(3)
  await time.getByRole("button", { name: "≤ 30" }).click()
  await expect(page.locator(".tonight-preview")).toContainText("1 game fits")
  await time.getByRole("button", { name: "≤ 15" }).click()
  await expect(page.locator(".tonight-preview")).toContainText("No games fit")
  await expect(page.locator(".tonight-box")).toHaveCount(0)
  expect(sessions).toEqual([])
})

for (const scheme of ["light", "dark"] as const) {
  test(`Screenshots: Tonight ${STAGE} (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" })
    await mockTonight(page)
    await page.goto("/tonight")
    await expect(page.getByRole("heading", { name: "What should we play?" })).toBeVisible()
    await expect(page.getByText("Recently played")).toBeVisible()
    await page.waitForTimeout(400)
    await page.screenshot({ path: `${SHOTS}/tonight-empty-${scheme}.png` })
    await page.getByRole("button", { name: "3 players" }).click()
    await page.getByRole("button", { name: "Medium" }).click()
    await page.waitForTimeout(200)
    await page.screenshot({ path: `${SHOTS}/tonight-selected-${scheme}.png` })
  })
}


async function openTonight(page: Page, scheme: "light" | "dark") {
  await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" })
  await mockTonight(page)
  await page.goto("/tonight")
  await expect(page.getByRole("heading", { name: "What should we play?" })).toBeVisible()
}

for (const scheme of ["light", "dark"] as const) {
  test.describe(`Tonight (${scheme})`, () => {
    test("Find a game tells screen readers why it is off, and the reason goes once a count is chosen", async ({ page }) => {
      await openTonight(page, scheme)
      const find = page.getByRole("button", { name: "Find a game" })
      const hint = page.getByText("Choose how many are playing")
      await expect(find).toBeDisabled()
      await expect(find).toHaveAccessibleDescription("Choose how many are playing")
      await expect(hint).toHaveClass("sr-only")

      await page.getByRole("button", { name: "3 players" }).click()
      await expect(find).toBeEnabled()
      await expect(hint).toHaveCount(0)
      await expect(find).not.toHaveAttribute("aria-describedby", /.+/)
    })

    test("the chosen count and complexity expose their pressed state and a bold filled selection", async ({ page }) => {
      await openTonight(page, scheme)
      const three = page.getByRole("button", { name: "3 players" })
      const medium = page.getByRole("button", { name: "Medium" })
      await expect(three).toHaveAttribute("aria-pressed", "false")
      await three.click()
      await medium.click()
      for (const chosen of [three, medium]) {
        await expect(chosen).toHaveAttribute("aria-pressed", "true")
      }
      // Only one of each is chosen.
      await expect(page.getByRole("button", { name: "2 players" })).toHaveAttribute("aria-pressed", "false")
      await expect(page.getByRole("group", { name: "Complexity" }).getByRole("button", { name: "Any" })).toHaveAttribute("aria-pressed", "false")
      for (const chosen of [three, medium]) {
        await expect(chosen).toHaveCSS("font-weight", "700")
        await expect(chosen).toHaveCSS("background-color", /^rgb\(/)
      }
      await expect(page.getByRole("button", { name: "2 players" })).toHaveCSS("background-color", "rgba(0, 0, 0, 0)")
    })

    test("exactly one filled primary button beside Group vote at phone width", async ({ page }) => {
      await openTonight(page, scheme)
      await page.getByRole("button", { name: "3 players" }).click()
      await expect(page.locator(".tonight-screen .primary-button")).toHaveCount(1)
      await expect(page.locator(".tonight-screen .secondary-button, .tonight-screen .ghost-button")).toHaveCount(0)

      await expect(page.getByRole("button", { name: "Find a game" })).toBeEnabled()
      const brand = await page.evaluate(() => {
        const probe = document.createElement("i")
        probe.style.backgroundColor = "var(--color-brand-primary)"
        document.body.append(probe)
        const value = getComputedStyle(probe).backgroundColor
        probe.remove()
        return value
      })
      // The fill follows the enabled state through a short transition, so read it until it settles.
      await expect.poll(async () => {
        const [r, g, b, a] = await paint(page, ".tonight-screen .primary-button", "backgroundColor")
        return a === 1 ? `rgb(${r}, ${g}, ${b})` : "transparent"
      }).toBe(brand)

      const vote = page.getByRole("button", { name: "Start a group vote" })
      await expect(vote).toBeVisible()
      await expect(vote).toHaveText("Group vote")
      const findBox = (await page.getByRole("button", { name: "Find a game" }).boundingBox())!
      const voteBox = (await vote.boundingBox())!
      expect(voteBox.y).toBeCloseTo(findBox.y, 0)
      expect(voteBox.x).toBeGreaterThanOrEqual(findBox.x + findBox.width)
      expect(voteBox.height).toBeGreaterThanOrEqual(44)
    })

    test("controls on Tonight meet WCAG AA", async ({ page }, testInfo) => {
      await openTonight(page, scheme)
      const report: string[] = []
      await page.getByRole("button", { name: "3 players" }).click()
      await page.getByRole("button", { name: "Medium" }).click()

      // Accent (Forest) text and the label tones, against the surface each sits on.
      const checks: Array<[string, string, number]> = [
        [".tonight-choice.selected strong", "selected choice", 4.5],
        [".tonight-vote-card", "Start a group vote", 4.5],
        [".tonight-label", "section label", 4.5],
        [".tonight-group-head .text-action", "Pick players", 4.5],
        [".tonight-recent-name", "recent title", 4.5],
      ]
      for (const [selector, name, minimum] of checks) {
        const ratio = contrast(await paint(page, selector, "color"), await surfaceBehind(page, selector))
        report.push(`${name}: ${ratio.toFixed(2)}:1`)
        expect(ratio, `${name} contrast`).toBeGreaterThanOrEqual(minimum)
      }
      testInfo.annotations.push({ type: "contrast", description: `${scheme}: ${report.join("; ")}` })
    })

    test("Tonight opens directly at its heading without a Settings control", async ({ page }) => {
      await openTonight(page, scheme)
      await expect(page.getByRole("link", { name: "Settings", exact: true })).toHaveCount(0)
    })

    test("choice groups have consistent labels and the title stands alone", async ({ page }) => {
      await openTonight(page, scheme)
      await expect(page.getByText("Recently played")).toBeVisible()
      const styles = await page.evaluate(() => {
        const labels = ["Who is playing?", "Playing time (minutes)", "Complexity"]
        return labels.map((text) => {
          const element = [...document.querySelectorAll(".tonight-screen .tonight-label, .tonight-recent .tonight-label")]
            .find((candidate) => candidate.textContent?.trim() === text)!
          const style = getComputedStyle(element)
          return [style.fontFamily, style.fontSize, style.fontWeight, style.letterSpacing, style.textTransform, style.color, style.lineHeight].join(" | ")
        })
      })
      expect(new Set(styles).size).toBe(1)
      await expect(page.locator(".tonight-header")).toHaveText("What should we play?")
    })

    test("the right edge of Recently played fades", async ({ page }) => {
      await openTonight(page, scheme)
      await expect(page.getByText("Recently played")).toBeVisible()
      const mask = await page.locator(".tonight-recent-scroll").evaluate((element) => getComputedStyle(element).maskImage || getComputedStyle(element).webkitMaskImage)
      expect(mask).toContain("linear-gradient")
    })
  })
}

for (const scheme of ["light", "dark"] as const) {
  test(`${scheme}: Tonight uses only Lora (headline, game names) and Nunito Sans`, async ({ page }) => {
    await openTonight(page, scheme)
    await expect(page.getByText("Recently played")).toBeVisible()
    await page.evaluate(() => document.fonts.ready)

    // Every element on the screen that draws text, by the first family it asks for.
    const used = await page.locator(".tonight-screen").evaluate((screen) => [screen, ...screen.querySelectorAll("*")]
      .filter((element) => [...element.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && node.textContent!.trim()))
      .map((element) => getComputedStyle(element).fontFamily.split(",")[0].replaceAll('"', "").trim()))
    expect([...new Set(used)].sort()).toEqual(["Lora", "Nunito Sans"])

    const family = (selector: string) => page.locator(selector).first().evaluate((element) => getComputedStyle(element).fontFamily)
    for (const display of [".tonight-header h1", ".tonight-recent-name"]) expect(await family(display)).toMatch(/^"?Lora/)
    for (const ui of [".tonight-label", ".tonight-choice strong", ".tonight-actions .primary-button", ".tonight-group-head .text-action"]) {
      expect(await family(ui)).toMatch(/^"?Nunito Sans/)
    }
    expect(await page.evaluate(() => [...document.fonts].filter((face) => /Fraunces|DM Sans/.test(face.family)).length)).toBe(0)
    await page.screenshot({ path: `../docs/screenshots/sp-next/tonight-fonts-${scheme}.png` })
  })
}

// Native iOS Dynamic Type at the accessibility sizes: the same emulation dynamic-type.spec.ts uses.
for (const size of [{ name: "AX1", px: 28 }, { name: "AX3", px: 40 }, { name: "AX5", px: 53 }]) {
  test(`Tonight at ${size.name}: chips wrap two rows of three, no clipped or broken words, headline fits`, async ({ page }) => {
    await page.addInitScript((bodyPx) => {
      document.addEventListener("DOMContentLoaded", () => {
        document.documentElement.dataset.nativeIos = "true"
        const style = document.createElement("style")
        style.textContent = `:root[data-native-ios] { font-size: ${bodyPx}px !important; }`
        document.head.append(style)
      })
    }, size.px)
    await openTonight(page, "light")
    await expect(page.getByText("Recently played")).toBeVisible()
    await page.waitForTimeout(300)

    const grid = await page.locator(".tonight-count-grid").evaluate((element) => {
      const columns = getComputedStyle(element).gridTemplateColumns.split(" ").length
      const tops = new Set([...element.children].map((child) => Math.round(child.getBoundingClientRect().top)))
      return { columns, rows: tops.size }
    })
    expect(grid).toEqual({ columns: 3, rows: 2 })

    const problems = await page.evaluate(() => {
      const found: string[] = []
      const root = document.querySelector(".tonight-screen")!
      // Words split over two lines.
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
      while (walker.nextNode()) {
        const node = walker.currentNode as Text
        if (!node.parentElement?.checkVisibility({ visibilityProperty: true }) || node.parentElement.closest(".tonight-recent")) continue
        for (const match of node.data.matchAll(/[^\s\-–—/]+/g)) {
          const range = document.createRange()
          range.setStart(node, match.index!)
          range.setEnd(node, match.index! + match[0].length)
          const lines = new Set([...range.getClientRects()].filter((rect) => rect.width > 0).map((rect) => Math.round(rect.top)))
          if (lines.size > 1) found.push(`broken word: ${match[0]}`)
        }
      }
      // Text wider than its box (clipped), headline included.
      for (const element of root.querySelectorAll<HTMLElement>("h1, .tonight-label, .tonight-choice, .tonight-group-head .text-action, .tonight-vote-card, .primary-button")) {
        if (element.scrollWidth > element.clientWidth + 1) found.push(`clipped: ${element.tagName.toLowerCase()}.${element.className} "${element.textContent?.trim().slice(0, 24)}"`)
      }
      if (document.documentElement.scrollWidth > document.documentElement.clientWidth) found.push("horizontal overflow")
      const headline = document.querySelector(".tonight-header h1")!.getBoundingClientRect()
      if (headline.right > document.documentElement.clientWidth) found.push("headline past the screen edge")
      return found
    })
    expect(problems).toEqual([])
    expect(await settingsCollisions(page)).toEqual([])
    await page.screenshot({ path: `${SHOTS}/tonight-${size.name}.png` })
  })
}
