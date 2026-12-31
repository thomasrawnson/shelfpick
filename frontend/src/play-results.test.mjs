import assert from "node:assert/strict"
import { after, before, test } from "node:test"
import { createServer } from "vite"

let server
let results

before(async () => {
  server = await createServer({ server: { middlewareMode: true }, appType: "custom" })
  results = await server.ssrLoadModule("/src/play-results.ts")
})

after(async () => { await server?.close() })

const draft = (name, extra = {}) => ({ ...results.emptyDraft(name), ...extra })

test("co-op needs a result and sends no winners", () => {
  const players = [draft("Alex"), draft("Sam")]
  assert.equal(results.buildResult("cooperative", players, "", "").ok, false)
  const built = results.buildResult("cooperative", players, "won", "")
  assert.equal(built.ok, true)
  assert.deepEqual(built.result, { outcome_type: "cooperative", coop_result: "won", solo_opponent_score: null, solo_difficulty: null })
  assert.ok(built.participants.every((participant) => participant.is_winner === false))
})

test("team play marks every member of the winning team", () => {
  const players = [
    draft("A", { team: "Red" }),
    draft("B", { team: "red" }),
    draft("C", { team: "Blue" }),
  ]
  const built = results.buildResult("team", players, "", "Red")
  assert.deepEqual(built.participants.map((participant) => participant.is_winner), [true, true, false])
  assert.equal(results.buildResult("team", [draft("A", { team: "Red" }), draft("B", { team: "Red" })], "", "").ok, false)
  assert.equal(results.buildResult("team", [draft("A", { team: "Red" }), draft("B")], "", "").ok, false)
})

test("places derive winners and must be complete", () => {
  const built = results.buildResult(
    "competitive",
    [draft("A", { rank: "1" }), draft("B", { rank: "1" }), draft("C", { rank: "3" })],
    "",
    "",
  )
  assert.deepEqual(built.participants.map((participant) => participant.is_winner), [true, true, false])
  assert.equal(results.buildResult("competitive", [draft("A", { rank: "1" }), draft("B")], "", "").ok, false)
  assert.equal(results.buildResult("competitive", [draft("A", { rank: "0" }), draft("B", { rank: "1" })], "", "").ok, false)
})

test("unranked competitive plays keep the winner checkbox", () => {
  const built = results.buildResult("competitive", [draft("A", { isWinner: true }), draft("B")], "", "")
  assert.deepEqual(built.participants.map((participant) => participant.is_winner), [true, false])
})

test("rematch keeps players, teams, type and location but no results", () => {
  const prefill = results.rematchPrefill({
    id: 1,
    outcome_type: "team",
    coop_result: null,
    location: "Cafe",
    participants: [
      { id: 1, name: "A", team: "Red", score: 3, is_winner: true, outcome: "win" },
      { id: 2, name: "B", team: "Blue", score: 1, is_winner: false, outcome: "loss" },
    ],
  })
  assert.deepEqual(prefill, {
    outcomeType: "team",
    location: "Cafe",
    names: ["A", "B"],
    teams: ["Red", "Blue"],
    difficulty: "",
  })
})

// --- Results summary (SP-PLAY-POLISH-01) ---

let nextId = 1
const played = (outcome_type, participants, extra = {}) => ({
  id: nextId++,
  played_at: "2026-12-01T12:00:00Z",
  player_count: participants.length,
  duration_minutes: null,
  location: null,
  source: "manual",
  outcome_type,
  coop_result: null,
  ...extra,
  participants: participants.map(([name, score, is_winner = false, more = {}], index) => ({
    id: index + 1, name, score, is_winner, outcome: is_winner ? "win" : "loss", team: null, rank: null, role: null, ...more,
  })),
})
const badges = (summary) => Object.fromEntries(summary.rows.map((row) => [row.name, row.badge]))

test("first-ever play: the top scorer gets Top score and everyone else a personal best", () => {
  const play = played("competitive", [["Dad", 30], ["Mum", 51], ["Sister", 50], ["Tom", 64, true]])
  const summary = results.playSummary(play, "highest", [play])
  assert.equal(summary.headline, "Tom won")
  assert.deepEqual(badges(summary), { Dad: "personal", Mum: "personal", Sister: "personal", Tom: "top" })
  // The rows already say everything about a group's first play.
  assert.equal(summary.group, null)
  assert.deepEqual(summary.allTimeBest, { score: 64, names: ["Tom"], isNew: true, previous: null })
})

