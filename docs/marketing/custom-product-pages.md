# ShelfPick App Store listing and custom product pages

11 Dec 2026. Revised from the owner's plan of the same date. Nothing here has been entered in App Store Connect.

Live today: 1.3.3, name "ShelfPick: Board Game Picker", subtitle "Collection, plays & group vote", six screenshots, no custom product pages. The live file names match the uncaptioned captures in `docs/screenshots/app-store-1.3.3/`; check the live page to confirm.

## Order of work

1. Next app version: enter the new keyword field, the default screenshots and the default promotional text. As far as we know, the keyword field and default screenshots only change with a new version (not stated on the Apple pages checked).
2. Custom product pages can be submitted for review on their own. Create Year in Review first (December and January only), then Group vote, then Score tracker.
3. Assign keywords once the version with the new keyword field is approved. Apple allows keywords "from your latest approved app version".
4. After 2 to 4 weeks, compare conversion per page in App Analytics. Rewrite pages that do worse than the default.

Not doing yet: a Product Page Optimization test (two ratings suggests too little traffic for a result), and the Collection and Family pages (wait for data).

## Keyword field (98 of 100 characters)

```text
tracker,score,scoresheet,night,stats,log,library,shelf,tabletop,family,friends,recap,decide,random
```

Before replacing the current field, compare the two so no useful term is lost. No competitor or BoardGameGeek names.

## Screenshots

All are 1206x2622 (iPhone 6.3-inch slot), in `docs/screenshots/app-store-next/`.

### Default page

| # | File | Caption |
|---|---|---|
| 1 | default/01-pick.png | Pick tonight's board game in seconds |
| 2 | default/02-group-vote.png | Group vote, no app needed |
| 3 | default/03-plays.png | Log plays, scores and winners |
| 4 | default/04-shelf.png | Your board game collection |
| 5 | default/05-stats.png | Your stats, streaks and H-index |
| 6 | default/06-discover.png | Find your next board game |

### Custom pages

Upload each page's three images in order, then default 04, 05 and 06.

| Page | Images | Keywords to assign |
|---|---|---|
| Year in Review | year-in-review/01 to 03 | stats, recap |
| Group vote | group-vote/01 to 03 | decide, random, friends |
| Score tracker | score-tracker/01 to 03 | tracker, score, scoresheet, log |

"group vote", "picker" and "plays" are in the name or subtitle, not the keyword field. If App Store Connect offers them, add "group vote" and "picker" to Group vote and "plays" to Score tracker. Keep each keyword on one page. "night" is held back for a Family page.

For Year in Review, switch to a monthly recap angle or hide the page in February.

## Promotional text (170 characters at most; does not affect ranking)

**Default**

> Can't choose a board game? Pick one from your own shelf, let friends vote on their phones, then log who won.

**Year in Review**

> Your 2026 at the table: plays, games, streaks and your most played. Turn your year into a recap card and share it.

**Group vote**

> Make a shortlist and open a vote. Friends scan the code and vote on their own phones, with no app or account needed.

**Score tracker**

> Record who played, the scores and who won, with scoresheets for many games. No signal? Your play is saved and syncs later.

## Remaining checks

- iPad: the app is built for iPad but the public listing data shows no iPad screenshots. Check App Store Connect. No iPad images were made.
- The images are browser captures of the web build on branch `sp-ui-08-five-tab-polish` (build 37), with invented games. They are not Simulator or iPhone captures. Compare them with the version you submit.
- The scoresheet image uses a built-in sheet shown under an invented title.

## Google Play

The same 15 screenshots at 1080x1920 are in `docs/screenshots/play-store-next/`, with the same set and file names. For the main listing use `default/` (Play takes 2 to 8 phone screenshots). The other folders can serve Play custom store listings. The promotional text above is longer than Play's 80-character short description, so it does not carry over.

## Real covers

A second set uses nine real games with their BoardGameGeek-hosted covers, in `docs/screenshots/app-store-covers/` (1206x2622) and `docs/screenshots/play-store-covers/` (1080x1920). Same sets and file names as the fictional set. These folders are git-ignored: the box art belongs to the publishers, and BoardGameGeek's permission does not cover it. Using this set is the owner's decision. The cover-image permission request to BoardGameGeek (`docs/sp-launch-03-bgg-permission-request.md`) is still open.

Backgrounds are one Gemini-generated image per page in `docs/marketing/backgrounds/` (768x1344, `gemini-2.5-flash-image`, 9:16), with a darkening overlay behind the headline. Palettes: Default emerald to gold, Group vote teal to sky blue, Year in Review amber to burgundy, Score tracker plum to coral. The prompt asks for a smooth gradient, soft light, faint low-contrast dice, meeples, cards and hex tiles near the edges, a calm centre, and no text, logos, people or real game art. To regenerate, run `docs/marketing/backgrounds/generate.py` with `GEMINI_API_KEY` set.

## Regenerate

From `frontend/`, with the local database running and scoresheets seeded (`python -m scripts.seed_scoresheets` in `backend/`). Needs Google Chrome.

```bash
APP_STORE_SHOTS=1 E2E_PHONE_VOTING_ENABLED=true npx playwright test e2e/app-store-screenshots.spec.ts --project="iPhone 15"
```

For the real-cover set, first write the game details (needs `BGG_API_TOKEN` in `backend/.env`):

```bash
cd backend && PYTHONPATH=. .venv/bin/python ../frontend/e2e/store_games.py
cd ../frontend && STORE_COVERS=real APP_STORE_SHOTS=1 E2E_PHONE_VOTING_ENABLED=true npx playwright test e2e/app-store-screenshots.spec.ts --project="iPhone 15"
```

## Status, 2026-12-14

- Custom pages Year in Review, Group vote and Score tracker were submitted to App Review with the real-cover set. Their keywords come from the live field: Group vote has game night and game picker, Score tracker has score tracker and play tracker, Year in Review has none.
- Live keyword field (1.3.3): `board games,game night,collection,game picker,play tracker,tabletop,wishlist,score tracker`. The new field above drops game night, game picker, play tracker and score tracker. Custom page keywords are chosen from the latest approved version, so the pages above would lose those keywords when the new version is approved. Decide before the next version: keep those four (they are about 47 characters, so about 51 remain) or accept the loss and reassign.
- Google Play: the six real-cover phone screenshots are saved as a draft on the default listing, not yet sent for review.
- Upload helper: `fastlane/store_listing.rb` (see `docs/ios-release-fastlane.md`).
