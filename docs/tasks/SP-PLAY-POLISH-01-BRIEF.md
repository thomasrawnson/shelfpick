# SP-PLAY-POLISH-01 — Game-night logging polish: results screen, home place, start player

**Status** Proposed implementation brief, 21 December 2026. Documentation only. No implementation, Git, deployment or production authority granted.

| Field | Direction |
|---|---|
| Repo | `~/Developer/pluto-night-labs/apps/shelfpick` |
| Baseline | `codex/sp-play-ownership-01` at `63a2787` (draft PR #75, itself stacked on #74). This work changes the save confirmation that PR #75 changed. Verify the integration base before building. Preserve the dirty primary checkout. |
| Branch | Proposed `codex/sp-play-polish-01` in an isolated worktree |
| Evidence | [Playtest notes and screenshots](../playtest-2026-12-21/README.md), Images 1–3 |
| Track | Fast Track: frontend presentation plus read-only, account-scoped data. No migration, no entitlement change. Stop and report if either becomes necessary. |
| Model plan | Claude Code: Opus (medium effort) as lead for the screen design, data rules and final diff review. Sonnet workers for components, tests and Playwright, at most 3 at once on separate files. |

## Player outcome

When we finish a game I see who won, everyone's place and score, and who just set a personal best, so the moment feels like an ending. When I log a play at home, the place is already filled in, and the app can pick who goes first.

## Owner decisions (approved by Tom, 21 December 2026)

1. The results summary and personal bests are **Free**. Pro-only Stats (records, head-to-head) stay as they are.
2. The home place is **saved on this device** (Capacitor Preferences and web storage), not on the account. That avoids a migration; it does not follow you to a second device.
3. The chosen start player is **not saved** with the play. Saving it, for a later "first-player win rate", needs a new play field and is a separate task.

## In scope

**1. Results after saving (Image 1 against Image 2)**
- Replace the empty "Play saved" space with a summary of the play just saved:
  - the winner, or the shared or co-operative result;
  - every player's place and score, in finishing order;
  - a "Personal best" mark for a player whose score is their best at this game. For lowest-wins sheets, best means lowest.
  - a "Top score" mark for the highest score ever recorded at this game on the account, when it was set in this play;
  - for this exact group of player names at this game: plays, and each player's wins, average and best score.
- Keep Rematch, Send to BG Stats, Done and, from PR #75, Add to Owned.
- Work for plays logged with plain scores, scoresheets, teams, co-operative results and no scores.
- Offline: a play saved on the device shows its place and score from the form. Bests and group figures are hidden, with "Stats appear once this play syncs".
- Bests and group figures come from the account's own plays of this game, scoped to the signed-in user. If the existing game-history response can't supply them, add a read-only field or endpoint. No schema change.

**2. Home place (Image 3)**
- A "Home place" field in Settings.
- A new play's place is filled with, in order: that game's last place (current behaviour), else the home place, else empty. Editing a play never overwrites its saved place.

**3. Start player (Image 3)**
- A "Pick start player" button by the players list, active with two or more named players.
- It picks one at random, with a short animation that respects Reduce Motion, and marks that player "Goes first" in the form.
- It can be picked again. Removing or renaming that player clears the mark. Nothing about it is saved.

## Out of scope

- Saving the start player, or any new play field, migration or entitlement change.
- Changing Stats tab screens or Pro gating.
- Timer changes (see `SP-TIMER-LIVE-01`).
- Share images, photos, comments or tags on plays.
- Any App Store, deployment or production work.

## Acceptance criteria

1. Unit tests cover personal-best, top-score and group-figure rules: highest-wins, lowest-wins, ties, co-operative, plain scores, first-ever play, and players renamed between plays.
2. A server test shows the summary data reads only the signed-in user's plays (account isolation), and that a play by another account never counts.
3. Playwright, local backend: log a four-player play where two players beat earlier scores; the summary shows the winner, order, scores and the right badges. Rematch then starts a clean play.
4. Playwright: an offline save shows the summary without bests and the sync note, and syncs once.
5. Playwright: with a home place set, a first play of a new game is pre-filled with it; a game with an earlier place keeps that place; editing a play keeps its place.
6. Playwright: Pick start player marks exactly one named player, can repeat, and the mark clears when that player is removed. With Reduce Motion, no animation runs.
7. Captures at 375×667, 390×844 and 430×932, light and dark, with large text, in a fresh folder `docs/screenshots/sp-play-polish-01/`.

## Done means

`CORE.md` definition of done: the documented checks pass, the report is written, and the branch is committed and not pushed unless asked. Physical-iPhone, VoiceOver and owner acceptance are recorded separately and never inferred from Simulator or browser runs. Only Tom can judge whether the summary feels right at the table.

## Copyable prompt

```text
Task SP-PLAY-POLISH-01 in ~/Developer/pluto-night-labs/apps/shelfpick. Read the full brief first:
docs/tasks/SP-PLAY-POLISH-01-BRIEF.md, with the screenshots in docs/playtest-2026-12-21/ (Images 1–3).

Before building, read AGENTS.md and the files it names (pluto-standards CORE.md, DEVELOPMENT-WORKFLOW.md,
the Pluto testing policy), then DESIGN.md and ROADMAP.md. ShelfPick has no GAME.md or CODE_STYLE.md: use
DESIGN.md, AGENTS.md and the existing code as the style reference.

Work in a new worktree on branch codex/sp-play-polish-01, cut from codex/sp-play-ownership-01 at 63a2787
after confirming that is still the right base. Preserve the dirty primary checkout. Do not push, deploy,
or touch production, App Store Connect or credentials.

Build exactly the three In scope items with the three owner-decision defaults in the brief (Free summary,
home place on the device, start player not saved). Stop and report instead of adding a migration, a new
play field or an entitlement change. If anything in the brief is unclear, ask rather than guess.

Model plan: Opus at medium effort leads (screen design, best/group rules, final diff review). Sonnet
workers write components, unit tests and Playwright, at most 3 at once on separate files.

Useful starting points: frontend/src/components/collection/PlayLogForm.tsx (save confirmation, place
prefill around the location state), frontend/src/play-results.ts, backend/api/routers/plays.py and the
game-history read in backend/repositories/play_read_repository.py, and the settings screens.

Checks: (cd backend && .venv/bin/python -m pytest), (cd frontend && npm test && npm run lint && npm run
build && npm run check:pwa), the Playwright specs you add plus e2e/play-logging.spec.ts and
e2e/offline-plays.spec.ts, and git diff --check. Existing e2e specs overwrite historical screenshots:
restore them with git restore after each run. Put new captures in docs/screenshots/sp-play-polish-01/.

Last, do a style review of every changed file against DESIGN.md and the surrounding code, and fix what
you find. Then report in this format (200 words max):

STATUS: PASS | PASS WITH RISKS | FAIL
COMPLETED:
TESTS:
STYLE: (style review done; violations fixed / remaining)
RISKS:
FILES:
NEXT:
```