test("highest wins: only beaten scores are bests, and Top score needs the account record", () => {
  const before = played("competitive", [["Ann", 40, true], ["Ben", 30], ["Cat", 20], ["Dan", 35]])
  const play = played("competitive", [["Ann", 38], ["Ben", 39], ["Cat", 41, true], ["Dan", 35]], { })
  play.participants.forEach((participant, index) => { participant.rank = [3, 2, 1, 4][index] })
  const summary = results.playSummary(play, "highest", [play, before])
  assert.deepEqual(summary.rows.map((row) => row.name), ["Cat", "Ben", "Ann", "Dan"])
  assert.deepEqual(summary.rows.map((row) => row.place), [1, 2, 3, 4])
  assert.deepEqual(badges(summary), { Cat: "top", Ben: "personal", Ann: null, Dan: null })
})

test("lowest wins: best means lowest", () => {
  const before = played("competitive", [["Ann", 12, true], ["Ben", 20]])
  const play = played("competitive", [["Ann", 15], ["Ben", 11, true]])
  const summary = results.playSummary(play, "lowest", [before, play])
  assert.deepEqual(summary.rows.map((row) => row.name), ["Ben", "Ann"])
  assert.deepEqual(badges(summary), { Ben: "top", Ann: null })
  assert.deepEqual(summary.rows.map((row) => row.best), [11, 12])
  assert.deepEqual(summary.allTimeBest, { score: 11, names: ["Ben"], isNew: true, previous: { score: 12, names: ["Ann"] } })
})

test("ties: equalling an earlier best is not a new one; players tied for a new record share Top score", () => {
  const before = played("competitive", [["Ann", 40, true], ["Ben", 30]])
  const equal = played("competitive", [["Ann", 40, true], ["Ben", 25]])
  const matched = results.playSummary(equal, "highest", [before, equal])
  assert.deepEqual(badges(matched), { Ann: null, Ben: null })
  assert.deepEqual(matched.allTimeBest, { score: 40, names: ["Ann"], isNew: false, previous: null })
  // The server records an equal top score as a draw for both (SP-GAME-NIGHT-02).
  const record = played("competitive", [["Ann", 45, true, { outcome: "draw" }], ["Ben", 45, true, { outcome: "draw" }]])
  const summary = results.playSummary(record, "highest", [before, record])
  assert.equal(summary.headline, "Ann and Ben tied")
  assert.deepEqual(badges(summary), { Ann: "top", Ben: "top" })
})

test("co-operative plays get the group result and no score marks", () => {
  const before = played("cooperative", [["Ann", 10, true], ["Ben", 10, true]], { coop_result: "won" })
  const play = played("cooperative", [["Ann", 14, false], ["Ben", 14, false]], { coop_result: "lost" })
  const summary = results.playSummary(play, "highest", [before, play])
  assert.equal(summary.headline, "The group lost")
  assert.deepEqual(badges(summary), { Ann: null, Ben: null })
  assert.equal(summary.allTimeBest, null)
  assert.equal(summary.group.plays, 2)
  assert.equal(summary.group.players[0].wins, 1)
})

test("plain scores against other kinds: a team play's scores never count for a competitive best", () => {
  const team = played("team", [["Ann", 90, true, { team: "Red" }], ["Ben", 10, false, { team: "Blue" }]])
  const play = played("competitive", [["Ann", 50, true], ["Ben", 40]])
  const summary = results.playSummary(play, "highest", [team, play])
  assert.deepEqual(badges(summary), { Ann: "top", Ben: "personal" })
  assert.equal(summary.group, null)
  assert.equal(results.playSummary(team, "highest", [team]).headline, "Red won")
})

test("plays without scores show the result and order but no marks or averages", () => {
  const play = played("competitive", [["Ann", null], ["Ben", null, true]])
  const summary = results.playSummary(play, "highest", [play])
  assert.deepEqual(summary.rows.map((row) => row.name), ["Ben", "Ann"])
  assert.deepEqual(badges(summary), { Ann: null, Ben: null })
  assert.equal(summary.allTimeBest, null)
  const again = results.playSummary(play, "highest", [play, played("competitive", [["Ann", null], ["Ben", null, true]])])
  assert.deepEqual(again.group.players.map((player) => [player.wins, player.average]), [[2, null], [0, null]])
})

