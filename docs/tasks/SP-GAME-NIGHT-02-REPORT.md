# SP-GAME-NIGHT-02 report

**22 December 2026. Claude Code. Worktree `.claude/worktrees/sp-game-night-02`, branch `claude/sp-game-night-02`. Nothing committed, pushed, merged or deployed.**

## Owner summary

**IMPLEMENTATION:** All four fixes are done. Save now finishes a running or paused timer before posting, so one timed session makes one play. A tie for first shows as tied everywhere, matching the server. Impossible manual places are refused by the form and the server. The no-match line is two sentences.
**AUTOMATED CHECKS:** Frontend: 417 unit tests, lint, types, build and PWA check pass. Backend: 789 tests pass (19 skipped by environment) plus timer integrity on Postgres. Browser: the new suite passes 12/12 in Chromium at 390 and 375px, and the related suites pass 45 (56 skipped by their own setup).
**COMPLETED:** Fixes, regression tests, screenshots, feature review, and "Not tonight" v1 (chosen from the review).
**REMAINING RISK:** Phone, WebKit and VoiceOver checks were not run. One older play with impossible places blocks unrelated edits until its places are corrected.
**OWNER DECISIONS (2026-12-22):** "Save as a separate play" removed; ties read "tied" everywhere; the skip window stays at 6 hours.
**FILES:** 21 source and test files, two new e2e specs, the feature review and this report.
**EVIDENCE:** `docs/tasks/SP-GAME-NIGHT-02-evidence/`.
**GIT:** Uncommitted on `claude/sp-game-night-02` from `cace746`, which equals `origin/main` `4b5eb71`.
**NEXT STEP:** Review, then commit and open a PR on request.

## SHAs and ancestry

| Ref | SHA | Note |
|---|---|---|
| Worktree base | `cace746` | Timer branch `claude/sp-timer-live-01-013b4a`, which already contained main `01417eb` |
| `origin/main` now | `4b5eb71` | Merge of PR #79 (timer). Same tree as `cace746` (`git diff cace746 origin/main` is empty) |
| Build 38 source | `0c11e0b` | An ancestor of `cace746` |
| Primary checkout | `d97acd7` | Dirty, left untouched |

The fixes therefore apply to current main as tested. The earlier worry ("timer must merge first") no longer applies.

## Reproduction before the fix (baseline `cace746`)

- **Bug 1:** a probe against the real local backend counted plays for one game: 16 before, 17 after the first
  Save with the timer still `running`, 18 after a second Save, then timer `null`. That is two plays for one
  session.
- The new spec run on the unfixed base failed all 12 tests for the expected reasons: no "Finish and save";
  "shared the win" instead of a draw; no place error; "3 players Adjust" with no full stop.

## Changes

### 1. One timed session makes one play (High)
- `frontend/src/components/collection/PlayLogForm.tsx`: when a matching timer is running or paused, the header
  button reads **Finish and save**. A note explains that saving finishes the timer and adds its time. There is no
  way to save while leaving the timer running (owner decision, 2026-12-22). Save validates everything first, then finishes the timer, then posts once with
  `timer_session_id`. If the finish fails, nothing is posted, the entries stay and the error appears inside the
  note. If the post fails after a finish, the finished duration is kept and Save retries the same play. The
  server deduplicates by `client_id` and `timer_session_id`. The button is disabled while the timer request is
  pending, so a double tap posts once. Nothing retries automatically.
- `frontend/src/live-timer.tsx`: `finish()` returns the finished timer (or null), so Save can check it. The
  timer refreshes after offline plays sync.
- `frontend/src/styles/play-sheet.css`: styles for the note and invalid place fields.

### 2. Ties are consistent (Medium)
- `frontend/src/play-results.ts`: new `playOutcomes()` mirrors the backend resolver: the server's outcome
  when present, rank 1 shared means a draw, equal scored winners draw, co-op and solo use the group result,
  two winning teams draw. The summary headline says "Ann and Ben tied" (all tied) or "Ann and Ben tied for
  first"; a hand-picked shared win still says "shared the win". Group win counts only count wins.
- `PlayResultSummary.tsx` shows "Tied" instead of "Won" for tied players. `plays-feed.ts` shows
  "Tied: Robyn, Pip". Game history, a player's recent plays, head-to-head recent plays and the share card
  ("Tied: …") say "Tied" too; the stats totals keep their "Draws" count. `share-card.ts` and `offline/queued-plays.ts` use the same outcomes. Queued losers now
  show as "loss", matching the server.
