import assert from "node:assert/strict"
import test from "node:test"

import {
  APP_PATHS,
  appViewForPath,
  shelfGamePath,
  shelfPath,
  gameNightJoinToken,
  isIncompleteOnboardingPath,
  legacyRedirect,
  playerIdFromParam,
  playerPath,
  safeReturnPath,
  wishlistGamePath,
} from "./routes.ts"

test("incomplete onboarding permits only onboarding and account options", () => {
  assert.equal(isIncompleteOnboardingPath(APP_PATHS.onboarding), true)
  assert.equal(isIncompleteOnboardingPath(APP_PATHS.onboardingAccount), true)
  assert.equal(isIncompleteOnboardingPath(APP_PATHS.tonight), false)
  assert.equal(isIncompleteOnboardingPath(APP_PATHS.settingsProfile), false)
})


test("collection routes represent section and game selection", () => {
  assert.equal(shelfPath("ranking"), "/shelf/ranking")
  assert.equal(appViewForPath("/shelf/ranking"), "shelf")
  assert.equal(
    shelfPath("owned"),
    "/shelf/owned",
  )
  assert.equal(
    shelfPath("wishlist"),
    "/shelf/want-to-play",
  )
  assert.equal(
    shelfGamePath(42),
    "/shelf/owned/42",
  )
  assert.equal(
    wishlistGamePath(42),
    "/shelf/want-to-play/42",
  )
})


test("Game Night guest links remain public session-scoped routes", () => {
  assert.equal(
    gameNightJoinToken("/game-night/join/guest-token"),
    "guest-token",
  )
  assert.equal(gameNightJoinToken("/game-night"), null)
  assert.equal(gameNightJoinToken("/game-night/join/"), null)
  assert.equal(
    safeReturnPath("/game-night/join/guest-token"),
    null,
  )
})


test("legal review routes are explicit draft paths and never protected return targets", () => {
  assert.equal(APP_PATHS.privacyDraft, "/legal/privacy-draft")
  assert.equal(APP_PATHS.termsDraft, "/legal/terms-draft")
  assert.equal(safeReturnPath(APP_PATHS.privacyDraft), null)
  assert.equal(safeReturnPath(APP_PATHS.termsDraft), null)
})


test("every tab owns its routes", () => {
  assert.equal(appViewForPath("/shelf/owned/42"), "shelf")
  assert.equal(appViewForPath("/shelf/want-to-play/42"), "shelf")
  assert.equal(appViewForPath(APP_PATHS.shelfRanking), "shelf")
  assert.equal(appViewForPath(APP_PATHS.tonight), "tonight")
  assert.equal(appViewForPath(APP_PATHS.tonightPlay), "tonight")
  assert.equal(appViewForPath(APP_PATHS.plays), "plays")
  assert.equal(appViewForPath(APP_PATHS.discover), "discover")
  assert.equal(appViewForPath(APP_PATHS.stats), "stats")
  assert.equal(appViewForPath(APP_PATHS.statsPlayers), "stats")
  assert.equal(appViewForPath(playerPath(7)), "stats")
  assert.equal(appViewForPath(APP_PATHS.settingsPlaces), "setup")
})


test("player pages live under Stats, are protected and survive login", () => {
  assert.equal(APP_PATHS.statsPlayers, "/stats/players")
  assert.equal(playerPath(7), "/stats/players/7")
  assert.equal(safeReturnPath(APP_PATHS.statsPlayers), "/stats/players")
  assert.equal(safeReturnPath(playerPath(42)), "/stats/players/42")
  assert.equal(legacyRedirect(playerPath(42)), null)
  // A path that only starts with "stats" is not a Stats page.
  assert.equal(safeReturnPath("/statsx"), null)
})


test("player ids in the URL must be positive whole numbers", () => {
  assert.equal(playerIdFromParam("7"), 7)
  assert.equal(playerIdFromParam("0"), null)
  assert.equal(playerIdFromParam("-3"), null)
  assert.equal(playerIdFromParam("1.5"), null)
  assert.equal(playerIdFromParam("abc"), null)
  assert.equal(playerIdFromParam(""), null)
  assert.equal(playerIdFromParam(undefined), null)
  assert.equal(playerIdFromParam("99999999999999999999"), null)
})


test("every legacy URL and deep link resolves to its new home", () => {
  const cases: Array<[string, string]> = [
    ["/picker", "/tonight"],
    ["/picker/log-play", "/tonight/log-play"],
    ["/collection", "/shelf"],
    ["/collection/owned", "/shelf/owned"],
    ["/collection/owned/42", "/shelf/owned/42"],
    ["/collection/want-to-play", "/shelf/want-to-play"],
    ["/collection/want-to-play/42", "/shelf/want-to-play/42"],
    ["/collection/ranking", "/shelf/ranking"],
    ["/rankings", "/shelf/ranking"],
    ["/game-night", "/tonight?mode=vote"],
    ["/insights", "/stats"],
  ]
  for (const [legacy, expected] of cases) {
    assert.equal(legacyRedirect(legacy), expected, legacy)
    // A logged-out deep link survives login and lands on the new path.
    assert.equal(safeReturnPath(legacy), expected, `return ${legacy}`)
  }
  assert.equal(legacyRedirect("/insights", "?section=recaps"), "/stats?section=recaps")
  assert.equal(legacyRedirect("/picker/log-play", "?game=3"), "/tonight/log-play?game=3")
})


test("new paths and guest voting links are never rewritten", () => {
  for (const path of ["/tonight", "/shelf/owned", "/plays", "/discover", "/stats", "/live-timer", "/settings/pro"]) {
    assert.equal(legacyRedirect(path), null, path)
    assert.equal(safeReturnPath(path), path, path)
  }
  assert.equal(legacyRedirect("/game-night/join/guest-token"), null)
  assert.equal(safeReturnPath("/game-night/join/guest-token"), null)
  assert.equal(gameNightJoinToken("/game-night/join/guest-token"), "guest-token")
})


test("return routes accept app deep links but reject unsafe paths", () => {
  assert.equal(
    safeReturnPath(
      "/shelf/want-to-play?from=login",
    ),
    "/shelf/want-to-play?from=login",
  )
  assert.equal(
    safeReturnPath("https://example.com"),
    null,
  )
  assert.equal(
    safeReturnPath("//example.com/picker"),
    null,
  )
  assert.equal(
    safeReturnPath("/reset-password?token=secret"),
    null,
  )
  assert.equal(safeReturnPath("/game-night"), "/tonight?mode=vote")
  assert.equal(safeReturnPath("/rankings"), "/shelf/ranking")
  assert.equal(safeReturnPath("/settings/profile"), "/settings/profile")
  assert.equal(appViewForPath(APP_PATHS.settings), "setup")
  assert.equal(appViewForPath(APP_PATHS.settingsPro), "setup")
  assert.equal(safeReturnPath(APP_PATHS.settingsPro), APP_PATHS.settingsPro)
  assert.equal(appViewForPath(APP_PATHS.settingsPreferences), "setup")
  assert.equal(safeReturnPath(APP_PATHS.settingsCollectionData), APP_PATHS.settingsCollectionData)
  assert.equal(safeReturnPath(APP_PATHS.settingsPlaces), "/settings/places")
  assert.equal(safeReturnPath(APP_PATHS.tonightPlay), APP_PATHS.tonightPlay)
  assert.equal(appViewForPath(APP_PATHS.tonightPlay), "tonight")
})
