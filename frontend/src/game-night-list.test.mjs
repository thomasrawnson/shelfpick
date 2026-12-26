import assert from "node:assert/strict"
import test, { after, before } from "node:test"
import { createServer } from "vite"

let server
let list
before(async () => {
  server = await createServer({ appType: "custom", logLevel: "silent", server: { middlewareMode: true, hmr: false } })
  list = await server.ssrLoadModule("/src/game-night-list.ts")
})
after(() => server.close())

const game = (bgg_id, name, extra = {}) => ({
  bgg_id, name, owned: true, is_expansion: false, min_players: 2, max_players: 4, min_play_time: 30, max_play_time: 45, complexity: 2.4, ...extra,
})

test("only owned base games can go to a vote, sorted by name", () => {
  const games = [game(1, "Wingspan"), game(2, "Azul"), game(3, "Seafarers", { is_expansion: true }), game(4, "Heat", { owned: false })]
  assert.deepEqual(list.votableGames(games).map(({ name }) => name), ["Azul", "Wingspan"])
})

test("a list stops at five games and a sixth is ignored until one is removed", () => {
  const full = [1, 2, 3, 4, 5].reduce(list.toggleVoteGame, [])
  assert.deepEqual(full, [1, 2, 3, 4, 5])
  assert.deepEqual(list.toggleVoteGame(full, 6), full)
  assert.deepEqual(list.toggleVoteGame(list.toggleVoteGame(full, 2), 6), [1, 3, 4, 5, 6])
})

test("hand-picked games keep the chosen order and say who chose them", () => {
  const matches = list.handPickedMatches([game(1, "Azul"), game(2, "Heat", { min_players: null, max_players: null, min_play_time: null, max_play_time: null, complexity: null })], [2, 1, 99])
  assert.deepEqual(matches.map((match) => match.game.name), ["Heat", "Azul"])
  assert.deepEqual(matches[0].reasons, ["Chosen by you"])
  assert.equal(matches[1].reasons[1], "Chosen by you")
  assert.match(matches[1].reasons[0], /2–4 players · 30–45 min · Medium/)
})

test("the same games in another order are the same vote", () => {
  const games = [game(1, "A"), game(2, "B"), game(3, "C")]
  const one = list.handPickedMatches(games, [1, 2, 3])
  assert.equal(list.sameGames(one, list.handPickedMatches(games, [3, 1, 2])), true)
  assert.equal(list.sameGames(one, list.handPickedMatches(games, [1, 2])), false)
})