- Backend aggregates (stats, insights, player profiles) already used the resolver; no backend change was
  needed. Saved records are not rewritten.

### 3. Impossible places are refused (Medium)
- `backend/services/play_results.py`: every place must be a whole number from 1 to the player count, and at
  least one player must be first. Applies on create and edit. 1, 1, 3 stays valid. BG Stats import already
  falls back to an unranked play if this check fails.
- Form: the same rule, with the error under the player rows, `aria-invalid` and `aria-describedby` on the
  offending fields, and focus moved to the first one. It runs before anything is queued offline.
- Older plays with impossible places still open and can be corrected. Saving any other change to such a play
  is refused until the places are fixed (see decisions).

### 4. No-match punctuation (Low)
- `frontend/src/ui-empty-state.ts` `pickerNoMatchMessage()`, used by `PickerNoMatch.tsx`: "No owned game fits
  every choice for 3 players. Adjust your choices or relax a limit below."

### 5. "Not tonight" v1 (feature chosen from the review)
- `frontend/src/picker-skips.ts` (new): tonight's skipped games, kept in `sessionStorage` on this device only.
  The window runs 6 hours from the first skip; it also ends when the app or tab is closed, and on sign-out or
  an expired session (`App.tsx`). Nothing goes to the server, and no analytics event was added. Shelf,
  rankings, tastes and ownership are unchanged.
- `PickerResult.tsx`: a "Not tonight" text button under Try another, then a status line such as
  "Hanabi skipped for tonight." (or "2 games skipped for tonight.") with "Bring back".
- `PickerView.tsx`: skipped games are left out of the pick, Try another, the "Pick n of m" counter and
  Start over. Bring back works as an undo and shows the last skipped game again. When every match is
  skipped, an "Every match is skipped" screen offers Bring back skipped games, Adjust your choices and
  Start over. The existing `try_another` event still reports the game's position in the server's list.
- `styles/picker.css`: new classes only; no existing rule changed.
- Not included (per the review): the vote shortlist (version 2), the ≤45 time choice and expansions.

## Tests added or changed

- `backend/tests/test_play_results.py`: invalid places, valid tied places, field-size message, negative-score ties.
- `backend/tests/test_play_edit_api.py`: refusal on create and edit, tied places kept, a legacy impossible
  play opens, refuses an unrelated edit and accepts corrected places.
- Frontend unit tests: `play-results`, `offline/queued-plays`, `plays-feed`, `share-card`, `ui-empty-state`.
  Two existing expectations changed because they encoded the bug: a 45–45 tie fixture now expects "tied",
  and a queued loser now expects "loss".
- `frontend/e2e/game-night-02.spec.ts` (new, 12 tests, real local backend and database, no mocked plays):
  running timer with pause and resume, double tap, paused timer and reopen with no separate-play option, failed finish,
  lost finish answer, lost save answer then resync, offline finish and ordinary offline logging, 10–10 ties
  across confirmation, history, feed and player stats, 10–10–7, tiebreak places, rematch, co-op, places 2/9,
  2/2, 0, 1.5, 1–1–3, server refusal, legacy correction, offline refusal, Picker no-match at 375 and 390.
- `frontend/src/picker-skips.test.ts` (6 tests): window start and expiry, repeat skips, bring back, bad or
  missing storage, the status line.
- `frontend/e2e/not-tonight.spec.ts` (new, 3 tests, real local backend): skip, Try another through the rest,
  Start over, reload, Bring back, no server writes; skip every match and bring them back by keyboard;
  six-hour expiry, a new browser session, and sign-out clearing.
- `frontend/e2e/sp-ui-04.spec.ts`: feed winner pattern also accepts "Tied: …". The test that uses it passes in WebKit (iPhone 15).

## Commands and results

