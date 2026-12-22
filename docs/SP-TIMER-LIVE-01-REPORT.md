# SP-TIMER-LIVE-01 Part 2: play timer on the Lock Screen and Dynamic Island

**Status** Built and checked in the Simulator, 21 December 2026. **Physical-iPhone check reported as passed by Tom on 22 December 2026** (items 1–6; see below). **Internal TestFlight build 1.3.4 (38) uploaded 21 December 2026** with Tom's approval (no App Review submission, no external testers).
**Brief** `docs/tasks/SP-TIMER-LIVE-01-BRIEF.md` (in the primary checkout). Part 1: `docs/SP-TIMER-LIVE-01-ASSESSMENT.md`.
**Branch** `claude/sp-timer-live-01-013b4a` (Part 1 is 842d8d4; Part 2 is the commit after it). Not pushed.

All visual evidence here is **Simulator evidence** (iPhone 18 Pro Simulator, iOS 27.3, Xcode 27.3, Debug, local API on 127.0.0.1, local Pro fixture account). It is not physical-iPhone, VoiceOver, owner-acceptance or App Review evidence.

## Owner decisions applied (from the Part 1 approval)

| # | Decision | What was built |
|---|---|---|
| 1 | Live Activity needs iOS 16.2; the app stays at iOS 15 | Unchanged from Part 1: only the extension is 16.2. On older iOS the plugin answers `active: false` and the in-app timer works as before. |
| 2 | Cover carried in the activity, no App Group | Cover capped at 2,000 bytes. If iOS rejects the request (4 KB limit), the plugin retries once without the cover, which then shows the dice placeholder. No App Group. |
| 3 | Tap opens the timer screen | `shelfpick://` URL scheme in `Info.plist` and `Info-Company.plist`. Lock Screen and Dynamic Island use `shelfpick://timer`. The app handles it through `@capacitor/app` (`frontend/src/timer-link.ts`). The link carries no data and only opens `/live-timer`. Unknown links are ignored. |
| 4 | Lock Screen shows game name and time | Lock Screen: cover, game name (up to two lines), status ("Playing", "Paused") and time. No player count. The player count appears only in the expanded Dynamic Island. Compact and minimal views show the time only. |
| 5 | Register the company widget bundle ID only at the first internal TestFlight archive | `prepare-ios-company.mjs` now gives the extension `com.plutonightlabs.shelfpick.PlayTimerWidget` and team `9CDNVY8UKQ` (Automatic signing) in Debug and Release. **Not registered yet**: that happens on the first archive, which waits for Tom. |
| 6 | Tom does the phone check | Checklist below. Nothing is reported as device-verified. |
| + | "Stale" state | See below. |

## Stale state

The activity shows that it is out of date instead of a wrong time:

- **Past iOS's ~8-hour limit**: every activity is requested with `staleDate` = start + 7 h 50 min. When `context.isStale`, the Lock Screen shows "Out of date" with "Open ShelfPick to check". The compact and minimal views and the expanded trailing slot show a clock-with-exclamation icon. The expanded bottom line says "Out of date. Open ShelfPick to check the timer." VoiceOver reads "Out of date".
- **Finished or discarded on another device**: with no push, this phone cannot know until ShelfPick runs. When ShelfPick opens or comes back to the foreground, it asks the server for the timer. It then ends the activity, or replaces it with a fresh one if the timer still runs. An activity past its `staleDate` is never reused: it is ended and a new one is requested with a new 8-hour window.
- **Simulator finding**: iOS did **not** switch the activity to its stale view by itself at `staleDate`. This was tested with a temporary 60-second `staleDate`, watched for about 2.5 minutes. The stale view appeared only after the next update from the app. Apple documents `staleDate` as the point where the system marks the content stale. Whether a real iPhone switches without an update is part of Tom's phone check (item 6). If it does not, a game left running past 8 hours will show the counting clock until iOS removes the activity (about 4 hours later at most) or ShelfPick is opened.

## How it changed from Part 1