test("group figures use only this exact group of names, matched without case or spacing", () => {
  const sameGroup = played("competitive", [["tom ", 20, true], ["MUM", 10]])
  const otherGroup = played("competitive", [["Tom", 99, true], ["Mum", 1], ["Dad", 5]])
  const play = played("competitive", [["Tom", 30, true], ["Mum", 25]])
  const summary = results.playSummary(play, "highest", [otherGroup, sameGroup, play])
  assert.equal(summary.group.plays, 2)
  assert.deepEqual(summary.group.players, [
    { name: "Tom", wins: 2, average: 25 },
    { name: "Mum", wins: 0, average: 17.5 },
  ])
  // Tom's 99 in the bigger group still holds the game's top score.
  assert.deepEqual(badges(summary), { Tom: null, Mum: "personal" })
  assert.deepEqual(summary.allTimeBest, { score: 99, names: ["Tom"], isNew: false, previous: null })
  // Each player's own best counts every group they played with.
  assert.deepEqual(summary.rows.map((row) => [row.name, row.best]), [["Tom", 99], ["Mum", 25]])
})

test("a player renamed between plays starts fresh under the new name", () => {
  const before = played("competitive", [["Mom", 60, true], ["Tom", 30]])
  const play = played("competitive", [["Mum", 40, true], ["Tom", 35]])
  const summary = results.playSummary(play, "highest", [before, play])
  assert.deepEqual(badges(summary), { Mum: "personal", Tom: "personal" })
  assert.equal(summary.group, null)
})

test("without the account's plays, the summary keeps places and scores but hides stats", () => {
  const play = { outcome_type: "competitive", coop_result: null, participants: [
    { name: "Ann", score: 3, is_winner: false, rank: 2 }, { name: "Ben", score: 9, is_winner: true, rank: 1 },
  ] }
  const summary = results.playSummary(play, "highest", null)
  assert.equal(summary.statsShown, false)
  assert.equal(summary.group, null)
  assert.deepEqual(summary.rows.map((row) => [row.name, row.place, row.score, row.badge]), [["Ben", 1, 9, null], ["Ann", 2, 3, null]])
})

test("summary rows carry the saved player once the server has matched the name", () => {
  const play = { outcome_type: "competitive", coop_result: null, participants: [
    { name: "Ann", score: 3, is_winner: false, player_id: 4 }, { name: "Ben", score: 9, is_winner: true },
  ] }
  const summary = results.playSummary(play, "highest", null)
  assert.deepEqual(summary.rows.map((row) => [row.name, row.playerId]), [["Ben", null], ["Ann", 4]])
})

test("solo plays name the player and get no group table", () => {
  const before = played("solo", [["Ann", 50]], { coop_result: "won" })
  const play = played("solo", [["Ann", 70]], { coop_result: "won" })
  const summary = results.playSummary(play, "highest", [before, play])
  assert.equal(summary.headline, "Ann won")
  assert.deepEqual(badges(summary), { Ann: "top" })
  assert.equal(summary.group, null)
})

test("a solo play keeps the automa's score without making it a player", () => {
  const built = results.buildResult("solo", [draft("Ann", { score: "62" })], "won", "", "-4")
  assert.equal(built.result.solo_opponent_score, -4)
  assert.equal(built.participants.length, 1)
  assert.equal(results.buildResult("solo", [draft("Ann")], "", "", "").result.solo_opponent_score, null)
  assert.equal(results.buildResult("solo", [draft("Ann")], "", "", "abc").ok, false)
  // A score typed before switching away from Solo is not sent.
  assert.equal(results.buildResult("competitive", [draft("Ann"), draft("Ben")], "", "", "40").result.solo_opponent_score, null)

  const play = played("solo", [["Ann", 62]], { coop_result: "won", solo_opponent_score: 0 })
  assert.equal(results.playSummary(play, "highest", [play]).automaScore, 0)
  assert.equal(results.draftsFromPlay(play).automaScore, "0")
})

test("summary history needs the saved play and a complete list", () => {
  const play = played("competitive", [["Ann", 1]])
  assert.equal(results.summaryHistory({ play_count: 1, recent_plays: [play] }, play.id).length, 1)
  assert.equal(results.summaryHistory({ play_count: 2, recent_plays: [play] }, play.id), null)
  assert.equal(results.summaryHistory({ play_count: 1, recent_plays: [play] }, play.id + 1000), null)
  assert.equal(results.summaryHistory(null, play.id), null)
})

// --- SP-GAME-NIGHT-02: ties and impossible places ---

