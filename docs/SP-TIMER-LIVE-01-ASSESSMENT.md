# SP-TIMER-LIVE-01 Part 1: play timer on the Lock Screen and Dynamic Island

**Status** Assessment and Simulator prototype, 21 December 2026. Part 2 is not started and waits for Tom's written approval.
**Brief** `docs/tasks/SP-TIMER-LIVE-01-BRIEF.md` (uncommitted in the primary checkout)
**Branch** `claude/sp-timer-live-01-013b4a`, from `main` 4b23b29 (iOS build number in the project: 14; marketing 1.0, both overridden by the release lane)

All visual evidence here is **Simulator evidence** (iPhone 18 Pro Simulator, iOS 27.3, Xcode 27.3, Debug, local API). It is not physical-iPhone, VoiceOver, owner-acceptance or App Review evidence.

## Recommendation

Build Part 2 as prototyped: an iOS **Live Activity** drawn by a new **WidgetKit extension**, started and updated by a **small local Capacitor plugin in the app target**, driven only by the existing server timer state. It needs no push, no notification permission, no App Group, no new entitlement, no backend change and no third-party plugin. The prototype proves the whole loop in the Simulator: start from the play form, Lock Screen and Dynamic Island counting by themselves, pause holding the time, tap opening ShelfPick, and a stale activity ended on the next launch.

## How it works (prototype)

| Piece | File | Role |
|---|---|---|
| Shared model | `frontend/ios/App/PlayTimerShared/PlayTimerAttributes.swift` | `ActivityAttributes`: timer ID, game name, small cover (static); status, count origin, elapsed seconds, player count (state). Compiled into both targets. |
| Widget extension | `frontend/ios/App/PlayTimerWidget/` | `PlayTimerWidget.appex`, iOS 16.2+, iPhone only. Lock Screen, compact, minimal and expanded views in ShelfPick's forest and gold. |
| Native bridge | `frontend/ios/App/App/PlayTimerActivityPlugin.swift` | Capacitor plugin `PlayTimerActivity` with two methods, `sync` and `end`. Calls run one after another, so a quick start and pause can never make two activities. |
| Registration | `frontend/ios/App/App/ShelfPickBridgeViewController.swift`, `SceneDelegate.swift` | Capacitor only finds npm plugins by itself; a local plugin is registered in `capacitorDidLoad()`. |
| TypeScript bridge | `frontend/src/live-activity.ts` (+ test) | Maps the server `LiveTimer` to a payload; no-op off iOS; skips repeats; swallows native failures. |
| Wiring | `frontend/src/live-timer.tsx` | After every confirmed server answer (launch restore, start, pause, resume, finish, discard), calls `syncLiveActivity(timer, enabled)`. Unmounting the provider (sign-out) ends it. |

`sync` is idempotent and is the only path: it ends activities for any other timer, updates the one for this timer (ending duplicates), or requests a new one. "No timer", "finished" and "not Pro" all mean `end`. This makes launch reconciliation the same code as everything else.

**The running time is drawn by iOS** with `Text(timerInterval:countsDown: false)` from a count origin of `running_since - accumulated_seconds`, both server values. Nothing runs in the background, and the app never sends per-second updates. Paused shows the held `elapsed_seconds` as static text.

**The cover** is downloaded once by the app (not the extension), cut to a 96, 72 or 56 px square JPEG of at most 2,400 bytes, and stored in the static attributes. ActivityKit allows 4 KB for attributes and state together, so this fits without an App Group. If the image can't be fetched or made small enough, the dice placeholder is shown. The local test games have no artwork, so the screenshots show the placeholder, and the **real-cover path is untested**.

## Supported iOS versions

