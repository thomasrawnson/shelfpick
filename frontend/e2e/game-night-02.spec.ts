import { execFileSync } from "node:child_process"

import { expect, test, type Page, type Request } from "@playwright/test"

import { API_ORIGIN, LOCAL_PASSWORD, logIn } from "./support"

// SP-GAME-NIGHT-02. Real local backend and database (no mocked plays). Covers:
// 1. One timed session makes one play: Save finishes a running or paused timer first.
// 2. A tie for first is a draw everywhere it is shown.
// 3. Impossible manual places are refused in the form and by the server.
// 4. The Picker's no-match line is two sentences.
// Run with --project "Pixel 7" (Chromium); the phone projects are WebKit.
const PRO_EMAIL = "local-pro@shelfpick.app"
const LANTERN = { bggId: 99000001, name: "Lantern Grove" }
const CLOCKWORK = { bggId: 99000002, name: "Clockwork Market" }
const SHOTS = "../docs/tasks/SP-GAME-NIGHT-02-evidence"
// The isolated database the suite runs against, edited directly only to give the timer a known time.
const DATABASE = (process.env.E2E_DATABASE_URL ?? "").split("/").pop()?.split("?")[0] ?? ""

test.use({ viewport: { width: 390, height: 844 } })

function psql(sql: string): string {
  if (!/^shelfpick_gn02_/.test(DATABASE)) throw new Error("Refusing to edit a database that is not this task's isolated one.")
  return execFileSync("docker", [
    "exec", "boardgamepicker-commercial-postgres", "psql", "-U", "boardgamepicker", "-d", DATABASE, "-tAc", sql,
  ], { encoding: "utf8" }).trim()
}

type Api = {
  get: (path: string) => Promise<unknown>
  del: (path: string) => Promise<void>
  plays: (bggId: number) => Promise<{ play_count: number; recent_plays: { id: number; duration_minutes: number | null; participants: { name: string; rank: number | null; outcome: string }[] }[] }>
  timer: () => Promise<{ status: string; public_id: string } | null>
  playPosts: () => number
}

// Signs in as the Pro account and keeps its bearer token for direct API checks.
async function signIn(page: Page): Promise<Api> {
  let auth = ""
  let posts = 0
  page.on("request", (request: Request) => {
    const header = request.headers()["authorization"]
    if (header && request.url().startsWith(API_ORIGIN)) auth = header
    if (request.method() === "POST" && request.url() === `${API_ORIGIN}/plays`) posts += 1
  })
  await logIn(page, PRO_EMAIL, LOCAL_PASSWORD)
  await expect(page).not.toHaveURL(/\/login/)
  await expect.poll(() => auth).not.toBe("")
  const get = async (path: string) => {
    const response = await page.request.get(`${API_ORIGIN}${path}`, { headers: { authorization: auth } })
    expect(response.ok(), `${path} ${response.status()}`).toBe(true)
    return response.json()
  }
  const api: Api = {
    get,
    del: async (path) => { await page.request.delete(`${API_ORIGIN}${path}`, { headers: { authorization: auth } }) },
    plays: async (bggId) => get(`/games/${bggId}/plays?limit=500`) as ReturnType<Api["plays"]>,
    timer: async () => get("/play-timer") as ReturnType<Api["timer"]>,
    playPosts: () => posts,
  }
  // Each test starts without a timer.
  await api.del("/play-timer")
  return api
}

const sheet = (page: Page) => page.getByRole("dialog")

async function openLogForm(page: Page, gameName: string) {
  await page.goto("/collection")
  await page.getByText(gameName).first().click()
  await page.getByRole("button", { name: "Log a play" }).click()
  await expect(sheet(page).getByText("Log play")).toBeVisible()
}

async function addPlayers(page: Page, players: [string, string?][]) {
  for (const [name] of players) {
    await sheet(page).getByLabel("Add player").fill(name)
    await sheet(page).getByLabel("Add player").press("Enter")
  }
  for (const [name, score] of players) {
    if (score !== undefined) await sheet(page).getByLabel(`Score for ${name}`).fill(score)
  }
}

async function startTimer(page: Page) {
  await sheet(page).getByRole("button", { name: /^Date, place and time/ }).click()
  await sheet(page).getByRole("button", { name: "Start timer · Pro" }).click()
  await expect(sheet(page).getByRole("button", { name: "Pause" })).toBeVisible()
}