| File | Change |
|---|---|
| `frontend/ios/App/PlayTimerWidget/PlayTimerLiveActivity.swift` | Stale views; tap URL; Lock Screen without player count; time given a capped width so the greedy `Text(timerInterval:)` cannot push out the name (found in the Simulator); expanded name wraps to two lines at large text sizes; accessibility labels for compact, minimal and stale icons. |
| `frontend/ios/App/App/PlayTimerActivityPlugin.swift` | `staleDate` on request; a stale or ended activity is replaced rather than updated; cover retry without image. |
| `frontend/ios/App/App/Info.plist`, `Info-Company.plist` | `CFBundleURLTypes` with scheme `shelfpick`. |
| `frontend/src/timer-link.ts` (+ test) | Maps `shelfpick://timer` to `/live-timer`. iOS only. Handles a cold-launch URL once. Safe under React StrictMode. |
| `frontend/src/App.tsx` | Navigates on an app link, replacing the history entry when already on the timer screen. |
| `frontend/src/live-timer.tsx` | On iOS, refreshes the timer when the app becomes active, so another device's finish is reflected on resume, not only on cold launch. |
| `frontend/scripts/prepare-ios-company.mjs` | Company bundle ID and team for the extension. |
| `fastlane/Fastfile`, `fastlane/extensions.rb` (+ test) | `verify_ipa!` now fails unless the IPA holds exactly `PlayTimerWidget.appex` with bundle ID `<app id>.PlayTimerWidget`, the app's version and build numbers, and an Apple Distribution signature from team `9CDNVY8UKQ`. |

No backend change, no migration, no new play field, no entitlement, no push, no notification permission. Timer API responses are unchanged.

## Automated checks

- `npm test` (frontend): all pass, including the new `timer-link` tests (5) and 2 new `live-activity` tests. Run with lint and `tsc -b`/`vite build`.
- Backend timer tests: 2 passed, 5 skipped (unchanged code).
- `ruby fastlane/test/extensions_test.rb`: 4 runs, 0 failures; `bundle_flags_test.rb` passes; `Fastfile` parses.
- `xcodebuild` Debug for the Simulator with the extension: BUILD SUCCEEDED.
- Company staging: Release and Debug both give the extension `com.plutonightlabs.shelfpick.PlayTimerWidget`, team `9CDNVY8UKQ`, Automatic signing. **No archive was made**: the archive is what would register the bundle ID with Apple.

## Simulator evidence

`docs/screenshots/sp-timer-live-01/` (Part 2 files start `part2-`):

| File | Shows |
|---|---|
| `part2-01-compact-running-light` | Compact island, running |
| `part2-02-expanded-running-light` | Expanded: cover, name, time, "1 player" |
| `part2-03-tap-opens-timer-screen` | Tapping the activity opened the timer screen directly |
| `part2-04-lock-screen-running` | Lock Screen: name, "Playing", time; no player count |
| `part2-05-lock-screen-dimmed-seconds-hidden-by-ios` | Dimmed Lock Screen shows "1:--". This is iOS hiding seconds when the screen dims, not a bug. |
| `part2-06-compact-paused`, `part2-07-expanded-paused` | Paused, held time |
| `part2-08-lock-screen-paused-light`, `part2-09-lock-screen-paused-dark` | Paused, light and dark system appearance. The Lock Screen draws activities on a dark background in both. |
| `part2-10-lock-screen-running-dark-largest-text`, `part2-11-compact-running-dark-largest-text` | Largest accessibility text size |
| `part2-12-expanded-largest-text-before-fix`, `part2-13-expanded-largest-text-name-wraps` | Expanded at largest text, before and after the name-wrap fix |
| `part2-14-discard-ends-activity` | Discard in the app ends it |
| `part2-15-stale-lock-screen-before-fix`, `part2-16-stale-compact`, `part2-17-stale-expanded-before-fix` | Stale views (temporary 60-second `staleDate`). The two "before-fix" shots show truncated text that was then shortened (Lock Screen) or replaced with the icon (expanded). The final stale Lock Screen and expanded views were not re-captured, because renewing a stale activity on app open (below) makes them hard to reach in a short test. |
| `part2-18-opening-app-replaces-stale-with-fresh` | Opening ShelfPick replaced the stale activity with a fresh counting one |
| `part2-19-log-out-ends-activity` | Log out ended it |

Also checked in the Simulator without a separate screenshot:
- **Launch reconciliation**: after a reinstall with a running timer, launch recreated the activity.
- **Warm link**: `xcrun simctl openurl … shelfpick://timer` opened the timer screen.
- **Pause and resume**: both updated the activity.
- **Finish**: tapping Finish (which opens the play form with the time filled in) ended the activity before the play was saved.

**Not captured**:
- **Minimal view**: it appears only when two apps have activities at once, and this Simulator has no Clock app to start a second one. The code is in place, with an icon or time and an accessibility label.
- **Cold-launch link**: covered by the unit test only.
- **Pro loss while running**: unit test only. Log out takes the same end path.
- **VoiceOver on the activity**.
- **A real cover image**: the local fixtures have no artwork, so screenshots show the dice placeholder.
- **The real 8-hour limit**.

## Internal TestFlight build

