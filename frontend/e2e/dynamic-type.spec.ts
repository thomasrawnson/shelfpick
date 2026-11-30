import { expect, test, type Page } from "@playwright/test"

import { logIn, logInToOnboarding, openAccountOptions } from "./support"

// iOS body text sizes for the accessibility Dynamic Type settings AX1, AX3
// and AX5 (accessibility-extra-extra-extra-large, the largest).
const ACCESSIBILITY_BODY_SIZES = [
  { name: "AX1", px: 28 },
  { name: "AX3", px: 40 },
  { name: "AX5", px: 53 },
]

// Emulates the native iOS path: main.tsx sets data-native-ios inside the
// Capacitor shell, and native-dynamic-type.css then sizes text from
// -apple-system-body. Desktop WebKit reports the macOS body size, so the
// root size is pinned to the iOS body size under test instead.
async function emulateNativeDynamicType(page: Page, bodyPx: number) {
  await page.addInitScript((size) => {
    document.addEventListener("DOMContentLoaded", () => {
      document.documentElement.dataset.nativeIos = "true"
      const style = document.createElement("style")
      style.dataset.e2e = "dynamic-type"
      style.textContent = `:root[data-native-ios] { font-size: ${size}px !important; }`
      document.head.append(style)
    })
  }, bodyPx)
}

// Returns every visible word (split on whitespace, hyphens and slashes) whose
// glyphs are laid out on more than one line, i.e. broken mid-word.
async function wordsBrokenAcrossLines(page: Page, rootSelector = "main"): Promise<string[]> {
  return page.evaluate((selector) => {
    const broken: string[] = []
    const root = document.querySelector(selector)
    if (!root) return broken
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
    while (walker.nextNode()) {
      const node = walker.currentNode as Text
      const parent = node.parentElement
      if (!parent || !parent.checkVisibility({ visibilityProperty: true })) continue
      const pattern = /[^\s\-–—/]+/g
      let match: RegExpExecArray | null
      while ((match = pattern.exec(node.data))) {
        const range = document.createRange()
        range.setStart(node, match.index)
        range.setEnd(node, match.index + match[0].length)
        const lines = new Set(
          [...range.getClientRects()]
            .filter((rect) => rect.width > 0 && rect.height > 0)
            .map((rect) => Math.round(rect.top)),
        )
        if (lines.size > 1) broken.push(match[0])
      }
    }
    return broken
  }, rootSelector)
}

