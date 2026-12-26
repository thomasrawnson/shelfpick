# Privacy — ShelfPick

> Single source of truth for what ShelfPick collects. The hosted privacy policy, the iOS privacy manifest and the App Store "App Privacy" answers are derived from this file. Update it in the same commit as any SDK/plugin change.
> DRAFT written 2026-11-17 from the repository (dependencies, backend models) and the existing privacy notice draft. It is an inventory, not legal advice. Every `TODO` is an owner decision or an App Store Connect value that cannot be read from this repository; `privacy-check.sh --release` is expected to fail until they are resolved.

- **Policy URL:** https://plutonightlabs.com/shelfpick/privacy/ (published before phone voting; see "Open items")
- **Last reviewed:** 2026-11-22 (SP-NATIVE-01c on-device play queue and saved copies added)
- **Collects any personal data?** Yes (account email, display name, collection and play data; Game Night guest nicknames and ballots)
- **Tracking (ATT prompt needed)?** No. Anonymous product analytics (PostHog EU, SP-ANL-001) are collected but not used for tracking; no advertising or crash-reporting SDK is connected; no cross-app or cross-site tracking.
- **Children's audience?** No. Accounts require a 13+ self-declaration; App Store age rating 4+ (owner decisions of 2026-11-15). Children's Code applicability has not been independently reviewed.

## SDKs and plugins

Runtime packages from `frontend/package.json` that ship in the web and iOS builds.

| Name | Version | Purpose | Data collected | Linked to user? | Used for tracking? | Required-reason APIs |
|------|---------|---------|----------------|-----------------|--------------------|----------------------|
| @capacitor/core | 8.6.0 | Native bridge | None | No | No | None declared by its own manifest |
| @capacitor/ios | 8.6.0 | iOS runtime (ships its own `PrivacyInfo.xcprivacy`) | None | No | No | None declared by its own manifest |
| @capacitor/android | 8.6.0 | Android runtime (SP-ANDROID-01) | None | No | No | n/a |
| @capacitor/app | 8.1.2 | Android Back button handling (SP-ANDROID-01); the app reads nothing from it | None | No | No | n/a |
| @aparajita/capacitor-secure-storage | 8.0.1 | Keeps the sign-in token in the iOS Keychain, or on Android in encrypted storage backed by the Android Keystore | None sent off-device | n/a | No | None expected (Keychain); confirm |
| @capacitor/haptics | 8.0.2 | Light haptic feedback | None | No | No | None |
| @capacitor/preferences | 8.0.1 | Keeps plays logged without a connection on the device until they sync (SP-NATIVE-01c); iOS UserDefaults | None sent off-device | n/a | No | UserDefaults, reason CA92.1, declared in the app's own manifest because the plugin ships none |
| @capacitor-community/in-app-review | 8.0.0 | Asks iOS to show the system review prompt (throttled locally) | None; Apple controls the prompt and any rating | No | No | None |
| @revenuecat/purchases-capacitor | 14.1.1 | Buy, restore and manage ShelfPick Pro through the App Store (RevenueCat, SP-PRO-01). Signed in with a random account ID, never the email address | Random account public ID (RevenueCat app user ID), App Store purchase and subscription records for the Pro products, and the device, OS and network details RevenueCat's SDK sends (including IP address); no IDFA; confirm against RevenueCat's current disclosures before release | Yes (the account public ID links purchases to the ShelfPick account) | No | Ships its own manifest (PurchasesHybridCommon); confirm it is picked up in the archive |
| posthog-js | 1.450.0 | Anonymous product analytics (EU Cloud); off until the user opts in at first launch; withdraw in Settings > Help > About | Event name and enumerated properties, random device ID, app version, OS/device context; no account data, free text or IDFA | No (not linked to an account; device ID is device-level, see `docs/analytics/privacy-disclosure.md`) | No | Local storage only; no required-reason API declared by the package: confirm |
| qrcode.react | ^4.2.0 | Draws the Game Night join QR code on-device | None | No | No | None |
| react | ^19.2.8 | UI | None | No | No | None |
| react-dom | ^19.2.8 | UI | None | No | No | None |
| react-router-dom | ^7.18.7 | Routing | None | No | No | None |

## Data our own code collects or stores

