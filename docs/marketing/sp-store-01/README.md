# SP-STORE-01: store page update

Prepared 27 December 2026 for Tom's review. Nothing here has been uploaded or published.

## Decision summary

The two store pages now tell one story: pick a game, let friends vote, log who won.

- **Audit findings confirmed.** On 27 December both public galleries had no captions, and neither showed a pick result or a group vote.
- **Google title:** change "ShelfPick" to "ShelfPick: Board Game Picker".
- **Apple name and subtitle:** no change.
- **Descriptions:** scores and wins move up. The account a host needs, and the guests' exception, are both stated.
- **No Pro or billing text on Google.** Recorded Android builds up to 1.3.8 (8) have purchases off.
- **BG Stats is left out of the Google description,** because Google indexes that text and the brief rules out competitor keywords. Import itself is in the shared code.

## Files

| What | Where |
| --- | --- |
| Previews, live against proposed | [Apple](previews/apple-comparison.png), [Google Play](previews/google-comparison.png) |
| Copy, one file per field | [ios/en-GB](ios/en-GB/), [android/en-GB](android/en-GB/) |
| Screenshots | [Apple, 1206x2622](ios/en-GB/screenshots/default/), [Google Play, 1080x1920](android/en-GB/screenshots/default/) |
| Current and proposed values, sizes, checks | [MANIFEST.md](MANIFEST.md) |

## Screenshots

| # | Headline | Shows |
| --- | --- | --- |
| 1 | 3 players. 1 hour. What fits? | A pick, its reasons, player count and time |
| 2 | Friends vote without the app | The host's code and a guest's ballot |
| 3 | See who won, and by how much | A saved result with places and scores |
| 4 | Bring your collection over | The import confirmation above a filled shelf |
| 5 | Keep score as you play | A built-in scoresheet, which is free |
| 6 | 18 plays in one month | The monthly recap |

- Headlines 3 and 6 changed from the brief's drafts to match what each screen shows.
- Games, covers, names, scores and the voting link are invented. The scoresheet is a real built-in sheet shown under an invented title.
- The box art is made up too. Gemini painted it from written descriptions of invented scenes, and the titles were set afterwards. The paintings, finished covers and both scripts are in `docs/marketing/covers/`. Real shelves show BoardGameGeek covers. The custom pages still use the older drawn covers when `STORE_COVERS` is unset.
- **These are browser renders of the app, not Simulator or phone captures.** They were compared with both real apps on 28 December. See Comparison with the apps.
- They match the 1.3.8 code. Publish them with 1.3.8 or later.
- The recap in 6 includes the app's own "Powered by BGG" credit.

## Keywords

`game night,game picker,play tracker,score tracker,scoresheet,stats,tabletop,library,random,decide` (97 of 100 bytes)

- **Kept:** the four phrases recorded against the live Group vote and Score tracker pages. They repeat words from the name, which Apple advises against, but removing them could affect those pages. Apple's pages don't say what happens to an assignment when its keyword goes.
- **Added:** tabletop, library. **Left out:** recap, friends, shelf, log, wishlist.
- **Against the audit's field:** it left out decide and random. They fit, and they match what the app does.
- **Page plan affected:** the plan gave recap to Year in Review and friends to Group vote. Neither would be available.
- There is no search volume or ranking evidence behind these choices.

## Approval

Tom approved the 12 screenshots, with the painted box art, on 28 December 2026. Later that day the app comparison changed the player initials in Apple 3 and 5 and Google 3 from all green to the colours the app uses. Tom has not reviewed that change. Uploading to either store has not been approved.

## What was checked

On `a864e1d` plus the uncommitted capture spec, with a throwaway local database:

| Check | Result |
| --- | --- |
| Capture spec, iPhone 15 project | All 4 tests passed, with the painted covers in place |
| Custom-page images, before and after | All 18 match (at most 0.051% of pixels differ) |
| `npm test` | 437 passed (before the painted covers, which change no app code) |
| `npm run lint`, type check, `npm run check:pwa`, `git diff --check` | Passed |
| `npm run build` | Passed with CI's `VITE_API_BASE_URL`. Without it, the build stops by design |
| Copy and image checks (`check.mjs`) | 29 of 29 passed |
| Terms, Privacy and Apple terms links | All answered 200 |
| Picker scores in image 1 and the vote order | The real picker code gives the same scores and reasons |

Some capture runs failed along the way: two from test-code mistakes, and two when Docker stopped responding. All were fixed and rerun.

## Comparison with the apps