async function expectWordsWhole(page: Page, label: string, rootSelector = "main") {
  expect.soft(await wordsBrokenAcrossLines(page, rootSelector), `${label}: words broken across lines`).toEqual([])
  const overflow = await page.evaluate(() =>
    document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect.soft(overflow, `${label}: horizontal overflow (px)`).toBeLessThanOrEqual(0)
}

for (const size of ACCESSIBILITY_BODY_SIZES) test.describe(`Native Dynamic Type at ${size.name}`, () => {
  test(`h) ${size.name}: sign-in, onboarding and Account options keep words whole`, async ({ page }) => {
    await emulateNativeDynamicType(page, size.px)
    await page.goto("/login")
    const heading = page.getByRole("heading", { name: "Welcome back" })
    await expect(heading).toBeVisible()
    // Guard: the emulation must actually drive the native rem-based sizes.
    const rootSize = await page.evaluate(() => getComputedStyle(document.documentElement).fontSize)
    expect(rootSize).toBe(`${size.px}px`)
    await expectWordsWhole(page, "Sign-in")

    await page.getByRole("button", { name: "Register" }).click()
    await expect(page.getByRole("heading", { name: "Create your account" })).toBeVisible()
    await expectWordsWhole(page, "Register")

    await logInToOnboarding(page)
    await expectWordsWhole(page, "Onboarding step 1")
    await page.getByRole("button", { name: "Get started" }).click()
    await expect(page.getByText("Step 2 of 4", { exact: true })).toBeVisible()
    await expectWordsWhole(page, "Onboarding step 2")
    await page.getByRole("button", { name: "Continue" }).click()
    await expect(page.getByText("Step 3 of 4", { exact: true })).toBeVisible()
    await expectWordsWhole(page, "Onboarding step 3")
    await page.getByRole("button", { name: "Continue" }).click()
    await expect(page.getByText("Step 4 of 4", { exact: true })).toBeVisible()
    await expectWordsWhole(page, "Onboarding step 4")

    await openAccountOptions(page)
    await expectWordsWhole(page, "Account options")
  })
})

// SP-YIR-01: every Year in Review slide keeps words whole at the AX sizes.
// The Year recap response is mocked; the story is portalled outside <main>.
const STORY_RECAP = {
  year: 2026, total_plays: 87, unique_games: 23, total_duration_minutes: 4310, duration_plays: 61,
  top_games: [
    { bgg_id: 1, name: "Clockwork Market", play_count: 14 },
    { bgg_id: 2, name: "Lantern Grove", play_count: 11 },
    { bgg_id: 3, name: "Harbour Council", play_count: 9 },
    { bgg_id: 4, name: "Tiny Orchard", play_count: 7 },
    { bgg_id: 5, name: "Night Courier", play_count: 5 },
  ],
  new_games_count: 9, new_games: [{ bgg_id: 4, name: "Tiny Orchard", play_count: 7 }],
  plays_by_month: [4, 5, 6, 7, 9, 8, 6, 5, 12, 11, 8, 6], busiest_month: 9,
  plays_by_weekday: [3, 4, 5, 6, 12, 40, 17], busiest_weekday: 6,
  longest_play: { bgg_id: 1, name: "Clockwork Market", duration_minutes: 195, played_on: "2026-03-14" },
  co_players: [{ name: "Ann", play_count: 41 }],
}

for (const size of ACCESSIBILITY_BODY_SIZES) test.describe(`Year in Review story at ${size.name}`, () => {
  test(`${size.name}: every slide keeps words whole and controls reachable`, async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "iPhone 15")
    await emulateNativeDynamicType(page, size.px)
    await page.route("**/insights/year-recap**", route => route.fulfill({ json: STORY_RECAP }))
    await logIn(page, "local-free@shelfpick.app")
    await expect(page).toHaveURL(/\/tonight/)
    await page.goto("/insights")
    await page.getByRole("tab", { name: "Recaps" }).or(page.getByRole("button", { name: "Recaps" })).first().click()
    await page.getByRole("button", { name: "View my year" }).click()
    const story = page.getByRole("dialog", { name: /Year in Review$/ })
    await expect(story).toBeVisible()
    for (let index = 0; index < 8; index += 1) {
      await expectWordsWhole(page, `Story slide ${index + 1}`, ".year-story")
      const next = story.getByRole("button", { name: "Next", exact: true })
      if (index < 7) {
        await expect(next).toBeInViewport()
        await next.click()
      }
    }
    await expect(story.getByRole("button", { name: "Share my year" })).toBeInViewport()
  })
})

// SP-UI-01: every tab keeps words whole and avoids sideways scrolling at the AX sizes.
import { GAMES, mockShelf } from "./ui-fixtures"

for (const size of ACCESSIBILITY_BODY_SIZES) test.describe(`Five tabs at ${size.name}`, () => {
  test(`${size.name}: Tonight, Shelf, Plays, Discover and Stats`, async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "iPhone 15")
    await emulateNativeDynamicType(page, size.px)
    await mockShelf(page)
    await logIn(page, "local-free@shelfpick.app")
    await expect(page).toHaveURL(/\/tonight/)
    const nav = page.getByRole("navigation", { name: "Primary" })
    for (const tab of ["Tonight", "Shelf", "Plays", "Discover", "Stats"]) {
      await nav.getByRole("button", { name: tab, exact: true }).click()
      await expect(nav.getByRole("button", { name: tab, exact: true })).toHaveAttribute("aria-current", "page")
      await page.waitForLoadState("networkidle")
      await expectWordsWhole(page, `${tab} at ${size.name}`, "main")
    }
  })
})

