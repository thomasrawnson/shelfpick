# SP-GAME-NIGHT-02 feature review

**22 December 2026. For Tom's selection.**

**Decision (22 December 2026):** Tom chose "Not tonight" version 1. It is built in the same worktree
(see the report). Versions 2, the ≤45 time choice and expansions are not started.

Tested on branch `claude/sp-game-night-02` (base `cace746`), local backend and isolated database
`shelfpick_gn02_e2e`, Chromium at 390px, account `local-pro@shelfpick.app` (6 owned games). One QA session
is treated as a hypothesis about demand, not proof.

## Decision table

| Rank | Proposal | Recommendation | Confidence | Effort | Schema change |
|---|---|---|---|---|---|
| 1 | Exclude a game for tonight | **Build, small version** | Medium-high | S (2–3 days with tests) | None |
| 2 | Reserve setup and teaching time | **Simplify** to finer time choices, no reserve control | Medium | XS (half a day) | None |
| 3 | Record expansions with a base game | **Defer** | High that it should wait | M–L (1–2 weeks) | Yes, migration |

**Do first:** "Not tonight" in the solo Picker (version 1 below). It is the only proposal where the app
actively works against the host today, it needs no migration or new tracking, and it is reversible.
Doing none of the three is also reasonable if the play-record fixes and the open release work come first.

## What the app does today (tried in the app and read in the code)

| Scenario | Already possible | Hard to discover | Missing |
|---|---|---|---|
| Skip a title for tonight | Try another moves down the ranked list ("Pick 2 of 6"). Something different favours neglected games. A game the group *logged* recently is scored lower. | Nothing tells the host that Try another is not remembered. | Start over with the same choices puts the skipped game first again (tried: Hanabi, then Harbour Council, then Hanabi again). The vote shortlist has only Choose per game, no remove. A game played elsewhere is not known at all. |
| 60 minutes, two newcomers | Time limits ≤15, ≤30, ≤60, ≤90, ≤120 or Any. Picking ≤30 leaves teaching room. | None. | No step between 30 and 60. When a limit is set, games with no known length are left out. Box times say nothing about teaching. |
| Catan with the 5–6 player extension | Log a Catan play with 5 or 6 players and type the details nowhere (plays have no notes). | None. | Plays have no expansion link or notes field. Expansions are blocked from being logged on their own ("Expansions can't be logged on their own yet."). The catalogue stores only an "is expansion" flag, not which base game an expansion belongs to. BG Stats play import ignores expansion data. |

## 1. Exclude a game for tonight: build, small version

**Rationale.** The host's intent ("not this one tonight") is lost on every rerun, so the Picker keeps
offering a game the table has refused. That erodes trust in the pick, the product's core moment. It is
cheap, local and easy to undo.

**Smallest useful version.**
- Version 1, solo Picker: a "Not tonight" action on the result card. Skipped games are left out of Try
  another and of Start over until the session ends. A small line under the result, "1 game skipped tonight.
  Undo", restores them (one tap restores all; per-game undo only if testers ask).
- Session boundary: kept in memory for the open Tonight screen and in `sessionStorage`, cleared when the app
  is closed, after 6 hours from the first skip, or on sign-out, whichever comes first. Built with 6 hours;
  the owner kept 6 hours on 2026-12-22.
- Version 2, vote shortlist: a remove action per shortlisted game before the vote opens. Needs a small API
  option on the game-night recommendations call to leave out given games so the list refills to 5 (server
  cap is 5). No schema change. Once a vote is open, the shortlist is frozen so every guest votes on the same
  games.
- Permanent tastes, rankings, ownership and the shelf stay unchanged. Nothing is stored on the server.

**Dependencies.** None for version 1. Version 2 depends on the game-night API option.

**Risks.** Hidden state can surprise ("why isn't X showing?"): mitigated by the visible "skipped" line and
by the no-match screen naming skipped games as a reason. Excluding everything leaves no match: show the
no-match screen with "Bring back skipped games". Do not add new analytics events in this feature without a
separate tracking decision.

**Acceptance examples.**
1. 4 players, ≤60: first pick Hanabi. Tap Not tonight: Harbour Council shows. Start over with the same
   choices: Hanabi does not appear. Tap Undo: Hanabi is first again.
