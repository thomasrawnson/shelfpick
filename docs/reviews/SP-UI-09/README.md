# SP-UI-09 review evidence — 22 December 2026

- **Branch:** `claude/sp-ui-09` (worktree `.claude/worktrees/sp-ui-09`), uncommitted.
- **Base SHA:** `cace746` (origin/main `01417eb` + SP-TIMER-LIVE-01, which is not yet on origin/main).
- **Viewport:** 390×844 CSS px at 2× (iPhone 15 project emulation in installed Google Chrome). Width sweep at
  375, 390, 430, 768, 1024 and 1440 px, light theme.
- **Themes:** light, dark, black (set through `shelfpick-theme` local storage, as the app does).
- **Fixtures:** real local backend and real sign-in (`local-pro@shelfpick.app`); shelf, Discover, Stats feed and game
  history mocked with `frontend/e2e/ui-fixtures.ts`. The running "[Local Dev] Hanabi" timer is that account's own
  local data and shows the timer row in every capture.
- **Producer:** `frontend/e2e/sp-ui-09.spec.ts` (on demand: `SP_UI_09_SHOTS=1 SP_UI_09_STAGE=before|after`).
- **Not device evidence.** Browser emulation only (Chrome captures, Playwright WebKit specs): no Simulator, no iPhone.

## Files

| What | Where |
| --- | --- |
| Six-screen comparison sheets | `comparison-light.png`, `comparison-dark.png`, `comparison-black.png` |
| Baseline captures (cace746) | `before/<screen>-<theme>.png`, `-full.png` for long screens, `metrics-<theme>.json` |
| Redesign captures | `after/…` (same names) |
| Width sweep | `after/widths/<width>-<screen>.png`, `after/widths/metrics.json` |

## Acceptance measurements (390×844, all three themes identical)

| Check | Before | After |
| --- | --- | --- |
| Tonight: Find a game bottom edge, above tab bar and timer | 555 px, yes | 480 px, yes |
| Shelf: complete game rows visible | 7 | 7 |
| Stats: monthly activity before milestone | no (milestone, streak cards first) | yes |
| Width sweep: sideways scroll / tab bar spans window | — | none / yes at all six widths, five tabs |

The baseline `chartBeforeMilestone` value was taken with a wrong chart selector; the before captures show the
milestone card above the chart, so the "no" stands.

## Automated checks (worktree `frontend/`)

| Command | Result |
| --- | --- |
| `npm run lint` | pass |
| `npm test` | pass, 407/407 |
| `npm run check:colors` | pass; 35 raw colours listed, none in files this change touches |
| `VITE_API_BASE_URL=http://127.0.0.1:8000 npm run build` (as CI) | pass |
| `git diff --check` | clean |
| `sp-ui-09.spec.ts` captures + width sweep (Chrome) | 4/4 pass |
| `tonight-ui`, `ui-layout`, `ui-stats`, `stats-trends`, `dynamic-type`, `play-logging`, `sp-ui-04`, `sp-ui-05` (WebKit, iPhone 15) | 116 passed, 15 failed; the 14 failures that have a cause also fail on baseline cace746, the 15th is a sign-in flake (see below) |

### WebKit UI specs against the baseline

The same eight specs on an untouched cace746 checkout: 115 passed, 16 failed. The failures common to both runs
share the same cause:

- Shelf at AX1/AX3/AX5 breaks long words in game rows (`dynamic-type` Five tabs; AX5: 26 lines now, 27 before).
- Shelf "Add game" wraps at AX1/AX3/AX5 (`sp-ui-04` Dynamic Type).
- `sp-ui-04` no-gold-on-Shelf flags the cover thumbnails' artwork colours.
- `sp-ui-05` looks for "Remove from collection"; the app has said "Remove from Owned" since before this change.
- `play-logging` sheet never closes: the local database lacks the `places` table (migration not applied locally).

Caught by the first run with this change and fixed: the shared-control test still asserted the old soft-fill selected
look (now measures underline tabs against the page and filled choices by their fill); "Solo" clipped at AX5 (it shrinks
only in the narrow large-text layout); Shelf meta text grew with Dynamic Type (back to the `--text-meta` token).
Flakes that pass when run alone: Scoresheet at AX3 (passed twice alone), For You at AX5 (sign-in redirect, 9/9 alone);
the baseline run had the same kind of sign-in flake on Year in Review.

Deliberately changed assertions: `choice-group.test.mjs` (Discover lists use the tabs look), `sp-ui-04.spec.ts`
(Want to Play now in the header above the lists; Plays filter panel opens below the period row; selected-state
contrast measured for the new looks),
`sp-ui-05.spec.ts` (history before catalogue facts, "Avg time played", "Your history" is a heading).

## Departures and exceptions

- Active tab bar indicator is Forest, not gold: SP-UI-04 forbids gold in the tab bar.
- Shelf keeps inline All / Played / Unplayed chips (no Filters sheet exists); added a "Showing N of M · Reset" line.
- Wording kept as the current app has it ("What should we play?", "Can’t agree on a game?", "Want to Play").
- Game detail drops the separate Minutes tile; typical time stays in the meta line under the title.
- Large Dynamic Type, empty/loading/error and long-title states were checked only where the fixtures show them
  (long title on Shelf and Plays); no separate captures.
