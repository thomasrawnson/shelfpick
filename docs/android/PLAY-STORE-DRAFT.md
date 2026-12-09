# ShelfPick on Google Play: console answers and listing draft

DRAFT for owner review, written 2026-12-09 (SP-ANDROID-01). It is derived from `PRIVACY.md`, the code and the iOS listing in `docs/SP-IOS-08-APP-STORE-ASSETS.md`. Nothing here has been entered in Play Console. Not legal advice. Every **OWNER** item needs your decision or a value this repository cannot hold.

## 1. Before you start in the console

| Item | Note |
| --- | --- |
| Account type | The console shows an **Organisation** account. The closed-test rule (about 12 testers for 14 days before production) is described for *personal* accounts, so it probably does not apply. **OWNER:** confirm in Play Console under Testing > Production access. |
| App identity | Default language English (United Kingdom). Name **ShelfPick** (9/30). App, not game. Free. Package `com.plutonightlabs.shelfpick` is permanent once created. |
| Play App Signing | Choose Google-managed app signing on the first upload; the upload key is made (see `fastlane android build`). |
| First upload | Internal testing track first. The bundle is built by `bundle exec fastlane android build version:1.3.2 build:<n>`; purchases stay **off** in this build. |

## 2. App content declarations

| Declaration | Answer | Basis |
| --- | --- | --- |
| Privacy policy URL | `https://plutonightlabs.com/shelfpick/privacy/` | Same policy as iOS. **OWNER:** add a short "Android" line (Google Play, Android Keystore) when you next edit it. |
| Ads | No ads | No ad SDK in `frontend/package.json`. |
| App access | Login required for most features. **OWNER:** give Google a reviewer account (email and password) in the console's App access form. It is a secret, so it is not stored here. Registration is open (13+ declaration, email verification), but reviewers will not wait for email. |
| Target audience | Age groups **13 and over** only. Not directed at children; no Families programme. | `PRIVACY.md` (13+ declaration; iOS rating 4+ is a content rating, not the audience). |
| Content rating (IARC) | Questionnaire: utility/reference-style app, no violence, no sexual content, no gambling, no user-to-user chat; **OWNER:** answer "users can interact" carefully. Game Night guests share only a nickname and ballot with the host. Game cover images come from BoardGameGeek. Expect a low rating. | Code and `PRIVACY.md`. |
| Financial features / health / news / government | None | |
| Account deletion | Required for apps with sign-up. In-app: **Settings > Delete my account** (after password confirmation). Play also asks for a **web URL** where a person can request deletion. **OWNER:** the support page must offer one (check `https://plutonightlabs.com/shelfpick/support/`). If missing, add a "Delete my account" section that says how, and use that URL. | `SettingsSectionView.tsx`, `PRIVACY.md`. |
| Permissions | Merged release manifest: `INTERNET`, `ACCESS_NETWORK_STATE`, `VIBRATE` (haptics), `com.android.vending.BILLING` (added by the RevenueCat plugin even while purchases are off). No location, camera, contacts, storage or notification permissions. | Release `AndroidManifest.xml` merged by Gradle. |
| Billing | Billing permission is present, but the first build sells nothing. Declare in-app products only when billing is switched on. | See `docs/production-runbook.md`. |

## 3. Data safety form (draft answers)

General: data is collected; it is **encrypted in transit** (HTTPS only); people **can request deletion** (in-app deletion, plus the web URL above). No data is *sold*. Recipients that process data for ShelfPick (Render, Resend, PostHog, RevenueCat) act as service providers, which Google does not count as "sharing". **OWNER:** confirm this reading before ticking "not shared".

| Google category / type | Collected? | Shared? | Optional? | Purposes | Evidence |
| --- | --- | --- | --- | --- | --- |
| Personal info > Email address | Yes | No | Required for an account | App functionality, Account management | `PRIVACY.md` accounts row |
| Personal info > Name (display name) | Yes | No | Required | App functionality, Account management | same |
| Personal info > User IDs (account ID, random public ID) | Yes | No | Required | App functionality, Account management | same |
| App activity > Other user-generated content (collection, plays, scores, scoresheets, notes, feedback text, Game Night nickname and ballot) | Yes | No | Required for the features | App functionality | `PRIVACY.md` data table |
| App activity > App interactions (feature-use events) | Yes, **only after the person opts in** | No | Optional | Analytics | PostHog EU, opt-in at first launch |
| Device or other IDs (PostHog random device ID) | Yes, **only after opt-in** | No | Optional | Analytics | `docs/analytics/privacy-disclosure.md` |
| Financial info > Purchase history | **Only when billing is enabled** (not in the first build): plan, product, status and expiry, linked to the random account ID | No | Optional (a purchase) | App functionality | RevenueCat, `purchase_entitlements` |
| App info and performance > Diagnostics | **OWNER decision**: optional app version, OS version and device type are sent only if the person ticks "Include app and device info" in feedback; PostHog events also carry app version and OS or device context after opt-in | No | Optional | App functionality, Analytics | `PRIVACY.md` feedback row; iOS declares Other Diagnostic Data |
| Location | **No.** The optional "location" on a play is text the person types, not device location. There is no location permission | | | | grep found no geolocation use |
| Photos and videos, audio, files, contacts, calendar, messages, health, web browsing | No | | | | |