// SP-SETTINGS-01: Settings rows grow with the text instead of clipping it.
for (const size of ACCESSIBILITY_BODY_SIZES) test.describe(`Settings at ${size.name}`, () => {
  test(`${size.name}: Settings rows grow and keep words whole`, async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "iPhone 15")
    await emulateNativeDynamicType(page, size.px)
    await mockShelf(page)
    await logIn(page, "local-free@shelfpick.app")
    await expect(page).toHaveURL(/\/tonight/)
    await page.goto("/settings")
    await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible()
    await page.waitForLoadState("networkidle")
    await expectWordsWhole(page, `Settings at ${size.name}`, "main")
    const clipped = await page.locator(".settings-row, .settings-upsell, .settings-profile-link").evaluateAll((rows) => rows
      .filter((row) => row.scrollHeight > row.clientHeight + 1 || Array.from(row.querySelectorAll("span")).some((part) => {
        const box = part.getBoundingClientRect()
        const rowBox = row.getBoundingClientRect()
        return box.height > 0 && (box.top < rowBox.top - 1 || box.bottom > rowBox.bottom + 1)
      }))
      .map((row) => (row.textContent ?? "").trim()))
    expect.soft(clipped, `${size.name}: clipped Settings rows`).toEqual([])
  })
})

// SP-SCORE-01: the scoresheet grid and maths keyboard keep words whole at the AX sizes.
import { execFileSync } from "node:child_process"
import path from "node:path"

import { BACKEND_DIR, backendEnv, backendPython } from "./support"

for (const size of ACCESSIBILITY_BODY_SIZES) test.describe(`Scoresheet at ${size.name}`, () => {
  test(`${size.name}: grid and maths keyboard`, async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "iPhone 15")
    execFileSync(backendPython(), [path.join(BACKEND_DIR, "../frontend/e2e/scoresheet_games.py")], {
      cwd: BACKEND_DIR, env: { ...backendEnv(), PYTHONPATH: BACKEND_DIR }, encoding: "utf8",
    })
    await emulateNativeDynamicType(page, size.px)
    await logIn(page, "local-free@shelfpick.app")
    await expect(page).toHaveURL(/\/tonight/)
    // At AX sizes the shelf list is very long; open the game directly.
    await page.goto("/shelf/owned/266192")
    await page.getByRole("button", { name: "Log a play" }).click()
    const sheet = page.getByRole("dialog")
    for (const name of ["Ana", "Ben"]) {
      await sheet.getByLabel("Add player").fill(name)
      await sheet.getByLabel("Add player").press("Enter")
    }
    await sheet.getByRole("button", { name: "Use scoresheet" }).click()
    await expect(sheet.getByRole("table")).toBeVisible()
    await expectWordsWhole(page, `Scoresheet grid at ${size.name}`, ".play-sheet")
    await sheet.getByRole("button", { name: /^Birds, Ana:/ }).click()
    const keypad = sheet.locator(".math-keyboard")
    await keypad.getByRole("button", { name: "4", exact: true }).click()
    await keypad.getByRole("button", { name: "plus", exact: true }).click()
    await keypad.getByRole("button", { name: "2", exact: true }).click()
    await expect(keypad.getByRole("status")).toHaveAttribute("aria-label", "Entry: 4 plus 2 equals 6")
    await expectWordsWhole(page, `Maths keyboard at ${size.name}`, ".play-sheet")
    await page.screenshot({ path: `../docs/screenshots/sp-score-01/keyboard-${size.name}.png` })
    await keypad.getByRole("button", { name: "Next", exact: true }).click()
    await expect(sheet.getByRole("button", { name: /^Birds, Ana: 6$/ })).toBeVisible()
  })
})

// SP-NEXT: the offline banner, the saved-copy notice and the For You note and lock at the AX sizes.
const PENDING = (seq: number, status: "pending" | "failed") => ({
  clientId: `00000000-0000-4000-8000-00000000000${seq}`, seq, createdAt: "2026-11-20T19:00:00.000Z", status, attempts: 1,
  nextAttemptAt: 0, error: status === "failed" ? "That game is no longer on your shelf." : null,
  payload: {
    client_id: `00000000-0000-4000-8000-00000000000${seq}`, bgg_id: 1000, played_at: "2026-11-20T19:00:00.000Z",
    duration_minutes: 45, participants: [], outcome_type: "competitive", coop_result: null,
  },
})