Both apps were built from `98fa4c3` on 28 December 2026 and run against the real backend with matching invented data. This is simulator and emulator evidence, not physical-device evidence.

| Screen | iPhone 18 Pro Simulator, iOS 27.3 | Android 16 emulator, WebView 133 |
| --- | --- | --- |
| 1 Pick | PASS | PASS |
| 2 Invite | PASS | PASS |
| 2 Guest ballot | PASS, in Safari | NOT RUN in full: it loaded and joined in Chrome, but a Chrome pop-up covered the capture |
| 3 Result | PASS after the colour fix | PASS after the colour fix |
| 4 Import and shelf | PASS | PASS |
| 5 Scoresheet | PASS after the colour fix | PASS |
| 6 Month | PASS | **FAIL**: the share picture lost its title and background |

Side by side: [iPhone](previews/iphone-app-check.png), [Android](previews/android-app-check.png).

- **Stand-ins:** the import did not contact BoardGameGeek, and covers came from this folder. Everything else, including scores, records and recap totals, came from the real code.
- **Expected differences:** the real scoresheet shows the real game's name above the table, where the image shows the invented one. The link is a sample address. The app also offers recent players and extra buttons outside the crop.
- **Android share picture:** the PNG itself was incomplete on every completed attempt, with two graphics drivers. It was complete when the canvas was created with `willReadFrequently: true`, which turns off accelerated drawing. The code is `renderMonthlyRecapCard` in `frontend/src/monthly-recap-card.ts`. This emulator's WebView is old, so phones may not be affected. No app code was changed.

## Open checks

1. Read the live keyword field and each custom page's keywords in App Store Connect.
2. On a real Android phone, open Stats, Recaps, Share this month, and check the picture has its title and cream background. See below.
3. Confirm 1.3.8 is approved on each store. Its status comes from project notes and was not rechecked.

## Rollout, by hand and in this order

Each step needs Tom's approval first.

1. Finish the open checks. Save the current copy, keywords, custom-page keywords and screenshots from both consoles.
2. **Google Play:** Main store listing, English (United Kingdom). Paste the three fields, upload the six images in order, save, then check the preview. Send for review, and publish when approved.
3. **App Store Connect:** in the next editable version, English (UK), paste the description and keywords and replace the 6.1-inch screenshots in order. Leave name and subtitle alone.
4. Check the custom pages still have their keywords, then submit.
5. **1 February 2027:** switch Apple's promotional text, and hide the Year in Review page or move it to a monthly angle.
6. Check both public pages the day after release.

**Don't run `fastlane/store_listing.rb default go` as it stands.** It would write the older keyword field. The change it needs is the `KEYWORDS` line, which this task left alone.

**Always set `APP_STORE_SHOTS_DIR` and `PLAY_SHOTS_DIR` when regenerating.** The default folders hold the older set, and mixing the two breaks the uploader's six-file check.

## Rollback

- **Google Play:** paste the saved copy back, restore the saved images and send for review.
- **Apple promotional text:** change it back at any time.
- **Apple description, keywords and screenshots:** put the saved ones back in the next version and submit it.
- Roll back at once for a wrong claim, a rejection or a broken image. Don't roll back on a few days of low numbers.

## Measurement

| Store | Exposure | Conversion |
| --- | --- | --- |
| Apple (App Store Connect, UK) | Impressions from App Store Search | Product page views to first-time downloads |
| Google (Play Console, UK) | Store listing visitors from Google Play search | Store listing visitors to first-time installers |

- **Baseline:** the 28 days before each store's change. Write the numbers down before uploading.
- **Compare:** the 28 days after, each store on its own. Note the exact date each change went live.
- **Seasonality:** Christmas and the Year in Review push raise the baseline, so a fall in January may not be the listing. Compare search with other sources over the same days.
- **Low volumes:** record counts as well as rates. Below about 100 page views in a period, treat the result as a hint and keep collecting.
- Title, copy and images change together, so the result can't show which one worked.

## Regenerate

From `frontend/`, with an isolated local database that has the test accounts and scoresheets, and `STORE_COVERS` unset:

```bash
APP_STORE_SHOTS=1 E2E_PHONE_VOTING_ENABLED=true APP_STORE_SHOTS_DIR=../docs/marketing/sp-store-01/ios/en-GB/screenshots PLAY_SHOTS_DIR=../docs/marketing/sp-store-01/android/en-GB/screenshots npx playwright test e2e/app-store-screenshots.spec.ts --project="iPhone 15" -g "default product page"
```

Then, from the repository root:

```bash
node docs/marketing/sp-store-01/check.mjs
```