test("impossible manual places are refused and name the rows at fault", () => {
  const ranks = (...values) => values.map((rank, index) => draft(`P${index}`, { rank }))
  const second = results.buildResult("competitive", ranks("2", "9"), "", "")
  assert.equal(second.ok, false)
  assert.equal(second.error, "Places must be whole numbers from 1 to 2 for 2 players.")
  assert.deepEqual(second.players, [1])
  const noFirst = results.buildResult("competitive", ranks("2", "2"), "", "")
  assert.equal(noFirst.ok, false)
  assert.match(noFirst.error, /place 1/)
  assert.deepEqual(noFirst.players, [0, 1])
  assert.deepEqual(results.buildResult("competitive", ranks("0", "1"), "", "").players, [0])
  assert.deepEqual(results.buildResult("competitive", ranks("1.5", "1"), "", "").players, [0])
  assert.deepEqual(results.buildResult("competitive", ranks("1", "3"), "", "").players, [1])
  for (const valid of [["1", "1", "3"], ["1", "2"], ["2", "1"], ["1", "1"], ["1", "2", "2"]]) {
    const built = results.buildResult("competitive", ranks(...valid), "", "")
    assert.equal(built.ok, true, valid.join(","))
    assert.deepEqual(built.participants.map((p) => p.rank), valid.map(Number))
  }
  // Unranked plays and partial-free rules are unchanged.
  assert.equal(results.buildResult("competitive", [draft("A"), draft("B")], "", "").ok, true)
})

test("outcomes follow the server: a tie for first is a draw, by scores or by places", () => {
  const competitive = (participants) => ({ outcome_type: "competitive", coop_result: null, participants })
  const p = (score, is_winner, extra = {}) => ({ score, is_winner, ...extra })
  assert.deepEqual(results.playOutcomes(competitive([p(10, true), p(10, true)])), ["draw", "draw"])
  assert.deepEqual(results.playOutcomes(competitive([p(10, true, { rank: 1 }), p(10, true, { rank: 1 }), p(7, false, { rank: 3 })])),
    ["draw", "draw", "loss"])
  // An explicit tiebreak: equal scores, but places decide.
  assert.deepEqual(results.playOutcomes(competitive([p(10, true, { rank: 1 }), p(10, false, { rank: 2 })])), ["win", "loss"])
  // Winners chosen by hand without scores share the win.
  assert.deepEqual(results.playOutcomes(competitive([p(null, true), p(null, true), p(null, false)])), ["win", "win", "loss"])
  assert.deepEqual(results.playOutcomes(competitive([p(5, false), p(3, false)])), ["unknown", "unknown"])
  assert.deepEqual(results.playOutcomes({ outcome_type: "cooperative", coop_result: "won", participants: [p(null, false), p(null, false)] }), ["win", "win"])
  assert.deepEqual(results.playOutcomes({ outcome_type: "solo", coop_result: "lost", participants: [p(3, false)] }), ["loss"])
  const team = (a, b) => ({ outcome_type: "team", coop_result: null, participants: [
    p(null, a, { team: "Red" }), p(null, a, { team: "red " }), p(null, b, { team: "Blue" }),
  ] })
  assert.deepEqual(results.playOutcomes(team(true, false)), ["win", "win", "loss"])
  assert.deepEqual(results.playOutcomes(team(true, true)), ["draw", "draw", "draw"])
  // The server's own answer is used when the play carries one.
  assert.deepEqual(results.playOutcomes(competitive([{ ...p(4, true), outcome: "win" }, { ...p(4, true), outcome: "win" }])), ["win", "win"])
})

test("the saved-play summary shows a 10-10 tie as a draw and credits neither player a win", () => {
  const sent = {
    outcome_type: "competitive", coop_result: null,
    participants: [{ name: "Robyn", score: 10, is_winner: true, rank: 1 }, { name: "Pip", score: 10, is_winner: true, rank: 1 }],
  }
  const quick = results.playSummary(sent, "highest", null)
  assert.equal(quick.headline, "Robyn and Pip tied")
  assert.deepEqual(quick.rows.map((row) => [row.name, row.place, row.outcome]), [["Robyn", 1, "draw"], ["Pip", 1, "draw"]])
  const saved = played("competitive", [["Robyn", 10, true, { rank: 1, outcome: "draw" }], ["Pip", 10, true, { rank: 1, outcome: "draw" }]])
  const earlier = played("competitive", [["Robyn", 12, true], ["Pip", 8]])
  const summary = results.playSummary(saved, "highest", [saved, earlier])
  assert.deepEqual(summary.group.players.map((player) => [player.name, player.wins]), [["Robyn", 1], ["Pip", 0]])
  // Shared first place still earns the score badges.
  assert.deepEqual(badges(results.playSummary(saved, "highest", [saved])), { Robyn: "top", Pip: "top" })
})