// Text that is cut off, spills out of its box or sits under the floating avatar.
async function textFaults(page: Page, rootSelector: string) {
  return page.evaluate((selector) => {
    const faults: string[] = []
    const avatar = document.querySelector(".app-top-bar .dice-menu-button")?.getBoundingClientRect()
    for (const root of document.querySelectorAll(selector)) {
      for (const element of [root, ...root.querySelectorAll<HTMLElement>("*")]) {
        const html = element as HTMLElement
        if (!html.checkVisibility() || html.closest(".sr-only")) continue
        const label = `${html.tagName.toLowerCase()}.${html.className} "${(html.textContent ?? "").trim().slice(0, 30)}"`
        if (html.clientWidth > 0 && html.scrollWidth > html.clientWidth + 1) faults.push(`overflows: ${label}`)
        for (const node of html.childNodes) {
          if (node.nodeType !== Node.TEXT_NODE || !node.textContent!.trim()) continue
          const range = document.createRange()
          range.selectNodeContents(node)
          for (const box of range.getClientRects()) {
            if (box.right > window.innerWidth + 1 || box.left < -1) faults.push(`off screen: ${label}`)
            if (avatar && box.left < avatar.right && box.right > avatar.left && box.top < avatar.bottom && box.bottom > avatar.top) {
              faults.push(`under the avatar: ${label}`)
            }
          }
        }
      }
    }
    return [...new Set(faults)]
  }, rootSelector)
}

const fontPx = (page: Page, selector: string) => page.locator(selector).first()
  .evaluate((element) => parseFloat(getComputedStyle(element).fontSize))

// Text grows with Dynamic Type, up to the cap of a tenth of the screen width.
async function expectScaled(page: Page, selector: string, bodyPx: number) {
  const expected = Math.min(bodyPx * 0.875, page.viewportSize()!.width * 0.1)
  expect.soft(await fontPx(page, selector), `${selector} follows Dynamic Type`).toBeGreaterThanOrEqual(expected - 0.5)
}