Notes to keep the form honest:
- RevenueCat ships in the bundle but is not configured while purchases are off, so no purchase data is collected in the first build. Update the form before enabling billing.
- Plays that are queued while offline stay on the device until they sync (Android SharedPreferences through `@capacitor/preferences`). They are not extra collected data.
- BoardGameGeek receives a username only when the person imports a public collection, and sees the device IP when covers load. **OWNER:** decide whether that counts as sharing; the iOS answers treat it as not declared.

## 4. Store listing draft

| Field | Draft | Limit |
| --- | --- | --- |
| App name | ShelfPick | 30 |
| Short description | Pick your next board game, log plays and remember every game night. | 80 (68 used) |
| Category | Lifestyle (same as iOS; **OWNER** may prefer Tools or Entertainment) | |
| Tags | Board games; Hobby | |
| Contact email | hello@plutonightlabs.com | |
| Website | https://plutonightlabs.com/shelfpick/ | |
| Support | https://plutonightlabs.com/shelfpick/support/ | |

**Full description (first Android release, purchases off).** Check every claim against the shipped Android build before you paste it, and add the Pro section only once billing is live (a Pro claim in a build that cannot sell it would be inaccurate).

> ShelfPick helps you choose what to play, keep track of what you own and remember the nights you shared.
>
> **FIND THE RIGHT GAME**
> Tell ShelfPick who is playing, how long you have and the mood of the night, and it suggests games from your own shelf.
>
> **YOUR COLLECTION, SORTED**
> Keep your owned games and your want-to-play list in one place, import a public BoardGameGeek collection, and see what is ready to hit the table.
>
> **REMEMBER EVERY GAME NIGHT**
> Log plays with players, scores and results, use scoresheets, and look back over your history.
>
> **SEE YOUR YEAR AT THE TABLE**
> Explore Stats, then turn your month or year into a recap card with your game covers, ready to share.
>
> **MAKE GAME NIGHT EASIER**
> Share a Game Night link so friends can vote on a shortlist from their phones, with no account needed.
>
> ShelfPick is free to download and use. Game data and images are provided by BoardGameGeek. ShelfPick is not affiliated with BoardGameGeek.
>
> Terms: https://plutonightlabs.com/shelfpick/terms/
> Privacy: https://plutonightlabs.com/shelfpick/privacy/

**OWNER:** the iOS 1.1 description is not stored in this repository, so this text is rebuilt from the features in `docs/SP-IOS-08-APP-STORE-ASSETS.md`. Reconcile it with the live App Store text, especially the BoardGameGeek credit wording.

**Pro section for later (billing on):**

> **SHELFPICK PRO (OPTIONAL)**
> ShelfPick Pro is an optional upgrade, either Pro Yearly (auto-renewing subscription) or Pro Lifetime (one-time purchase), that unlocks deeper statistics, custom scoresheets, For You suggestions and a live game timer. Everything that is free today stays free. Pro Yearly renews every year at the price shown unless you cancel before the end of the current period. Manage or cancel it in Google Play > Payments & subscriptions > Subscriptions.

## 5. Graphics Play needs

| Asset | Spec | Status |
| --- | --- | --- |
| App icon | 512 x 512 PNG, up to 1 MB | **Done:** `docs/android/graphics/play-icon-512.png`, the approved icon export (`frontend/public/branding/pwa-512.png`), uncropped. |
| Feature graphic | 1024 x 500 PNG, no alpha | **Done, needs your approval:** `docs/android/graphics/play-feature-graphic-1024x500.png`. It is the simplified dark-surface logo and the tagline on the forest-green brand colour, a new composition rather than a crop of the approved icon. |
| Phone screenshots | 2 to 8, 16:9 or 9:16, each side 320 to 3840 px | **Done (12 files):** `docs/screenshots/play-store-1.3.2/`, six screens in light and dark at 1080 x 2400 RGB: Tonight, Shelf, Game detail, Plays, Stats, Discover. They are **browser captures** of the web build in Chromium (a 360 x 800 viewport at 3x) with synthetic data and illustrated fictional covers, so no BoardGameGeek artwork. They are not emulator or device captures and have no Android status bar. Pick up to 8 for Play; the light set in that order is the suggested one. |
| Tablet screenshots | Optional for the first release | Skip. |

Regenerate with `APP_STORE_SHOTS=1 STORE_SHOTS_TARGET=android npx playwright test e2e/app-store-screenshots.spec.ts --project="Pixel 7"` (needs the local backend and Postgres; `docker start boardgamepicker-commercial-postgres`).

## 6. Release path

1. Create the app in the console, confirm the Organisation closed-test rule.
2. Upload the signed bundle to **Internal testing**, add yourself as a tester, install from Play on a real phone, and go through sign-up, login, a play and Back.
3. Fill in the declarations above, add the listing and graphics.
4. Promote to production only after your own checks; choose a managed (manual) publish so you control the go-live.
5. Billing, App Links and in-app review are separate later steps (see the runbook and `sp-android-01` notes).
