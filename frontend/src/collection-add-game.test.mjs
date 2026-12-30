import assert from "node:assert/strict"
import { after, before, test } from "node:test"
import React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { MemoryRouter } from "react-router-dom"
import { createServer } from "vite"

import { mergeGameIntoCollection, shelfCount } from "./collection-state.ts"
import {
  IDLE_SEARCH,
  beginAddGameAction as beginAction,
  describeEdition,
  markSearchResultMembership as markMembership,
  searchAfterEdit,
  searchStatus,
} from "./add-game-state.ts"

let server
let CollectionGameList
let AddGameSearch
let AddGameResult
const beginAddGameAction = beginAction
const markSearchResultMembership = markMembership

const game = { bgg_id: 1, name: "Cascadia", owned: true, categories: [], mechanics: [] }

before(async () => {
  server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom" })
  CollectionGameList = (await server.ssrLoadModule("/src/components/collection/CollectionGameList.tsx")).default
  const addGameModule = await server.ssrLoadModule("/src/components/collection/AddGameSearch.tsx")
  AddGameSearch = addGameModule.default
  AddGameResult = addGameModule.AddGameResult
})

after(async () => { await server?.close() })

function render(view, props) {
  return renderToStaticMarkup(React.createElement(MemoryRouter, null, React.createElement(view, props)))
}

test("adding a game appends it once without replacing collection state", () => {
  const existing = [game]
  assert.equal(mergeGameIntoCollection(existing, game), existing)
  const added = mergeGameIntoCollection(existing, { ...game, bgg_id: 2, name: "Heat" })
  assert.deepEqual(added.map(item => item.bgg_id), [1, 2])
})

test("empty and filtered collections keep distinct recovery actions", () => {
  const shared = { games: [], statsByGame: new Map(), onOpenGame: () => {}, onAddGame: () => {}, onClearFilters: () => {} }
  const empty = render(CollectionGameList, { ...shared, totalGames: 0 })
  assert.match(empty, />Add game<\/button>/)
  assert.match(empty, /href="\/settings\/collection-data"[^>]*>Import from BGG/)
  assert.doesNotMatch(empty, />Clear filters</)

  const filtered = render(CollectionGameList, { ...shared, totalGames: 3 })
  assert.match(filtered, /No games match these filters/)
  assert.match(filtered, />Clear filters<\/button>/)
  assert.doesNotMatch(filtered, /Import from BGG/)
})

test("expansions are labelled and counted apart from games", () => {
  const expansion = { ...game, bgg_id: 2, name: "Cascadia: Landmarks", is_expansion: true }
  assert.equal(shelfCount([game]), "1 game")
  assert.equal(shelfCount([game, expansion]), "1 game · 1 expansion")
  assert.equal(shelfCount([expansion, { ...expansion, bgg_id: 3 }]), "0 games · 2 expansions")

  const statsByGame = new Map([[1, { play_count: 0 }], [2, { play_count: 0 }]])
  const props = { games: [game, expansion], totalGames: 2, statsByGame, onOpenGame: () => {}, onAddGame: () => {}, onClearFilters: () => {} }
  for (const layout of ["list", "grid"]) {
    const markup = render(CollectionGameList, { ...props, layout })
    assert.equal(markup.match(/>Unplayed</g)?.length, 1)
    assert.equal(markup.match(/>Expansion</g)?.length, 1)
  }
})

test("existing add flow exposes labelled search, cancel and BGG import routes", () => {
  const markup = render(AddGameSearch, { onGameAdded: () => {}, onClose: () => {} })
  assert.match(markup, /<label[^>]*for="add-game-query"[^>]*>Game title/)
  assert.match(markup, /type="submit"[^>]*disabled=""[^>]*>Search/)
  assert.match(markup, />Close<\/button>/)
  assert.match(markup, /href="\/settings\/collection-data"[^>]*>Import from BoardGameGeek/)
})

function renderResult(overrides = {}, pendingAction = "") {
  return render(AddGameResult, {
    result: {
      bgg_id: 2,
      name: "Heat",
      year_published: 2022,
      owned: false,
      wishlisted: false,
      ...overrides,
    },
    pendingAction,
    onAdd: () => {},
  })
}

test("search results expose independent Owned and Want to Play actions", () => {
  const markup = renderResult()
  assert.match(markup, /role="group" aria-label="Heat, 2022"/)
  assert.match(markup, /aria-label="Add to Owned: Heat, 2022"[^>]*>Add to Owned<\/button>/)
  assert.match(markup, /aria-label="Add to Want to Play: Heat, 2022"[^>]*>Add to Want to Play<\/button>/)
  assert.match(markup, />Add to Want to Play<\/button>/)
})

test("search results label BGG expansions while retaining their add actions", () => {
  const markup = renderResult({ name: "Ticket to Ride: Fan Expansion", item_type: "boardgameexpansion" })
  assert.match(markup, /2022 · Expansion/)
  assert.match(markup, />Add to Owned<\/button>/)
  assert.match(markup, />Add to Want to Play<\/button>/)
})