for (const size of ACCESSIBILITY_BODY_SIZES) test.describe(`Offline banner and For You at ${size.name}`, () => {
  test(`${size.name}: offline banner and saved-copy notice are labelled and fit`, async ({ page, context }, testInfo) => {
    await emulateNativeDynamicType(page, size.px)
    await mockShelf(page)
    await page.route(/\/plays$/, (route) => route.request().method() === "POST"
      ? route.fulfill({ status: 503, json: { detail: "Unavailable" } }) : route.fallback())
    await logIn(page, "local-free@shelfpick.app")
    await expect(page).toHaveURL(/\/tonight/)
    await page.evaluate((items) => {
      const user = JSON.parse(atob(localStorage.getItem("boardgamepicker_access_token")!.split(".")[1])) as { sub: string }
      localStorage.setItem(`shelfpick.offline.plays.${user.sub}`, JSON.stringify({ v: 1, nextSeq: 3, items }))
    }, [PENDING(1, "pending"), PENDING(2, "failed")])
    await page.goto("/shelf/owned")
    await expect(page.getByText("Wingspan").or(page.getByText("Clockwork Market")).first()).toBeVisible()
    await context.setOffline(true)

    const banner = page.locator(".sync-banner")
    await expect(banner).toContainText("1 play waiting to sync")
    await expect(banner).toContainText("1 play couldn't be saved")
    await expect(banner).toHaveAttribute("role", "status")
    await expect(banner.getByRole("button", { name: "Sync now", exact: true })).toBeVisible()
    await expect(banner.getByRole("button", { name: "Review plays that couldn't be saved", exact: true })).toBeVisible()
    await page.evaluate(() => document.fonts.ready)
    await expectWordsWhole(page, `Offline banner at ${size.name}`, ".sync-banner")
    expect.soft(await textFaults(page, ".sync-banner"), `banner at ${size.name}`).toEqual([])
    await expectScaled(page, ".sync-banner-row span", size.px)
    await page.screenshot({ path: `../docs/screenshots/sp-next/offline-banner-${size.name}-${testInfo.project.name.replace(" ", "-")}.png` })
  })

  for (const status of ["personalised", "popular_fallback"] as const) {
    test(`${size.name}: For You ${status} note and locked state are labelled and fit`, async ({ page }, testInfo) => {
      await emulateNativeDynamicType(page, size.px)
      await mockShelf(page)
      await page.route(/\/discover\?mode=for_you/, (route) => route.fulfill({
        headers: {
          "access-control-allow-origin": "*",
          "access-control-expose-headers": "X-ShelfPick-Personalisation, X-ShelfPick-Personalisation-Signals, X-ShelfPick-Locked-Results",
          "X-ShelfPick-Personalisation": status,
          "X-ShelfPick-Personalisation-Signals": "collection,play_history,preferences,rankings",
          "X-ShelfPick-Locked-Results": "7",
        },
        json: GAMES.slice(0, 3).map((game) => ({
          game: { ...game, owned: false }, score: 8, reasons: ["Matches your shelf"], wishlisted: false, source_rank: null,
          section: "Matches your collection",
        })),
      }))
      await logIn(page, "local-free@shelfpick.app")
      await expect(page).toHaveURL(/\/tonight/)
      await page.goto("/discover")
      await page.getByRole("button", { name: /^For You/ }).click()

      const note = page.locator(".discover-personalisation-note")
      await expect(note).toBeVisible()
      if (status === "personalised") {
        const summary = note.locator("summary")
        await expect(summary).toContainText("How are these picked?")
        await summary.click()
        await expect(note.getByRole("listitem")).toHaveCount(3)
        // The drawn chevron is decoration: it has empty alternative text.
        expect.soft(await page.locator(".discover-personalisation-toggle").evaluate((element) => getComputedStyle(element, "::after").content))
          .toMatch(/\/ ""$/)
      } else {
        await expect(note.getByRole("heading", { name: "Popular picks to get you started" })).toBeVisible()
        await expect(note.getByRole("button", { name: "Set play preferences" })).toBeVisible()
        await expect(page.getByRole("region", { name: "Popular picks to get you started" })).toBeVisible()
      }
      await page.evaluate(() => document.fonts.ready)
      await expectWordsWhole(page, `For You note at ${size.name}`, ".discover-personalisation-note")
      expect.soft(await textFaults(page, ".discover-personalisation-note"), `note at ${size.name}`).toEqual([])
      await expectScaled(page, ".discover-personalisation-note", size.px)
      const shot = `../docs/screenshots/sp-next/for-you-${status}-${size.name}-${testInfo.project.name.replace(" ", "-")}`
      await note.scrollIntoViewIfNeeded()
      await page.screenshot({ path: `${shot}.png` })

      const locked = page.getByRole("region", { name: "7 more picks are locked" })
      await locked.scrollIntoViewIfNeeded()
      const unlock = locked.getByRole("button", { name: "See what Pro includes" })
      await expect(unlock).toBeVisible()
      // Scrolled to the end, the tab bar leaves the last control clear and most of the screen to the page.
      await page.locator(".app-phone").evaluate((element) => element.scrollTo(0, element.scrollHeight))
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
      const nav = (await page.getByRole("navigation", { name: "Primary" }).boundingBox())!
      const button = (await unlock.boundingBox())!
      expect.soft(button.y + button.height, "the lock button clears the tab bar").toBeLessThanOrEqual(nav.y + 1)
      expect.soft(nav.height, "the tab bar takes at most a third of the screen").toBeLessThanOrEqual(page.viewportSize()!.height / 3)
      await expectWordsWhole(page, `Locked picks at ${size.name}`, ".discover-locked")
      expect.soft(await textFaults(page, ".discover-locked"), `lock at ${size.name}`).toEqual([])
      await page.screenshot({ path: `${shot}-locked.png` })
    })
  }
})