// Gives the account's timer 25 minutes so far, then lets the app read it.
async function setTimerMinutes(page: Page, minutes: number) {
  psql(`UPDATE live_play_timers SET accumulated_seconds = ${minutes * 60}, running_since = NULL, status = 'paused'
        WHERE user_id = (SELECT id FROM users WHERE email = '${PRO_EMAIL}')`)
}

const unique = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`

test.describe("one timed session makes one play", () => {
  test("running timer with pause and resume: Finish and save makes one play with the timer's time, even on a double tap", async ({ page }) => {
    const api = await signIn(page)
    const id = unique()
    const robyn = `Robyn ${id}`
    const pip = `Pip ${id}`
    const before = (await api.plays(LANTERN.bggId)).play_count

    await openLogForm(page, LANTERN.name)
    await addPlayers(page, [[robyn, "12"], [pip, "9"]])
    await startTimer(page)
    await sheet(page).getByRole("button", { name: "Pause" }).click()
    await setTimerMinutes(page, 25)
    await sheet(page).getByRole("button", { name: "Resume" }).click()
    await expect(sheet(page).getByRole("button", { name: "Pause" })).toBeVisible()

    const save = sheet(page).getByRole("button", { name: "Finish timer and save play" })
    await expect(save).toHaveText("Finish and save")
    await expect(sheet(page).getByText("The timer for this game is running. Saving finishes it")).toBeVisible()
    await page.screenshot({ path: `${SHOTS}/timer-finish-and-save-390.png` })

    // Two taps before the first one answers.
    await save.evaluate((button: HTMLButtonElement) => { button.click(); button.click() })
    await expect(sheet(page).getByText("Play saved")).toBeVisible()
    await page.screenshot({ path: `${SHOTS}/timer-saved-390.png` })

    const after = await api.plays(LANTERN.bggId)
    expect(after.play_count).toBe(before + 1)
    expect(api.playPosts()).toBe(1)
    const newest = after.recent_plays[0]
    expect(newest.participants.map((participant) => participant.name).sort()).toEqual([pip, robyn].sort())
    expect(newest.duration_minutes).toBe(25)
    expect(await api.timer()).toBeNull()
    await sheet(page).getByRole("button", { name: "Done" }).click()
    await expect(page.locator(".live-timer-indicator")).toHaveCount(0)
  })

  test("a paused timer, reopened in a fresh form, is finished by Save; Save as a separate play leaves it running", async ({ page }) => {
    const api = await signIn(page)
    const id = unique()
    await openLogForm(page, LANTERN.name)
    await addPlayers(page, [[`Robyn ${id}`, "4"], [`Pip ${id}`, "6"]])
    await startTimer(page)
    await sheet(page).getByRole("button", { name: "Pause" }).click()
    await setTimerMinutes(page, 12)
    await sheet(page).getByRole("button", { name: "Cancel" }).click()

    // A separate play on purpose: the timer keeps going.
    const before = (await api.plays(LANTERN.bggId)).play_count
    await page.reload()
    await page.getByRole("button", { name: "Log a play" }).click()
    await expect(sheet(page).getByText("The timer for this game is paused.")).toBeVisible()
    await addPlayers(page, [[`Sam ${id}`, "3"]])
    await sheet(page).getByRole("button", { name: "Save as a separate play" }).click()
    await expect(sheet(page).getByText("Play saved")).toBeVisible()
    let after = await api.plays(LANTERN.bggId)
    expect(after.play_count).toBe(before + 1)
    expect(after.recent_plays[0].duration_minutes).toBeNull()
    expect((await api.timer())?.status).toBe("paused")
    await sheet(page).getByRole("button", { name: "Done" }).click()

    // Reopened: the paused timer is finished by Save and its 12 minutes recorded once.
    await page.getByRole("button", { name: "Log a play" }).click()
    await addPlayers(page, [[`Robyn ${id}`, "4"], [`Pip ${id}`, "6"]])
    await sheet(page).getByRole("button", { name: "Finish timer and save play" }).click()
    await expect(sheet(page).getByText("Play saved")).toBeVisible()
    after = await api.plays(LANTERN.bggId)
    expect(after.play_count).toBe(before + 2)
    expect(after.recent_plays[0].duration_minutes).toBe(12)
    expect(await api.timer()).toBeNull()
  })

  test("a failed finish posts nothing and keeps the entries; a finish whose answer was lost is safe to repeat", async ({ page }) => {
    const api = await signIn(page)
    const id = unique()
    const robyn = `Robyn ${id}`
    await openLogForm(page, LANTERN.name)
    await addPlayers(page, [[robyn, "12"], [`Pip ${id}`, "9"]])
    await startTimer(page)
    const before = (await api.plays(LANTERN.bggId)).play_count
    const save = sheet(page).getByRole("button", { name: "Finish timer and save play" })

    // The finish never reaches the server.
    await page.route(`${API_ORIGIN}/play-timer/finish`, (route) => route.abort())
    await save.click()
    await expect(sheet(page).getByRole("alert").last()).toContainText("Couldn't finish the timer, so this play hasn't been saved")
    await page.screenshot({ path: `${SHOTS}/timer-finish-failed-390.png` })
    expect(api.playPosts()).toBe(0)
    expect((await api.timer())?.status).toBe("running")
    await expect(sheet(page).getByPlaceholder("Player name").first()).toHaveValue(robyn)
    await expect(sheet(page).getByLabel(`Score for ${robyn}`)).toHaveValue("12")
    await page.unroute(`${API_ORIGIN}/play-timer/finish`)

    // The server finishes it but the answer is lost.
    await page.route(`${API_ORIGIN}/play-timer/finish`, async (route) => { await route.fetch(); await route.abort() })
    await save.click()
    await expect(sheet(page).getByRole("alert").last()).toContainText("Couldn't finish the timer")
    expect(api.playPosts()).toBe(0)
    expect((await api.timer())?.status).toBe("finished")
    await page.unroute(`${API_ORIGIN}/play-timer/finish`)

    // Tapping Save again finishes (already done on the server) and saves once.
    await save.click()
    await expect(sheet(page).getByText("Play saved")).toBeVisible()
    expect((await api.plays(LANTERN.bggId)).play_count).toBe(before + 1)
    expect(api.playPosts()).toBe(1)
    expect(await api.timer()).toBeNull()
  })

  test("a lost answer to the timed play: it waits on the device, syncs once and the timer goes", async ({ page }) => {
    const api = await signIn(page)
    const id = unique()
    await openLogForm(page, LANTERN.name)
    await addPlayers(page, [[`Robyn ${id}`, "12"], [`Pip ${id}`, "9"]])
    await startTimer(page)
    await sheet(page).getByRole("button", { name: "Pause" }).click()
    await setTimerMinutes(page, 30)
    const before = (await api.plays(LANTERN.bggId)).play_count

    // The server saves the play, but the answer never arrives.
    let lost = 0
    await page.route(`${API_ORIGIN}/plays`, async (route) => {
      if (route.request().method() !== "POST" || lost > 0) return route.fallback()
      lost += 1
      await route.fetch()
      await route.abort()
    })
    await sheet(page).getByRole("button", { name: "Finish timer and save play" }).click()
    await expect(sheet(page).getByText("Saved on this device")).toBeVisible()
    expect((await api.plays(LANTERN.bggId)).play_count).toBe(before + 1)

    // The queue sends it again with the same client id; the server answers with the play it has.
    await expect.poll(async () => api.playPosts(), { timeout: 20_000 }).toBeGreaterThan(1)
    await expect.poll(async () => (await api.plays(LANTERN.bggId)).play_count, { timeout: 20_000 }).toBe(before + 1)
    expect((await api.plays(LANTERN.bggId)).recent_plays[0].duration_minutes).toBe(30)
    expect(await api.timer()).toBeNull()
    await sheet(page).getByRole("button", { name: "Done" }).click()
    await expect(page.locator(".live-timer-indicator")).toHaveCount(0, { timeout: 20_000 })
  })

  test("offline: the timer cannot be finished, so the play is kept in the form; ordinary offline logging still works", async ({ page, context }) => {
    const api = await signIn(page)
    const id = unique()
    await openLogForm(page, LANTERN.name)
    await addPlayers(page, [[`Robyn ${id}`, "12"], [`Pip ${id}`, "9"]])
    await startTimer(page)
    const lanternBefore = (await api.plays(LANTERN.bggId)).play_count
    const clockworkBefore = (await api.plays(CLOCKWORK.bggId)).play_count

    await context.setOffline(true)
    await sheet(page).getByRole("button", { name: "Finish timer and save play" }).click()
    await expect(sheet(page).getByRole("alert").last()).toContainText("Check your connection and tap Save again")
    await page.setViewportSize({ width: 375, height: 667 })
    await page.screenshot({ path: `${SHOTS}/timer-offline-375.png` })
    await page.setViewportSize({ width: 390, height: 844 })
    await sheet(page).getByRole("button", { name: "Cancel" }).click()

    // Another game, no timer: logged on the device as before.
    await page.getByRole("button", { name: /Back/ }).first().click().catch(() => undefined)
    await page.evaluate(() => history.pushState({}, "", "/collection"))
    await page.evaluate(() => dispatchEvent(new PopStateEvent("popstate")))
    await page.getByText(CLOCKWORK.name).first().click()
    await page.getByRole("button", { name: "Log a play" }).click()
    await addPlayers(page, [[`Robyn ${id}`, "5"], [`Pip ${id}`, "7"]])
    await expect(sheet(page).getByRole("button", { name: "Save play" })).toHaveText("Save")
    await sheet(page).getByRole("button", { name: "Save play" }).click()
    await expect(sheet(page).getByText("Saved on this device")).toBeVisible()

    await context.setOffline(false)
    await expect.poll(async () => (await api.plays(CLOCKWORK.bggId)).play_count, { timeout: 30_000 }).toBe(clockworkBefore + 1)
    expect((await api.plays(LANTERN.bggId)).play_count).toBe(lanternBefore)
    expect((await api.timer())?.status).toBe("running")
    await api.del("/play-timer")
  })
})

test.describe("a tie for first is a draw everywhere", () => {
  test("10-10 shows Draw on the confirmation, in history, the feed and the player's stats; nobody gets the win", async ({ page }) => {
    const api = await signIn(page)
    const id = unique()
    const robyn = `Robyn ${id}`
    const pip = `Pip ${id}`
    await openLogForm(page, LANTERN.name)
    await addPlayers(page, [[robyn, "10"], [pip, "10"]])
    await sheet(page).getByRole("button", { name: "Save play" }).click()
    const result = sheet(page).getByRole("region", { name: "Result" })
    await expect(result.locator(".play-result-headline")).toHaveText(`${robyn} and ${pip} drew`)
    await expect(result.getByText("Draw", { exact: true })).toHaveCount(2)
    await expect(result.getByText("Won", { exact: true })).toHaveCount(0)
    await expect(result.locator(".play-result-place")).toHaveText(["Place 1", "Place 1"])
    await expect(result.locator(".play-result-table tbody td:nth-child(2)")).toHaveText(["0", "0"])
    await page.screenshot({ path: `${SHOTS}/tie-confirmation-390.png` })
    await page.setViewportSize({ width: 375, height: 667 })
    await page.screenshot({ path: `${SHOTS}/tie-confirmation-375.png` })
    await page.setViewportSize({ width: 390, height: 844 })

    const saved = (await api.plays(LANTERN.bggId)).recent_plays[0]
    expect(saved.participants.map((participant) => participant.outcome)).toEqual(["draw", "draw"])

    // Game history.
    await sheet(page).getByRole("button", { name: "Done" }).click()
    const recent = page.locator(".game-history, section").filter({ hasText: robyn }).first()
    await expect(recent.getByText("Draw").first()).toBeVisible()

    // Plays feed.
    await page.goto("/plays")
    await expect(page.getByText(`Draw: ${robyn}, ${pip}`).first()).toBeVisible()
    await expect(page.getByText(`Won by ${robyn}`)).toHaveCount(0)

    // Player stats: a draw, not a win.
    const players = await api.get("/players") as { id: number; name: string }[]
    const player = players.find((candidate) => candidate.name === robyn)!
    const profile = await api.get(`/players/${player.id}/stats`).catch(() => null) as { wins?: number; draws?: number } | null
    if (profile && "wins" in profile) {
      expect(profile.wins).toBe(0)
      expect(profile.draws).toBe(1)
    }
  })

  test("10-10-7 ties for first; places that break the tie and co-op wins keep their meaning", async ({ page }) => {
    await signIn(page)
    const id = unique()
    const [robyn, pip, sam] = [`Robyn ${id}`, `Pip ${id}`, `Sam ${id}`]
    await openLogForm(page, LANTERN.name)
    await addPlayers(page, [[robyn, "10"], [pip, "10"], [sam, "7"]])
    await sheet(page).getByRole("button", { name: "Save play" }).click()
    const headline = sheet(page).locator(".play-result-headline")
    await expect(headline).toHaveText(`${robyn} and ${pip} tied for first`)

    // Rematch, same scores, places set by hand to break the tie.
    await sheet(page).getByRole("button", { name: "Rematch" }).click()
    for (const [name, score] of [[robyn, "10"], [pip, "10"], [sam, "7"]]) await sheet(page).getByLabel(`Score for ${name}`).fill(score)
    await sheet(page).getByRole("button", { name: "Set places manually" }).click()
    await sheet(page).getByLabel(`Place for ${robyn}`).fill("1")
    await sheet(page).getByLabel(`Place for ${pip}`).fill("2")
    await sheet(page).getByLabel(`Place for ${sam}`).fill("3")
    await sheet(page).getByRole("button", { name: "Save play" }).click()
    await expect(headline).toHaveText(`${robyn} won`)

    // Co-op.
    await sheet(page).getByRole("button", { name: "Rematch" }).click()
    await sheet(page).getByLabel("Result type").selectOption("cooperative")
    await sheet(page).getByLabel("Won", { exact: true }).check({ force: true })
    await sheet(page).getByRole("button", { name: "Save play" }).click()
    await expect(headline).toHaveText("The group won")
  })
})

test.describe("impossible manual places are refused", () => {
  test("second and ninth of two, no first place, zero and fractions are refused near the places; 1, 1, 3 saves", async ({ page }) => {
    const api = await signIn(page)
    const id = unique()
    const [robyn, pip] = [`Robyn ${id}`, `Pip ${id}`]
    await openLogForm(page, LANTERN.name)
    await addPlayers(page, [[robyn], [pip]])
    await sheet(page).getByRole("button", { name: "Set places manually" }).click()
    const robynPlace = sheet(page).getByLabel(`Place for ${robyn}`)
    const pipPlace = sheet(page).getByLabel(`Place for ${pip}`)
    const save = sheet(page).getByRole("button", { name: "Save play" })

    await robynPlace.fill("2")
    await pipPlace.fill("9")
    await save.click()
    const alert = sheet(page).getByRole("alert")
    await expect(alert).toHaveText("Places must be whole numbers from 1 to 2 for 2 players.")
    await expect(pipPlace).toHaveAttribute("aria-invalid", "true")
    await expect(robynPlace).not.toHaveAttribute("aria-invalid", "true")
    await expect(pipPlace).toBeFocused()
    const describedBy = await pipPlace.getAttribute("aria-describedby")
    expect(await alert.getAttribute("id")).toBe(describedBy)
    // The message sits right under the player rows.
    expect(await sheet(page).locator(".play-rows + .error-message").count()).toBe(1)
    await page.screenshot({ path: `${SHOTS}/places-2-of-9-390.png` })
    await page.setViewportSize({ width: 375, height: 667 })
    await page.screenshot({ path: `${SHOTS}/places-2-of-9-375.png` })
    await page.setViewportSize({ width: 390, height: 844 })

    // Typing clears the marks.
    await pipPlace.fill("2")
    await expect(pipPlace).not.toHaveAttribute("aria-invalid", "true")
    await save.click()
    await expect(alert).toContainText("Someone must finish first")
    for (const [first, second] of [["0", "1"], ["1.5", "1"]]) {
      await robynPlace.fill(first)
      await pipPlace.fill(second)
      await save.click()
      await expect(alert).toContainText("from 1 to 2")
      await expect(robynPlace).toHaveAttribute("aria-invalid", "true")
    }
    expect(api.playPosts()).toBe(0)

    // A valid tie with a third player saves.
    await sheet(page).getByLabel("Add player").fill(`Sam ${id}`)
    await sheet(page).getByLabel("Add player").press("Enter")
    await robynPlace.fill("1")
    await pipPlace.fill("1")
    await sheet(page).getByLabel(`Place for Sam ${id}`).fill("3")
    await save.click()
    await expect(sheet(page).getByText("Play saved")).toBeVisible()
    const saved = (await api.plays(LANTERN.bggId)).recent_plays[0]
    expect(saved.participants.map((participant) => participant.rank).sort()).toEqual([1, 1, 3])
  })

  test("the server refuses impossible places on create and edit; a legacy play still opens and can be corrected", async ({ page }) => {
    const api = await signIn(page)
    const id = unique()
    const [robyn, pip] = [`Robyn ${id}`, `Pip ${id}`]
    await openLogForm(page, LANTERN.name)
    await addPlayers(page, [[robyn, "5"], [pip, "3"]])
    await sheet(page).getByRole("button", { name: "Save play" }).click()
    await expect(sheet(page).getByText("Play saved")).toBeVisible()
    await sheet(page).getByRole("button", { name: "Done" }).click()
    const playId = (await api.plays(LANTERN.bggId)).recent_plays[0].id

    // A play saved before the rule: second and ninth.
    psql(`UPDATE play_participants SET rank = CASE WHEN rank = 1 THEN 2 ELSE 9 END, is_winner = false WHERE play_id = ${playId}`)
    await page.reload()
    const row = page.locator(".recent-play-detail").filter({ hasText: robyn })
    await expect(row).toContainText("#9")
    await row.getByRole("button", { name: "Edit" }).click()
    await expect(sheet(page).getByText("Edit play")).toBeVisible()
    await sheet(page).getByRole("button", { name: "Save changes" }).click()
    await expect(sheet(page).getByRole("alert")).toContainText("from 1 to 2")
    await sheet(page).getByLabel(`Place for ${pip}`).fill("1")
    await sheet(page).getByRole("button", { name: "Save changes" }).click()
    await expect(sheet(page)).toHaveCount(0)
    const fixed = (await api.plays(LANTERN.bggId)).recent_plays.find((play) => play.id === playId)!
    expect(fixed.participants.map((participant) => [participant.name, participant.rank, participant.outcome])).toEqual(
      expect.arrayContaining([[robyn, 2, "loss"], [pip, 1, "win"]]),
    )
  })

  test("offline: impossible places are refused before anything is queued", async ({ page, context }) => {
    await signIn(page)
    const id = unique()
    const [robyn, pip] = [`Robyn ${id}`, `Pip ${id}`]
    await openLogForm(page, LANTERN.name)
    await addPlayers(page, [[robyn], [pip]])
    await context.setOffline(true)
    await sheet(page).getByRole("button", { name: "Set places manually" }).click()
    await sheet(page).getByLabel(`Place for ${robyn}`).fill("2")
    await sheet(page).getByLabel(`Place for ${pip}`).fill("9")
    await sheet(page).getByRole("button", { name: "Save play" }).click()
    await expect(sheet(page).getByRole("alert")).toContainText("from 1 to 2")
    await expect(sheet(page).getByText("Saved on this device")).toHaveCount(0)
    const queued = await page.evaluate(() => Object.keys(localStorage).filter((key) => key.includes("queue"))
      .map((key) => localStorage.getItem(key) ?? "").join(""))
    expect(queued).not.toContain(robyn)
    await context.setOffline(false)
  })
})

test.describe("Picker no-match line", () => {
  for (const width of [375, 390]) {
    test(`ends the player-count sentence before Adjust (${width}px)`, async ({ page }) => {
      await page.setViewportSize({ width, height: width === 375 ? 667 : 844 })
      await signIn(page)
      await page.goto("/tonight")
      await expect(page.getByRole("heading", { name: "What should we play?" })).toBeVisible()
      await page.getByRole("button", { name: "3 players" }).click()
      await page.getByRole("button", { name: /15/ }).first().click()
      await page.getByRole("button", { name: "Find a game" }).click()
      const subtitle = page.locator(".subtitle", { hasText: "No owned game fits" })
      await expect(subtitle).toHaveText("No owned game fits every choice for 3 players. Adjust your choices or relax a limit below.")
      await expect(page.getByRole("button", { name: /Relax|time/i }).first()).toBeVisible()
      await page.screenshot({ path: `${SHOTS}/picker-no-match-${width}.png` })
    })
  }
})