| Data | Where stored (device / our server / none) | Why | Retention |
|------|-------------------------------------------|-----|-----------|
| Email, password hash, display name, verification state, tier, optional BGG username, preferences | Our server (Render PostgreSQL) | Accounts and sign-in | Until account deletion (in-app, after password confirmation) |
| Account public ID (random UUID, not the email or numeric ID) and a purchase record: plan (lifetime or yearly), product ID, status, expiry, store, sandbox or production, last check time | Our server (`users.public_id`, `purchase_entitlements`) and RevenueCat (processor) | Apply Pro to the account only after the server has checked the purchase with RevenueCat | Until account deletion: the purchase row is deleted with the account, and the server then asks RevenueCat to erase the customer (best effort: if that call fails the account stays deleted and the random ID is logged as a warning for manual erasure, kept in Render logs for 7 days). Erasing the customer does not cancel an Apple subscription; Apple keeps the payment record |
| Collection, wishlist, plays (dates, duration, optional location, participant names, scores and per-category scoresheet entries, and a random per-play ID the app makes so a play sent twice is stored once), custom scoresheets a Pro user builds (name, categories, rules), rankings, Picker criteria and events, timer drafts | Our server | Core features | Until account deletion |
| Game Night host sessions and candidate lists | Our server | Hosted votes | Access expires after 12 hours; rows are not yet deleted automatically |
| Game Night guest nickname, hashed guest credential, ballot | Our server | Phone voting without an account | Access 12 hours; provisional 30-day deletion after expiry is **not implemented or approved** |
| Guest credential and bearer access token | Device (browser local storage on web; Keychain on iOS for the sign-in token) | Keep a guest or user signed in | Until sign-out, expiry or app deletion. The sign-in token lasts 90 days and is replaced each time the signed-in app is opened (SP-SESSION-01) |
| Analytics events and random anonymous ID | PostHog EU Cloud (processor); ID and opt-in choice in device local storage | Count feature use, drop-off, retention and the install-to-purchase funnel (including which Pro product was bought, SP-NEXT), only after the user opts in | PostHog project retention (owner to confirm); nothing is collected before opt-in and collection stops when the user withdraws |
| Review-prompt state (last request date, saved-play count) | Device only (local storage) | Limit the review prompt to once per 90 days | Until app data is cleared |
| Year in Review banner dismissal (one flag per year) | Device only (local storage) | Stop showing the Pick banner after it is dismissed | Until app data is cleared |
| In-app feedback: type, message, "email me back" choice; optionally app version, build, OS version and device type (only when "Include app and device info" is on) | Our server (`feedback` table, linked to the account) and emailed to hello@plutonightlabs.com through Resend. The account email is included in that email only when the user asks for a reply | Feature ideas and problem reports (SP-SETTINGS-01) | Until account deletion (rows are deleted with the account); the inbox copy follows the mailbox's own retention. Owner to confirm a retention period |
| Feedback written while offline | Device only (local storage outbox, per account) until it is sent | Avoid losing a message with no connection | Removed once sent, or when the account is deleted on this device |
| Plays logged without a connection, waiting to sync: the whole play (game, date, duration, location, participant names, scores and scoresheet entries, scoresheet version, result) and its random ID. Never the sign-in token | Device only: iOS Preferences (UserDefaults) in the app, local storage in the browser; one queue per account | Keep a play when there is no signal and send it once the connection returns (SP-NATIVE-01c) | Removed when the server accepts it, or when the person discards it. Plays that have not synced stay after sign-out so signing back in does not lose them. Deleted with the account on this device and with the app |
| Saved copies of the shelf, game details and history, the newest 400 plays, players, saved places, wishlist, collection counts and every scoresheet version opened, each with the time it was saved; and the profile last returned for the signed-in account (email, display name, preferences, plan; no token) | Device only (local storage, per account) | Browse the shelf, log plays and open the app with no connection; show "last updated" | Replaced on each successful load. Removed on sign-out, when the session ends and when the account is deleted |
| Saved places: each place name (free text the person typed, which could be a home address), which one is home, and when it was added | Our server (`places` table, linked to the account). Filled at first from the locations of the account's existing plays, and a place is added whenever a play is saved with a new location | Pick or add the place when logging a play; the home place fills in new plays (SP-PLAYERS-PLACES-01) | Until the person removes the place (their plays keep the location text) or deletes the account (rows are deleted with it) |
| Tip count (Supporter badge) | Device only (local storage) | Thank users who tipped | Until app data is cleared. The count is never sent to our server and does not sync between devices. A tip itself is a one-time App Store purchase processed by Apple and RevenueCat (see Purchase History) and unlocks nothing |
| Play timer on the Lock Screen and Dynamic Island (iOS 16.2+, Pro): game name, a small cover image, status, player count and elapsed time | Device only: iOS shows it as a Live Activity, drawn from the timer the app already has. No push service is used and nothing extra is sent to our server | Show a running play timer outside the app (SP-TIMER-LIVE-01). It can be seen on a locked phone; the person can turn Live Activities off for ShelfPick in iOS Settings | Ended when the timer is finished or discarded, on sign-out or loss of Pro, and by iOS after at most 12 hours |
| Shelf layout choice (grid or list) | Device only (local storage) | Remember how the Shelf is shown | Until app data is cleared |
| One-time verification/reset token hashes, keyed-hash abuse counters, request IDs, server logs | Our server | Security and operations | Render logs 7 days; abuse rows removed on a later write after 24 hours; expired tokens have no scheduled cleanup (per SP-IOS-21B) |
| Email address and message for verification/reset mail | Resend (processor) | Transactional email | Resend log retention 30 days (per SP-IOS-21B); confirm |
| BGG username (public collection requests) | Sent to BoardGameGeek | Import a public collection | Per BGG |
| Game cover images | Shown in the app by the user's browser or app loading them directly from BGG. When a play card or monthly recap is exported, the ShelfPick API fetches the cover from BGG and passes it to the user's device; the image is not stored | Show cover art, including on exported images | None held by ShelfPick; BGG may see IP address and request headers for in-app display, and ShelfPick's server address for exports |

