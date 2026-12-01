# SP-WEB-VERIFY: email-link pages send people back to the app

Date: 1 December 2026 · Branch `claude/beautiful-lamport-9cbd42` (PR #72), with `main` 4302857 (PR #71) merged in ·
Not deployed. No Render setting touched.

## Change

| Page | Now |
| --- | --- |
| `/verify-email`, success | "Email verified" · "Open ShelfPick on your phone and sign in." The `Continue` button is gone. |
| `/verify-email`, invalid, expired, used or missing token | Same alert, then "Already verified? Open ShelfPick on your phone and sign in." and "Need a new link? In ShelfPick, choose Register and sign up again with the same email address. Your original password still applies." |
| `/verify-email`, other failure | The error, then "Open the link in your email again to retry." |
| `/reset-password`, success | Had the same dead end (a primary **Log in** button into the web app), and the heading stayed "Choose a new password". Now "Password updated" · "Open ShelfPick on your phone and sign in with your new password." |

**Web sign-in choice:** kept, because people can register on the web. It is one quiet text link under the message,
"Using ShelfPick on the web? Log in" (44px target), on every finished state.

**Why the new-link wording changed:** the old text said to return to sign in to request a new email. Signing in to an
unverified account only answers "Verify your email before signing in." with no resend control. Registering again with
the same address does send a new link, and keeps the first password.

## Evidence

| Check | Result |
| --- | --- |
| `npm test` | 346/346 |
| `npm run lint`, `npm run build` (includes `tsc -b`), `check:pwa` | pass |
| `check:colors` | no finding in the changed files (existing findings elsewhere) |
| Playwright, local backend, iPhone 15 and SE: `email-links` (new), `onboarding-account`, `session-renewal`, `analytics-choice` | 27 passed, 3 skipped by design |
| axe on all four states, light and dark | no violations |
| Production build against the local backend, 375, 390, 393, 430, 768, 1024 and 1440 wide | one confirm request per visit, no horizontal overflow |

The password-reset success reply is mocked in the browser checks. The full Playwright suite was not run. One
`npm test` run hung in a Vite-based test file while the machine was loaded; the file passed alone and the full run
passed twice afterwards. Browser captures are not device evidence; no phone, mail-client or VoiceOver check was done.

Screenshots: [verified light](screenshots/sp-web-verify/verified-light.png),
[verified dark](screenshots/sp-web-verify/verified-dark.png),
[bad link light](screenshots/sp-web-verify/invalid-light.png),
[bad link dark](screenshots/sp-web-verify/invalid-dark.png),
[reset light](screenshots/sp-web-verify/reset-light.png),
[reset dark](screenshots/sp-web-verify/reset-dark.png).

## Analytics question skipped on these pages (owner decision, 1 December)

A browser with no stored choice used to get the full-screen "Help improve ShelfPick?" sheet over both pages, hiding the
result. `AnalyticsChoice.tsx` now skips it on `/verify-email` and `/reset-password`, as it already did for guest voting
links. Without a stored choice the analytics library is not loaded and nothing is sent or stored; the question appears
on the next other page loaded, including web Log in. The `email-links` browser test checks all three
([first visit](screenshots/sp-web-verify/first-visit.png)). A browser that already chose "Share usage data" behaves as
before.

## Website deploy: what would be published

The live bundle at `board-game-picker-web.onrender.com` was built from **506de60** (22 November, version 1.2.1,
purchases off), read on 1 December. The list below compares it with `origin/sp-build-30` 72397b3 (PR #71) plus this
branch.

### What changes for web visitors

| Area | Change |
| --- | --- |
| Email links | The pages above. |
| Guest voting | Results list the most-voted game first, "1 vote" is singular, flat rows. Shared styles changed too. The "Get ShelfPick" link is already live. |
| Hosting a group vote | Flat shortlist and results, smaller QR tile, one-row join link. |
| Sign-up and onboarding | "Phone voting is unavailable" line removed; BG Stats note points to Settings → Import plays. |
| Sign-in | The web app now renews the sign-in on opening, returning and reconnecting. The API already issues 90-day tokens. |
| Offline | Plays logged offline queue in browser storage and sync once. Shelf, up to 400 plays, players, scoresheets and the profile (email, name, preferences, plan) are saved in the browser. Sign-out clears the saved copies; unsynced plays stay for that account. |
| Look | Redesigned Tonight (Lora and Nunito Sans), Discover, Shelf, Stats, Plays and game detail; one selected state; no gold on the tabs; flat Settings; compact Year in Review notice. |
| Safer actions | Deleting a play or removing a game asks first; Discover's Hide has undo. |
| For You | Free shows the first 3 picks and counts the locked ones; shorter explanation; Top 100 and its notice are gone. |
| Credits | BoardGameGeek logo on product screens. |
| Analytics (opt-in only) | New funnel events (`account_created`, `second_session`, `first_pick_shown`, `paywall_viewed`) and revised import sources. |
| Dependencies | `react-router-dom` 7.18.7 (security advisories; in PR #71). |
| Not on the web | No Pro purchase or Restore buttons (the page says Pro is bought in the iPhone app), no tip jar (`VITE_PURCHASES_ENABLED=false`), no haptics or App Store review prompt. |
| Version shown | Settings reads 1.3.2 (30). |

### Before deploying

1. Merge PR #72 into `main` (PR #71 is already merged). Deploying `main` before that omits these pages.
2. No API deploy is needed: neither branch changes `backend/` or `render.yaml`. Notes record the API deployed at
   1375fab on 30 November; `/health` answered 200 on 1 December. A `render.yaml` change on `main` can deploy by itself.
3. Check the hosted privacy policy covers the browser storage above and the 90-day sign-in.
4. Confirm the web service's branch and values: `VITE_API_BASE_URL`, `VITE_PURCHASES_ENABLED=false`,
   `VITE_LEGAL_DRAFTS_ENABLED=false`. Note the current deploy ID for rollback.
5. Deploy `board-game-picker-web` only.

### Verify after deploying

- [ ] The bundle shows the merged commit, `shelfpick-purchases-off` and the production API address.
- [ ] Direct loads of `/verify-email`, `/reset-password`, `/forgot-password`, `/login` and a
      `/game-night/join/…` link open the app; the three security headers are present.
- [ ] On an iPhone, sign up with a test address in the app, tap the email link, read "Email verified", return to the
      app and sign in. Tap the link again: "already used" guidance.
- [ ] Reset that password from the email link, then sign in on the app with the new one.
- [ ] The web link on both pages reaches Log in, and web sign-in works.
- [ ] Host a vote on build 30, vote from a second phone with no account, close it: ranked results, "1 vote",
      no analytics question, "Get ShelfPick" opens the App Store.
- [ ] A browser that used 1.2.1 shows the new version after one reload (service worker) and stays signed in.
- [ ] Offline: log a play, reconnect, exactly one entry; sign out and confirm the shelf copy is gone.
- [ ] Settings shows 1.3.2 (30), no tip jar; the Pro page has no purchase buttons.
- [ ] Light and dark on the phone; VoiceOver reads the result on the verify page.

**Rollback:** roll the static site back to the previous deploy (506de60). It has no migration. Plays still queued
in a browser would wait there until the newer version returns.