- **1.3.4 (38)**, from commit 673cae9 on this branch (based on `main` 4b23b29, so it does **not** include PR #78 / `main` 01417eb). 1.3.3 (37) is live, so this build uses the next version. Build 38 follows 37, the latest on TestFlight.
- Built with `bundle exec fastlane ios build version:1.3.4 build:38 purchases:true`. All 400 tests passed. IPA checks passed: Apple Distribution 9CDNVY8UKQ, privacy manifest, play timer extension matches (`com.plutonightlabs.shelfpick.PlayTimerWidget`, 1.3.4 (38)), purchases on, Privacy and Terms links.
- The archive now passes `-allowProvisioningUpdates`, so Xcode's automatic signing could register the widget bundle ID and create its profile. That was a one-time Apple account change, approved by Tom.
- IPA SHA-256 `a7b77ee06df2efb7d6ef1cfc51c54ba2be2848f231d2f3e622e4410b8c637c30`. Uploaded with `upload approve:a7b77ee0`, internal TestFlight only. App Store Connect then listed 1.3.4 (38) as the latest build; processing continues there.
- Not done: App Review submission, external testers, push, PR, merge, deploy.

## Physical-iPhone check for Tom

Use an iPhone on iOS 16.2 or later with an internal TestFlight build that includes this branch, signed in as a Pro account.

1. Start a timer from Log play. Lock the phone. **The Lock Screen shows the game name, "Playing" and a counting time.** The first time, iOS may ask "Allow Live Activities from ShelfPick?": choose Allow.
2. Leave it locked for **10 minutes**. Wake it: **the time has kept counting** (about 10 minutes more). If the screen is dimmed, the seconds may show as "--" until it brightens; that is iOS.
3. Unlock, open ShelfPick, **pause**: the Lock Screen and Dynamic Island show "Paused" and a held time.
4. **Resume**: counting continues from the held time.
5. Lock again and **tap the activity**: after unlocking, **ShelfPick opens on the timer screen**. On an iPhone with a Dynamic Island, also tap the island from the Home Screen.
6. **Finish** and save the play: the activity disappears.
7. Optional, longer: start a timer on this phone and finish it on the web. The activity stays until ShelfPick is opened, then disappears.
8. Optional, needs 8 hours: leave a timer running. Note whether the activity changes to "Out of date" by itself, or only when ShelfPick is opened.
9. Note the iPhone model and iOS version, and whether a real game cover showed.

### Result (owner-reported, 22 December 2026)

Tom ran this checklist on his own physical iPhone with internal TestFlight build 1.3.4 (38) and reported "all workd". This is his report. I did not observe the run, and no screenshots or device details were supplied.

| Item | Result |
|---|---|
| 1. Start, lock, Lock Screen shows name, "Playing" and counting time | Pass (owner-reported) |
| 2. Locked 10 minutes, time kept counting | Pass (owner-reported) |
| 3. Pause shows "Paused" and held time | Pass (owner-reported) |
| 4. Resume continues from held time | Pass (owner-reported) |
| 5. Tapping the activity opens the timer screen | Pass (owner-reported) |
| 6. Finish and save ends the activity | Pass (owner-reported) |
| 7. Finished on another device, cleared when ShelfPick opens | Not confirmed separately |
| 8. 8-hour stale behaviour | Not confirmed separately |
| 9. iPhone model, iOS version, real cover shown | Not confirmed separately (not reported) |

To show the Pro-only "Start timer" button, Pro was granted manually on **production** to user IDs 2 and 7 (Tom's accounts) on 22 December 2026. This was done outside this branch, which changes no backend data or code.

Risk 1 below (the stale view without an update) is still open, because item 8 was not confirmed.

## Privacy and App Review

- `PRIVACY.md`: one row added. The timer's game name, cover and time can appear on the Lock Screen and Dynamic Island, and stay on the device. No new data is collected or sent; the privacy label is unchanged.
- `docs/SP-PRO-01-APP-REVIEW-NOTES.md`: a paragraph added (1c) for the Notes field, saying how a reviewer sees the timer outside the app.
- The extension uses no required-reason APIs, so it still needs no privacy manifest of its own.

## Risks

1. **Stale view without an update** (Simulator finding above): an 8-hour-old timer may keep counting on the Lock Screen until ShelfPick opens, if a real iPhone behaves like the Simulator.
2. **Cross-device finish** is corrected only when ShelfPick opens or resumes. Only ActivityKit push would fix this, and push is out of scope.
3. **First archive with an extension**: it registers a new bundle ID and needs a new provisioning profile under team `9CDNVY8UKQ`. The new `verify_ipa!` checks catch a wrong ID, version or signature before any upload.

## Follow-ups (not in this task)

- The existing in-app timer screen overflows sideways at the largest accessibility text size (seen in the Simulator while testing). This was already there before this task; the Live Activity is not affected.
- `frontend/ios/App/CapApp-SPM/Package.swift` drift on `main` (from Part 1), still left out of this branch.