Processors and integrations: Render (hosting, database, logs), Resend (email), PostHog (anonymous analytics, EU), RevenueCat (purchase verification; receives the random account ID and App Store purchase data), BoardGameGeek (collection data and images). Contracting roles and UK transfer mechanisms have not been independently verified (see `docs/SP-IOS-21B-LEGAL-PAGES-AND-BUILD-3-PREPARATION.md`).

The Get ShelfPick link shown to guests is a plain App Store link. It carries no tracking parameters.

## Apple App Privacy answers (App Store Connect)

The owner controls these answers. The comparison below uses the public listing.

- [Apple’s public UK listing](https://apps.apple.com/gb/app/id6833957995), checked 2026-12-26, lists Name, Email Address, User ID, Other User Content and Purchase History for App Functionality, plus Device ID and Product Interaction for Analytics. These are linked. Other Diagnostic Data is unlinked and listed for App Functionality. The listing shows no tracking.
- Purchase verification uses a random account ID linked to a ShelfPick account. Purchase History and User ID are both disclosed. The [hosted policy](https://plutonightlabs.com/shelfpick/privacy/) describes RevenueCat, device information and IP processing. See [RevenueCat’s Apple guidance](https://www.revenuecat.com/docs/platform-resources/apple-platform-resources/apple-app-privacy).
- Guest nicknames and submitted votes correspond to Name and Other User Content for App Functionality. The hosted policy covers the guest credential and ballots. They are not analytics event properties.
- Under [Apple’s purpose definitions](https://developer.apple.com/app-store/app-privacy-details/), device and version context for feature usage is distinct from measuring technical diagnostics. The opt-in PostHog integration in frontend/src/analytics/posthog.ts restricts events to the tracking plan and disables performance and exception capture. This comparison found no additional diagnostics purpose for those feature events. No App Privacy answers were changed. Owner confirmation remains required for public release.

## Privacy manifest (PrivacyInfo.xcprivacy)

- Source: `frontend/ios/App/App/PrivacyInfo.xcprivacy`, part of the App target (draft, owner to review). It declares no tracking and no tracking domains, collected data of Email Address, Name and Other User Content (linked, not for tracking, App Functionality), Purchase History (linked, not for tracking, App Functionality, added by SP-PRO-01) and Device ID and Product Interaction (linked, not for tracking, Analytics). The manifests inside `@capacitor/ios` declare nothing.
- Required-reason API declarations: UserDefaults, reason CA92.1 (added by SP-NATIVE-01c: `@capacitor/preferences` stores the play queue in UserDefaults and ships no manifest of its own). No other required-reason API use was found in the app or plugin Swift sources (checked 2026-11-17). User ID and Other Diagnostic Data appear on the public listing but not in the app-level manifest. Confirm the scope of these differences before public release.

## Google Play Data safety (when shipping to Android)

- Draft answers, the permission list and the listing are in `docs/android/PLAY-STORE-DRAFT.md` (SP-ANDROID-01, owner to review; nothing entered in Play Console yet).
- The first Android build has purchases off, so RevenueCat is not configured and no purchase data is collected there. Update the form before billing is enabled.
- Android release builds have automatic app backup off (`allowBackup="false"`), so the sign-in token and offline queue are not copied to Google Drive backups.
- Merged release manifest permissions: INTERNET, ACCESS_NETWORK_STATE, VIBRATE (haptics) and `com.android.vending.BILLING` (added by the RevenueCat plugin). No location, camera, contacts, storage or notification permissions.

## Open items

1. **Phone voting.** The live policy now covers guest voting. Check retention and guest removal against production before changing voting availability.
2. **Guest-data wording.** The older provisional 30-day deletion plan is not the retention wording on the current hosted page.
3. **App Privacy.** See the comparison above for guest content. Owner confirmation remains open.
4. **App-level manifest.** Review the differences above before public release.
5. **Feedback (SP-SETTINGS-01).** The feedback message is user content linked to the account, and device details are optional. The App Store Connect answers and `PrivacyInfo.xcprivacy` already declare Other User Content (linked, App Functionality); the owner should confirm that covers feedback and decide whether optional device details need declaring. Add feedback to the hosted privacy policy before the build that ships it.
6. **Tip jar (SP-SETTINGS-01b).** Three consumable tips go through the same RevenueCat SDK and the same random account ID as Pro, in builds that sell. Purchase History already covers them (declared for Pro); no new data type, SDK or processor. Our server ignores tip products and stores nothing about them; the tip count stays on the device. Add tips to the hosted privacy policy and Terms with the Pro changes.
8. **RevenueCat (SP-PRO-01).** New processor. The hosted policy covers the processor, purchase data, account ID and data location. Verify the processing agreement. Account deletion now erases the RevenueCat customer through its API with the existing version 1 secret key (no permission setting exists for it); confirm with a sandbox account deletion that the customer disappears from the RevenueCat dashboard. Required before the build that sells Pro ships.
7. This repository's `privacy-check.sh` reads only a root `package.json`; ShelfPick's dependencies are in `frontend/package.json`, so the dependency table above is maintained by hand.

## Change log

| Date | Change | By |
|------|--------|----|
| 2026-12-21 | Saved places move into the account: a new `places` table on our server holds place names and the home place, filled from existing play locations, and replaces the device-only home place (SP-PLAYERS-PLACES-01). The old device home place is no longer read. Places are cached on the device with the other saved copies. Hosted privacy policy and App Store / Play data answers to be checked by the owner | Claude Code, for owner review |
| 2026-12-21 | Home place saved on the device only, one per account, to prefill the place on new plays (SP-PLAY-POLISH-01). No new data sent to our server | Claude Code, for owner review |
| 2026-12-09 | Android port: `@capacitor/android` and `@capacitor/app` added, secure storage and Preferences now also run on Android, Play Data safety draft written (SP-ANDROID-01). No new processor or data type | Claude Code, for owner review |
| 2026-12-01 | Web email verification and password reset pages no longer show the analytics question (SP-WEB-VERIFY, owner decision). Nothing is collected without a stored choice; it is asked on the next other page loaded | Claude Code, for owner review |
| 2026-12-01 | react-router-dom 7.18.3 → 7.18.7 for published security advisories; routing only, no change to data collected or sent | Claude Code, for owner review |
| 2026-11-22 | Offline play queue (`@capacitor/preferences`, UserDefaults CA92.1 declared), saved copies and saved profile on the device, random per-play ID on the server (SP-NATIVE-01c) | Claude Code, for owner review |
| 2026-11-22 | Tip jar goes live through the existing RevenueCat layer; count stays on the device (SP-SETTINGS-01b) | Claude Code, for owner review |
| 2026-11-18 | In-app feedback (server table, Resend notification, offline outbox) and device-only tip count added (SP-SETTINGS-01) | Claude Code, for owner review |
| 2026-11-17 | App privacy manifest added; manifest section updated | Claude Code, for owner review |
| 2026-11-17 | Initial privacy inventory (SP-POLISH-02), including SP-UNLOCK-01 additions: guest nicknames and ballots, haptics and in-app review plugins | Claude Code, for owner review |