test("search results accurately show either or both memberships", () => {
  const owned = renderResult({ owned: true })
  assert.match(owned, /disabled=""[^>]*>Owned ✓<\/button>/)
  assert.match(owned, />Add to Want to Play<\/button>/)

  const wishlisted = renderResult({ wishlisted: true })
  assert.match(wishlisted, />Add to Owned<\/button>/)
  assert.match(wishlisted, /disabled=""[^>]*>Want to Play ✓<\/button>/)

  const both = renderResult({ owned: true, wishlisted: true })
  assert.match(both, />Owned ✓<\/button>/)
  assert.match(both, />Want to Play ✓<\/button>/)
  assert.equal((both.match(/disabled=""/g) ?? []).length, 2)
})

test("a pending mutation disables both destinations and identifies its progress", () => {
  const owned = renderResult({}, "owned:2")
  assert.match(owned, />Adding to Owned\.\.\.<\/button>/)
  assert.equal((owned.match(/disabled=""/g) ?? []).length, 2)

  const wishlist = renderResult({}, "wishlist:2")
  assert.match(wishlist, />Adding to Want to Play\.\.\.<\/button>/)
  assert.equal((wishlist.match(/disabled=""/g) ?? []).length, 2)
})

test("duplicate or competing clicks are synchronously rejected", () => {
  const pending = new Set()
  assert.equal(beginAddGameAction(pending, "owned:2"), true)
  assert.equal(beginAddGameAction(pending, "owned:2"), false)
  assert.equal(beginAddGameAction(pending, "wishlist:2"), false)
  assert.deepEqual([...pending], ["owned:2"])

  pending.delete("owned:2")
  assert.equal(beginAddGameAction(pending, "wishlist:2"), true)
})

test("membership updates preserve the search result set and other destination", () => {
  const results = [
    { bgg_id: 2, name: "Heat", year_published: 2022, owned: false, wishlisted: true },
    { bgg_id: 3, name: "Sky Team", year_published: 2023, owned: false, wishlisted: false },
  ]

  const owned = markSearchResultMembership(results, 2, "owned")
  assert.equal(owned.length, 2)
  assert.deepEqual(owned[0], { ...results[0], owned: true })
  assert.equal(owned[1], results[1])

  const wishlisted = markSearchResultMembership(results, 3, "wishlist")
  assert.equal(wishlisted.length, 2)
  assert.deepEqual(wishlisted[1], { ...results[1], wishlisted: true })
  assert.equal(wishlisted[0], results[0])
})

test("identically named editions get distinct accessible names", () => {
  const first = renderResult({ bgg_id: 150145, name: "Skull King", year_published: 2013 })
  const second = renderResult({ bgg_id: 380607, name: "Skull King", year_published: 2023 })
  assert.match(first, /aria-label="Add to Owned: Skull King, 2013"/)
  assert.match(second, /aria-label="Add to Owned: Skull King, 2023"/)
  assert.equal(describeEdition({ name: "Heat: Heavy Rain", year_published: 2023, item_type: "boardgameexpansion" }), "Heat: Heavy Rain, 2023, expansion")
  assert.equal(describeEdition({ name: "Mystery Box" }), "Mystery Box")
})

test("a search result shows its cover, year and publisher, and still works without them", () => {
  const full = renderResult({
    bgg_id: 193065, name: "Branch & Claw", year_published: 2017, item_type: "boardgameexpansion",
    publisher: "Greater Than Games", thumbnail_url: "https://example.com/cover.jpg",
  })
  assert.match(full, /src="https:\/\/example.com\/cover.jpg"/)
  assert.match(full, /2017 · Greater Than Games · Expansion/)
  assert.match(full, /Add to Owned: Branch &amp; Claw, 2017, Greater Than Games, expansion/)
  assert.match(renderResult({ bgg_id: 2, name: "Mystery Box", year_published: null }), /Year unknown/)
})

test("editing the title withdraws results that belong to another title", () => {
  const done = { query: "Flip 7", phase: "done", results: [{ bgg_id: 1, name: "Flip 7" }], error: "" }
  assert.equal(searchAfterEdit(done, " Flip 7 "), done)
  assert.equal(searchAfterEdit(done, "Flip"), IDLE_SEARCH)
  assert.equal(searchAfterEdit(done, ""), IDLE_SEARCH)
  const failed = { query: "Skull King", phase: "error", results: [], error: "Couldn't search" }
  assert.equal(searchAfterEdit(failed, "Skull King"), failed)
})

test("one status line covers loading, counts and no matches", () => {
  assert.equal(searchStatus(IDLE_SEARCH), "")
  assert.equal(searchStatus({ ...IDLE_SEARCH, query: "Flip 7", phase: "loading" }), 'Searching for "Flip 7"…')
  assert.equal(searchStatus({ ...IDLE_SEARCH, query: "Flip 7", phase: "done" }), 'No BoardGameGeek games matched "Flip 7". Try another title.')
  assert.equal(searchStatus({ ...IDLE_SEARCH, query: "Flip 7", phase: "done", results: [{}] }), '1 result for "Flip 7". Best title matches first.')
  assert.match(searchStatus({ ...IDLE_SEARCH, query: "Catan", phase: "done", results: Array(20).fill({}) }), /20 results for "Catan".*more specific/)
  assert.equal(searchStatus({ ...IDLE_SEARCH, query: "Flip 7", phase: "error", error: "x" }), "")
})
