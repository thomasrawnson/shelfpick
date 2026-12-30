# Store pages, second refresh (30 December 2026)

New screenshots, a new Google banner and new text for both stores.

## Done on 30 December 2026, with Tom's approval

- Apple promotional text changed. The new text shows on the public UK page.
- The three Apple custom pages with real covers were hidden. Their links now open the normal page.
- Google title, short description, full description, seven screenshots and banner approved by Google and published the same day, together with Android 1.3.10 (11). The six draft images with real covers were removed from the listing. They are still in the Play Console asset library.
- All eight new Google images carry Google's AI label, because the painted covers were made with AI. The app icon already had it.

Not done: Apple's main images, subtitle, keywords and description still wait for the next app version.

Look at `previews/` first. Research and sources are in [research.md](research.md).

## Before and after

| | Now | New |
| --- | --- | --- |
| Screenshots | Plain app screens with no words. Google still shows the old design. | Seven per store. A short caption, one large app screen, and painted boxes of invented games. |
| First three images | A form, a list, a game page | Pick a game, friends vote, scores and winner |
| Google banner | Logo on flat green | “What shall we play tonight?” over a shelf of invented games |
| Apple name | ShelfPick: Board Game Picker | No change. It was third in UK results for “board game picker”. |
| Apple subtitle | Collection, plays & group vote | Play tracker, scores & voting |
| Apple keywords | Repeat words already in the name and subtitle | 13 single words with no repeats |
| Google title | ShelfPick | ShelfPick: Board Game Tracker |
| Google short text | Pick your next board game, log plays and remember every game night. | Pick tonight’s board game, let friends vote, then track plays, scores and stats. |
| Descriptions | Capital-letter headings; Google puts voting last | Plain headings, main search words first, 1.3.10 features added |

Apple’s Pro, billing and legal text is unchanged. Google’s text does not mention Pro, because Pro is sold on iPhone only.
Every screenshot shows features on the Free plan.

## What was kept from sp-store-01

Kept: the story order (pick, vote, scores), the painted covers, and the rule that Google’s page never mentions Pro.
Replaced: the two-tone background, small cards with a lot of text, long captions and capital-letter headings.

## State of the stores before these changes

- Apple: 1.3.10 is live. No version is open for editing, so the main page’s images, subtitle, keywords and description are locked.
- Apple custom pages: Group vote, Score tracker and Year in Review are approved and visible. All three show real publisher covers, including Catan, Ticket to Ride, Wingspan, Azul and Codenames. Permission is unsettled.
- Google: 1.3.10 (11) is approved and waiting for someone to press Publish. It is the only change in that bundle.
- Google listing: an unsent draft from 14 December holds six screenshots with real covers. It is not public. Uploading the new images must replace all six.

## Upload steps, after approval

Take a fresh look at both consoles before saving anything.

### Google Play

1. Publish 1.3.10 first, or together with this. The new text mentions expansions and the automa score, which need 1.3.10.
2. Open Grow users, Store presence, Store listings, Default store listing, Edit.
3. Paste the title, short description and full description from `android/en-GB/`.
4. Remove all six draft phone screenshots. Upload the seven from `android/en-GB/screenshots/` in number order.
5. Replace the feature graphic. The form had no alt text field on 30 December; `alt-text.txt` is there in case one appears. Label every image as made with AI.
6. Save, then send for review. Managed publishing is on, so it goes public only when someone presses Publish.

### Apple, possible now

1. Promotional text: paste `ios/en-GB/promotional-text.txt` on version 1.3.10. Apple’s help says this can change without a new version.
2. Custom pages: hide them, or replace their images and submit them for review. Suggested image order:
   - Group vote: 02, 01, 04, 03, 05, 06, 07
   - Score tracker: 03, 05, 06, 04, 01, 02, 07
   - Year in Review: 07, 06, 03, 05, 04, 01, 02
   Hiding removes the real covers soonest. The old pages stay up while replacements are in review.

### Apple, with the next app version

1. Create the version, then set the subtitle, keywords and description from `ios/en-GB/`.
2. Replace the six 6.1-inch screenshots with the seven from `ios/en-GB/screenshots/`, in number order.
3. The keyword field drops the phrases assigned to the Group vote and Score tracker pages. Apple’s help does not say what happens to those assignments. After approval, assign `vote`, `group` and `night` to Group vote, and `keeper`, `scoresheet` and `log` to Score tracker.

Do not run `fastlane/store_listing.rb default go`. It writes old keywords and expects exactly six images.

There may be a quicker route for the main images. Apple allows a product page test without a new app version, and its screenshots can then be applied to the main page. It needs review, applying cannot be undone, and it has not been tried here. It does not change the subtitle, keywords or description.

### By 1 February 2027

Switch Apple’s promotional text to `promotional-text-from-february.txt`. Review the Year in Review page too.

## Rollback

The live text and screenshots from before this change are in `live-2026-12-30/`. The old Google banner is `docs/android/graphics/play-feature-graphic-1024x500.png`.

- Google: put those files back in the default listing, save, send for review and publish.
- Apple promotional text: paste the old text back.
- Apple main page: needs another version, or a product page test.
- Hidden custom pages can be made visible again. Do not restore their real-cover images.

## Checks

- `node docs/marketing/sp-store-02/check.mjs` passes: lengths, repeated keywords, Pro wording, links, image sizes and no transparency.
- Every image was viewed large, and the first three at the size used in search results.
- The app screens come from the 1.3.10 code running in a browser with made-up data. They were not compared with 1.3.10 on a real iPhone or Android phone.
- The gold player piece is cut from the app icon. The covers are from `docs/marketing/covers/`. No paid images were made.

## Make the images again

1. Capture: from `frontend/`, with the normal end-to-end test database running, run `npx playwright test e2e/app-store-screenshots.spec.ts --project="iPhone 15" -g "default page screens"`.
2. Lay out: `node docs/marketing/sp-store-02/compose.mjs`
3. Check: `node docs/marketing/sp-store-02/check.mjs`

Run without `-g`, the capture file also overwrites images in `docs/screenshots/`.