| Check | Result | Label |
|---|---|---|
| `npm test` (frontend) | 423 pass, 0 fail | AUTOMATED PASS |
| `npm run lint`, `npx tsc -b --noEmit` | Clean | AUTOMATED PASS |
| `VITE_API_BASE_URL=http://127.0.0.1:8000 npm run build`, `npm run check:pwa` | Pass. Plain `npm run build` fails its post-check without that variable (no `.env` in the worktree); environmental | AUTOMATED PASS |
| `.venv/bin/python -m pytest` focused (play results, edit API, timer and play suites) | 136 pass; play results and edit API rerun after final additions: 71 pass | AUTOMATED PASS |
| Full backend suite on migrated `shelfpick_gn02_test` | 789 pass, 19 skipped (env-gated migration, hardening, retention, timer suites) | AUTOMATED PASS |
| Timer integrity on Postgres (`shelfpick_gn02_timer`) | 5 pass | AUTOMATED PASS |
| `e2e/game-night-02.spec.ts`, Chromium 390 (375 screenshots) | 12/12 pass | BROWSER VIEWPORT PASS |
| Related e2e: play-logging, play-polish, offline-plays, scoresheets, players-places, play-ownership, play-ownership-scoresheets, sp-next, sp-ui-04 | 45 pass, 56 skipped (sp-ui-04 and the suites' own conditional skips) | BROWSER VIEWPORT PASS |
| `e2e/not-tonight.spec.ts`, Chromium 390 (375 screenshots) | 3/3 pass | BROWSER VIEWPORT PASS |
| Picker-related e2e (cover-contrast, dynamic-type, game-night-02, paywall, session-renewal, settings-layout, sp-next, sp-ui-04, sp-ui-04-tabs, sp-ui-05, stats-trends, tonight-ui, ui-layout, ui-polish, ui-refresh, ui-stats, year-recap) | 36 pass, 178 skipped by their own project rules, 1 fail: "Five tabs at AX5" flags "needed." in "No app needed." on Tonight. It fails the same way on untouched `origin/main` in this Chrome stand-in, so it predates this work; WebKit, the suite's usual engine, was not available | BROWSER VIEWPORT PASS (with 1 pre-existing failure) |
| Physical iPhone, Simulator, WebKit, VoiceOver, large text | Not run | NOT TESTED |

Test setup notes:
- Isolated databases `shelfpick_gn02_e2e` (migrated to head `a7c3e9f2b5d8`, built-in scoresheets seeded),
  `shelfpick_gn02_test` and `shelfpick_gn02_timer` in the local Docker Postgres. Left in place; drop on request.
- Playwright expected browser build 1255, which was not installed. The shared browser cache also changed
  during the session (another process left only WebKit). Without downloading anything, a temporary config
  pointed the Chromium projects at the installed Google Chrome 159. The temporary config has been deleted.
- The local fixture scripts only allow named databases. A scratchpad wrapper added the isolated database name
  at runtime; no repo file was changed for this.
- Running the existing e2e suites rewrote 60 committed screenshots under `docs/screenshots/`; those were
  restored with `git checkout`.

## Screenshots (`docs/tasks/SP-GAME-NIGHT-02-evidence/`)

`timer-finish-and-save-390`, `timer-saved-390`, `timer-finish-failed-390`, `timer-offline-375`,
`tie-confirmation-390/375`, `places-2-of-9-390/375`, `picker-no-match-390/375`, `not-tonight-skipped-390/375`, `not-tonight-all-skipped-390/375`, and for the review
`feature-picker-first-390`, `feature-vote-start-390`. Keyboard focus moving to the first invalid place and
the alert role are covered by the spec; zoom and large text were not checked.

## Unresolved decisions

1. **Save as a separate play.** Decided 2026-12-22: removed. Save always finishes a running or paused timer.
2. **Offline with a running timer.** The timer lives on the server, so it cannot finish offline. The form
   keeps the entries and says so, but if the sheet is closed the draft is lost. A persistent draft would be a
   new feature.
3. **Tie wording.** Decided 2026-12-22: "tied". "Ann and Ben tied" when every player tied, "tied for first"
   otherwise, "Tied" on rows and "Tied: …" in the feed and share card. Stats totals still count "Draws".
4. **Legacy impossible places.** Existing plays are not rewritten. Editing one requires correcting its places
   first. An automatic clean-up would be a data rewrite and needs approval.
5. **Not tonight window.** Decided 2026-12-22: stays at 6 hours from the first skip.
6. **Team places** are not validated in the form (only imports set them). Left as is.

## Integration risks

- Fixes are uncommitted in a worktree. Main has not moved past this base, so a PR from this branch applies
  cleanly today.
- The primary checkout (`sp-ui-08-five-tab-polish`, `d97acd7`) is behind main and dirty; it was not touched.
- Older unmerged branches (QA counted ten) may touch the play form, results or Picker copy and would conflict.
- Native builds still need the usual phone check of the play sheet, especially "Finish and save" next to long
  game titles at 375px (the title truncates heavily).

## Process notes

- Broken shared references: `pluto-standards/standards/DEVELOPMENT-WORKFLOW.md` and
  `templates/CODEX-TASK.md` are still missing.
- Temporary items left for cleanup on request: the `frontend/node_modules` and `backend/.venv` symlinks to
  the primary checkout (untracked, not to commit) and the three isolated databases.