| iOS | What the player sees |
|---|---|
| 15.x (the app's current minimum) | Unchanged in-app timer. The plugin answers `active: false`; nothing else differs. |
| 16.0, 16.1 | Same as 15. The prototype uses `ActivityContent` and `staleDate`, which need 16.2. Going down to 16.1 would save very few users and add a second code path. |
| 16.2 and later, iPhone without Dynamic Island | Lock Screen view (and banner on devices that show one). |
| 16.2 and later, iPhone 14 Pro or later | Lock Screen plus Dynamic Island (compact, minimal, expanded). |

The app's deployment target stays at iOS 15. Only the extension is 16.2.

## Packaging, signing and build numbers

- **New target** `PlayTimerWidget` (app extension), embedded through an "Embed Foundation Extensions" phase. Bundle ID `com.shelfpick.prototype.PlayTimerWidget` in the prototype identity.
- **`Info.plist`**: the app gains `NSSupportsLiveActivities = YES` (both `Info.plist` and `Info-Company.plist`). The extension has its own `PlayTimerWidget/Info.plist` with `NSExtensionPointIdentifier = com.apple.widgetkit-extension`. No `NSSupportsLiveActivitiesFrequentUpdates` (that is for push).
- **Entitlements and capabilities**: none added. No App Group, no Push Notifications, no background modes.
- **Build number**: the extension's `CFBundleVersion` and `CFBundleShortVersionString` must equal the app's or App Store Connect rejects the upload. The extension reads `$(CURRENT_PROJECT_VERSION)` and `$(MARKETING_VERSION)`, and the release lane's `xcargs` already override both for every target. Part 2 should add an IPA check in `verify_ipa!` that the `.appex` versions match the app.
- **Company signing (Part 2 work, Controlled)**: `frontend/scripts/prepare-ios-company.mjs` rewrites the project for team `9CDNVY8UKQ` and `com.plutonightlabs.shelfpick`. I laid out the new target so the script's exact-count checks still pass (verified: it stages without error). But it does **not yet** give the extension the company bundle ID (`com.plutonightlabs.shelfpick.PlayTimerWidget`) or team. Part 2 must extend the script, and the new bundle ID must exist under the company team. Automatic signing can register it during archive. That is an Apple account change, so it needs Tom's approval.
- **Simulator builds**: the existing project builds with the extension on the first try. A build with `CODE_SIGNING_ALLOWED=NO` launches but can't sign in (keychain error -34018 from secure storage). Ad-hoc "Sign to Run Locally" (`CODE_SIGN_IDENTITY=-`, on the command line only) works.

## Lifecycle and edge cases

| Situation | Behaviour | Evidence |
|---|---|---|
| App in background or locked | iOS keeps counting. No app code runs. | Simulator: counted 0:06 to 0:48 with the app in the background |
| Pause / resume in app | Updated immediately (held time in gold, "Paused"). | Simulator (pause); unit test (resume) |
| Finish, save or discard in app | Ended at once (`dismissalPolicy: .immediate`). | Unit test |
| Timer finished or discarded on another device | This phone keeps the old activity until ShelfPick opens, then ends it. Without push there is no way to end it sooner. | Simulator: discarded through the API while the app was killed; ended on relaunch |
| App crash or force-quit | The activity outlives the process and is reconciled on next launch, as above. | Simulator (terminate) |
| **iOS limits** | An activity can stay active for **up to 8 hours**. Then iOS ends it, and it stays on the Lock Screen for **up to 4 more hours**. A counting timer frozen in that state would mislead. **Part 2 should set `staleDate` to the 8-hour mark and show "Open ShelfPick to check the timer" when `context.isStale`.** | Apple documentation; not reproduced (needs 8 hours) |
| Sign-out or account deletion | The timer provider unmounts and ends the activity. A forced sign-out from an expired session takes the same path. | Code only; **not run** in the Simulator |
| Pro lost while running | `enabled` becomes false, so it ends. The existing Pro-loss recovery screen is unchanged and the server timer is untouched. Returning Pro restarts it on the next sync. | Unit test |
| Server unreachable at launch | Nothing is changed until the server answers, so a stale activity stays rather than being ended on a guess. | Code |
| Player turned Live Activities off | `areActivitiesEnabled` is false: no request, `active: false`. The in-app timer is unaffected. | Code |
| First Lock Screen appearance | **iOS 27 asks "Allow Live Activities from ShelfPick?"** on the Lock Screen itself. This is a system choice, not the notification permission, and the app can't trigger or suppress it. "Don't Allow" turns the feature off for the app in Settings. | Simulator screenshot 3 |

## App Review and privacy

- **No notification permission and no APNs key.** Updates are local ActivityKit calls made while the app runs. This keeps the roadmap rule: no background-execution promise, no notification prompt.
- **App Review**: Live Activities are reviewed under the normal guidelines (HIG: no ads or promotion inside them, and they must reflect a real ongoing task, which a running play timer is). Expect a reviewer to need a Pro account with a running timer to see it. The existing reviewer access notes need one line in Part 2. No new review form or entitlement request is needed.
- **Privacy label**: no change. No new data is collected or sent anywhere. The cover is fetched from the same BoardGameGeek image host the app already loads it from, and everything ActivityKit stores stays on the device.
- **Privacy manifest**: the extension uses no required-reason APIs (no `UserDefaults`, file timestamps or disk space), so it needs no `PrivacyInfo.xcprivacy` of its own. Recheck in Part 2 if that changes.
- **Visible on a locked phone**: the game name, player count and time are readable without unlocking, like any Live Activity. Players control this with iOS's own settings. Player names are never shown, and Part 2 should keep it that way.
- **`PRIVACY.md`**: no change needed for the prototype. Part 2 should add one sentence saying the timer can appear on the Lock Screen and stays on the device.

## Prototype evidence (Simulator only)

iPhone 18 Pro Simulator, iOS 27.3, Debug build of this branch, signed in as the local-only Pro fixture account against a local API on 127.0.0.1 (no production API, account or data touched). Screenshots are in `docs/screenshots/sp-timer-live-01/`:

1. `simulator-1-compact-running.png`: compact Dynamic Island, running (0:06)
2. `simulator-2-expanded-running.png`: expanded (long press): cover, game, "3 players", 0:16
3. `simulator-3-lock-screen-system-allow-prompt.png`: Lock Screen with iOS's own "Allow Live Activities" choice
4. `simulator-4-lock-screen-running.png`: Lock Screen, running (0:34)
5. `simulator-5-lock-screen-paused.png`: Lock Screen, paused, held at 0:57
6. `simulator-6-compact-paused.png`: compact, paused (0:57 in gold)
7. `simulator-7-stale-after-discard-elsewhere.png`: app killed, timer discarded through the API, activity still shown
8. `simulator-8-stale-ended-on-relaunch.png`: after relaunch, the Dynamic Island is empty

**Not covered by the prototype (Part 2 acceptance)**: the minimal view (it only appears when two apps have activities at once), dark and light system appearance, large text, VoiceOver, a real cover image, tap opening the timer screen (it opens ShelfPick where it was; a deep link needs a URL scheme, see question 3), sign-out, and the 8-hour limit.

## Risks

1. **8-hour end with a still-counting clock**: mitigated with `staleDate` (above). Untested until Part 2.
2. **Cross-device staleness**: a timer finished on the web or another phone stays on this Lock Screen until ShelfPick opens. Only ActivityKit push fixes that, and push is out of scope.
3. **Release lane**: the company staging script and the new bundle ID need Part 2 work and an Apple account action. The first archive with the extension is a new kind of build and should go to internal TestFlight before any review submission.

Also found, unrelated to this task: `frontend/ios/App/CapApp-SPM/Package.swift` on `main` is out of date. `cap sync ios` adds `@capacitor/app` (added for Android Back in SP-ANDROID-01, 3220afa) and raises the package platform to iOS 16. Release builds re-sync, so builds are unaffected, but the committed file drifts. I left it out of this branch.

## Open questions for Tom

1. **Minimum iOS for the feature**: is 16.2 for the Live Activity acceptable, with the app staying at iOS 15?
2. **Cover**: is the tiny cover carried in the activity itself acceptable, rather than an App Group (which adds a capability and provisioning change)? This is my recommendation.
3. **Tap target**: should tapping open the timer screen directly? That needs a `shelfpick://` URL scheme (an `Info.plist` change, plus handling through `@capacitor/app`). Without it, tapping opens ShelfPick wherever it was.
4. **Lock Screen content**: is showing the game name and player count on a locked phone right? The alternative is the time only.
5. **Apple account**: may Part 2 register `com.plutonightlabs.shelfpick.PlayTimerWidget` under team `9CDNVY8UKQ` (through automatic signing during an internal TestFlight archive)?
6. **Physical check**: when Part 2 is ready, will you run the brief's phone check (lock for 10 minutes mid-game, then pause, resume and finish) on your iPhone?
