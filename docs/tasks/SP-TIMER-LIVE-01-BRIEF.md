# SP-TIMER-LIVE-01 — Play timer on the iPhone Lock Screen and Dynamic Island

**Status** Proposed implementation brief, 21 December 2026. Documentation only. No implementation, Git, deployment, App Store or production authority granted.

| Field | Direction |
|---|---|
| Repo | `~/Developer/pluto-night-labs/apps/shelfpick` |
| Baseline | Current `main` after the open UI PRs merge. Verify the integration base and the iOS build number before building. Preserve the dirty primary checkout. |
| Branch | Proposed `codex/sp-timer-live-01` in an isolated worktree |
| Evidence | [Playtest notes](../playtest-2026-12-21/README.md), Image 2 (BG Stats' timer in the Dynamic Island) |
| Track | Controlled. It adds a native iOS target and changes what App Review sees. Two parts with an owner gate between them. |
| Model plan | Claude Code: Opus (medium effort) as lead for the platform assessment, the native bridge design and final diff review. Sonnet workers for the Swift widget, the TypeScript bridge and tests, at most 3 at once on separate files. |

## Player outcome

When I start the play timer and lock my phone, the game's name, cover and running time stay on the Lock Screen and in the Dynamic Island until we finish, so I don't have to open the app to see how long we've played.

## Why two parts

`ROADMAP.md` says outside-app timer work must start with a platform and packaging assessment, and must not promise background running or ask for notification permission until that assessment picks a supported design. Part 1 is that assessment plus a Simulator prototype. Part 2 is built only after Tom approves Part 1.

## Decided (from the roadmap and existing rules)

- The timer stays a **Pro** feature, account-scoped, with its time worked out from server timestamps. The Live Activity only shows it; it is never the timer's source of truth.
- iPhone only. Android's ongoing notification is a later task.
- No push notifications and no notification permission prompt. Updates come from the app itself while it runs (start, pause, resume, finish, discard). A timer changed on another device catches up when this phone opens ShelfPick.
- The running time uses iOS's own counting text, so nothing has to run in the background.

## Part 1 — Assessment and Simulator prototype (then stop)

In scope:
- `docs/SP-TIMER-LIVE-01-ASSESSMENT.md` that covers:
  - which iOS versions are supported, and what the app shows below them;
  - how a Capacitor 8 app starts and updates a Live Activity, using a small local Capacitor plugin (no third-party plugin unless the assessment justifies one);
  - the widget extension target, `Info.plist` keys, signing and build-number effects, including the company signing setup;
  - what happens at iOS's time limits (a Live Activity ends after about 8 hours, then stays on the Lock Screen for a while); after a crash; after sign-out; and when Pro access is lost while the timer runs;
  - what App Review and the privacy label need, if anything;
  - a recommendation, with open questions for Tom.
- A throwaway prototype on a branch that shows one Live Activity in the iOS Simulator (Lock Screen and Dynamic Island on a Dynamic Island device), started from the existing timer screen.

Stop after Part 1. Report, and wait for Tom's approval of the assessment before Part 2.

## Part 2 — Build (only after approval)

In scope:
- Lock Screen and Dynamic Island views (compact, minimal, expanded) showing:
  - the game name and a small cover;
  - the running time;
  - a paused state that shows the time held;
  - player count.
- Start the Live Activity when the timer starts; update it on pause and resume; end it on finish, save or discard. One activity per account timer, never duplicates.
- Tapping the Live Activity opens ShelfPick on the running timer.
- On app launch, match any existing Live Activity to the server's timer state, and end stale ones.
- If the timer comes back as no longer Pro, end the Live Activity and use the existing Pro-loss recovery.
- Accessible text for VoiceOver; legible at large text sizes and in light and dark.

## Out of scope

- Push-token updates, ActivityKit push, notification permission or APNs keys.
- Android, Apple Watch, Home Screen widgets.
- Controls inside the Live Activity (pause or finish buttons). They need App Intents and a later decision.
- Changes to timer rules, persistence, entitlements or prices.
- Uploading a build, App Store Connect changes or submission.

## Acceptance criteria

1. Part 1: the assessment exists, answers every bullet above, and ends with a clear recommendation and open questions. The prototype shows in the Simulator, with screenshots.
2. Unit tests for the TypeScript bridge: start, pause, resume, finish and discard send the right calls; nothing is sent on the web or Android; a repeated start never makes a second activity.
3. Swift and UI checks: the widget target builds in the existing iOS lane, and Simulator screenshots show compact, minimal, expanded and Lock Screen views, running and paused, light and dark, with large text.
4. Launch reconciliation is tested: a stale activity whose timer was finished elsewhere is ended on next launch.
5. Existing timer tests still pass (`frontend/src/live-timer.test.mjs` and the backend timer tests), with no change to timer API responses.
6. A physical-iPhone check is listed for Tom: lock the phone for 10 minutes mid-game, then pause, resume and finish. It is recorded separately and never inferred from the Simulator.

## Done means

`CORE.md` definition of done for each part, with an owner gate between them. Simulator evidence is labelled as Simulator. Physical iPhone, VoiceOver and App Review readiness are recorded separately. Only Tom can judge whether the Live Activity is useful at the table.

## Copyable prompt

```text
Task SP-TIMER-LIVE-01, PART 1 ONLY, in ~/Developer/pluto-night-labs/apps/shelfpick. Read the full brief
first: docs/tasks/SP-TIMER-LIVE-01-BRIEF.md, with docs/playtest-2026-12-21/README.md (Image 2).

Before building, read AGENTS.md and the files it names (pluto-standards CORE.md, DEVELOPMENT-WORKFLOW.md,
the Pluto testing policy), then DESIGN.md, ROADMAP.md (the timer and outside-app timer sections) and the
iOS docs in docs/ (SP-IOS-01-NATIVE-FEASIBILITY.md onwards). ShelfPick has no GAME.md or CODE_STYLE.md:
use DESIGN.md, AGENTS.md and the existing code as the style reference.

Work in a new worktree on branch codex/sp-timer-live-01 from the base you confirm with git. Preserve the
dirty primary checkout. Do not push, upload builds, change App Store Connect, signing assets, credentials
or production, and do not add notification permission or push.

Model plan: Opus at medium effort leads (assessment, bridge design, final review). Sonnet workers write the
Swift prototype and TypeScript bridge, at most 3 at once on separate files.

Deliver Part 1: the assessment document and a Simulator-only prototype, exactly as the brief lists. Then
STOP and report. Do not start Part 2 until Tom approves the assessment in writing.

Starting points: frontend/src/live-timer.tsx, frontend/src/live-timer-utils.ts, the play-timer routes in
backend/api/routers/plays.py, frontend/ios/App (Capacitor 8 project) and frontend/package.json.

Checks: (cd frontend && npm test && npm run lint && npm run build), the existing iOS build lane in
fastlane/ or xcodebuild for the Simulator, and git diff --check. Label all screenshots as Simulator.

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