2. Skip every match: the no-match screen offers to bring skipped games back; it does not suggest relaxing
   limits first.
3. Close and reopen the app (or wait past the boundary): nothing is skipped.
4. Shelf, rankings and Stats are identical before and after skipping.
5. (Version 2) Remove one of five shortlisted games before the vote: the list refills to five; after the
   vote opens, no remove actions are shown.

**Demand test.** Ask the next two playtest groups to run a full night with the current build and count how
often a refused game reappears. With owner approval, read the existing `try_another` and `start_over` picker
events for runs where the same first pick appears twice in one evening (existing data; no new tracking).

## 2. Reserve setup and teaching time: simplify

**Rationale.** A "reserve 15 minutes" control adds a step and a calculation the host can do faster by
choosing a shorter limit. The real gap is the jump from 30 to 60 minutes: with 45 minutes left after
teaching, the host must choose ≤30 (too strict) or ≤60 (too long). Predicting teaching time from complexity
or player experience would be an unsupported duration estimate.

**Smallest useful version.** Add a ≤45 time choice (and consider ≤75), keeping the current row of chips.
No reserve field, no newcomer toggle, no duration predictions. Unknown-length games keep the current rule.

**Dependencies.** None. The backend already takes any minute limit; the no-match "relax time" guidance
should step to the next choice, which needs checking with the new value.

**Risks.** Seven chips may wrap at 375px: check the row at 375 and 390 and with large text. Slightly more
choice on the first screen.

**Acceptance examples.**
1. 4 players, ≤45: a 45-minute game is offered; a 60-minute game is not.
2. ≤45 with no match: "relax time" offers ≤60.
3. The time row fits on one or two tidy lines at 375px and with large text.
4. Any and ≤15 behave as before.

**Demand test.** In the next playtests, ask hosts with newcomers which time they chose and whether the pick
fit the real evening. If nobody misses a 45-minute step, drop it.

**Alternative.** Defer entirely if the first-screen row is already considered full.

## 3. Record expansions with a base game: defer

**Rationale.** Every version needs a schema change and a migration (plays have no notes or expansion
field), which this handoff cannot make. Doing it properly also needs the base-to-expansion relationship
from BoardGameGeek, which ShelfPick does not store today, and decisions on editions (Catan has several
"5–6 Player Extensions" for different editions), borrowed copies and several expansions per play. The QA
scenario is one session.

**Smallest useful version when it is picked up.**
- Record only: on a play, "Played with" lists zero or more expansions chosen from that base game's known
  expansions (or found by search), stored in a `play_expansions` link table. One play, one play count; the
  expansion is not added to the shelf and does not imply ownership.
- Player counts and Picker eligibility unchanged. Capacity changes are a separate, later decision and must
  never be inferred from "is expansion".
- Covers create, edit, offline queue and sync, history and share card display. Export and BG Stats import
  mapping come later or in the same slice by decision.

**Dependencies.** Migration (owner gate). Storing BGG expansion links for owned base games (catalogue refresh
work, BGG licence and rate limits). Offline queue payload change.

**Risks.** Migration and production data changes; BGG catalogue calls; edition ambiguity producing wrong
links; a bigger play form on a phone.

**Acceptance examples (for later).**
1. Log Catan, 6 players, with "5–6 Player Extension" at a friend's house: one Catan play; Catan's play count
   rises by one; the extension is not on the shelf.
2. Edit the play to remove the extension: the play keeps its id and results.
3. Log offline with an expansion: after sync, one play with the expansion attached.
4. Picker for 6 players does not offer base Catan because of the logged extension.

**Demand test.** Ask playtesters how often they play with expansions and whether a short typed note would be
enough; count expansion entries in BG Stats exports that users bring to import. A general "notes" field may
cover most of the need at lower cost and is worth comparing first.

## Proposed sequence for selection

1. **Now:** Not tonight, version 1 (solo Picker). Frontend only.
2. **Next, if the playtest confirms it:** Not tonight, version 2 (vote shortlist) and the ≤45 time choice.
3. **Later, with a migration window:** decide between a plain play note and linked expansions, then build the
   record-only version.