test("a three-player 10-10-7 summary: two tie for first, the third lost", () => {
  const sent = {
    outcome_type: "competitive", coop_result: null,
    participants: [
      { name: "Sam", score: 7, is_winner: false, rank: 3 },
      { name: "Robyn", score: 10, is_winner: true, rank: 1 },
      { name: "Pip", score: 10, is_winner: true, rank: 1 },
    ],
  }
  const summary = results.playSummary(sent, "highest", null)
  assert.equal(summary.headline, "Robyn and Pip tied for first")
  assert.deepEqual(summary.rows.map((row) => [row.name, row.outcome]), [["Robyn", "draw"], ["Pip", "draw"], ["Sam", "loss"]])
})

test("team draws and resolved ties keep their meaning in the headline", () => {
  const teams = { outcome_type: "team", coop_result: null, participants: [
    { name: "A", score: null, is_winner: true, team: "Red" }, { name: "B", score: null, is_winner: true, team: "Blue" },
  ] }
  assert.equal(results.playSummary(teams, "highest", null).headline, "Red and Blue tied")
  const tiebreak = { outcome_type: "competitive", coop_result: null, participants: [
    { name: "Robyn", score: 10, is_winner: true, rank: 1 }, { name: "Pip", score: 10, is_winner: false, rank: 2 },
  ] }
  assert.equal(results.playSummary(tiebreak, "highest", null).headline, "Robyn won")
})

test("negative scores tie for first the same way, whichever direction wins", () => {
  const competitive = (scores, winners) => ({ outcome_type: "competitive", coop_result: null,
    participants: scores.map((score, index) => ({ score, is_winner: winners[index], team: null, rank: null })) })
  const highest = results.autoWinners(["-3", "-3", "-5"], "highest")
  assert.deepEqual(highest, [true, true, false])
  assert.deepEqual(results.playOutcomes(competitive([-3, -3, -5], highest)), ["draw", "draw", "loss"])
  const lowest = results.autoWinners(["-5", "-5", "-3"], "lowest")
  assert.deepEqual(lowest, [true, true, false])
  assert.deepEqual(results.playOutcomes(competitive([-5, -5, -3], lowest)), ["draw", "draw", "loss"])
  assert.deepEqual(results.playOutcomes(competitive([-2, -4], results.autoWinners(["-2", "-4"], "highest"))), ["win", "loss"])
})

test("solo difficulty is saved, carried to a rematch and shown in the headline", () => {
  const built = results.buildResult("solo", [draft("Ann")], "won", "", "", " Hard ")
  assert.equal(built.result.solo_difficulty, "Hard")
  assert.equal(results.buildResult("solo", [draft("Ann")], "won", "").result.solo_difficulty, null)
  // A level chosen before switching away from Solo is not sent.
  assert.equal(results.buildResult("cooperative", [draft("Ann")], "won", "", "", "Hard").result.solo_difficulty, null)
  const play = played("solo", [["Ann", 62]], { coop_result: "lost", solo_difficulty: "Hard" })
  assert.equal(results.playSummary(play, "highest", null).headline, "Ann lost on Hard")
  assert.equal(results.draftsFromPlay(play).difficulty, "Hard")
  assert.equal(results.rematchPrefill(play).difficulty, "Hard")
})

test("difficulty choices start with the levels used at this game", () => {
  assert.deepEqual(results.difficultyChoices([]), ["Easy", "Normal", "Hard"])
  assert.deepEqual(
    results.difficultyChoices([{ solo_difficulty: "Automa Eagle" }, { solo_difficulty: null }, { solo_difficulty: "hard" }, {}]),
    ["Automa Eagle", "hard", "Easy", "Normal"],
  )
})

test("plays waiting on the device join the solo levels", () => {
  const levels = [{ difficulty: "Hard", plays: 1, wins: 0, losses: 1 }, { difficulty: null, plays: 1, wins: 1, losses: 0 }]
  const added = results.addSoloLevels(levels, [
    { outcome_type: "solo", coop_result: "won", solo_difficulty: "hard" },
    { outcome_type: "solo", coop_result: null, solo_difficulty: "Easy" },
    { outcome_type: "competitive", coop_result: null },
  ])
  assert.deepEqual(added.map((level) => [level.difficulty, level.plays, level.wins, level.losses]), [
    ["Hard", 2, 1, 1], ["Easy", 1, 0, 0], [null, 1, 1, 0],
  ])
  assert.equal(levels[0].plays, 1)
  assert.deepEqual(added.map(results.levelWinRate), ["50%", "—", "100%"])
})
