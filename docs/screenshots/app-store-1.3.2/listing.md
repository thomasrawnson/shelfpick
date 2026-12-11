# ShelfPick 1.3.2: App Store screenshots and description

## Screenshot order

| # | File | Caption | Line under it | Description section |
|---|---|---|---|---|
| 1 | 01-pick.png | Tonight's game, picked | From your own shelf, with the reasons why | PICK TONIGHT'S GAME |
| 2 | 02-group-vote.png | Let the group vote | Friends scan and vote on their own phones | LET THE GROUP VOTE |
| 3 | 03-shelf.png | Your whole collection | Import your shelf from BoardGameGeek | YOUR COLLECTION |
| 4 | 04-game-detail.png | Every game at a glance | Players, time, weight and your history | YOUR COLLECTION |
| 5 | 05-plays.png | Log every game night | Who played and who won, even offline | LOG EVERY PLAY |
| 6 | 06-year-in-review.png | Your year in games | Share your Year in Review card | YOUR YEAR AT THE TABLE |
| 7 | 07-stats.png | See how you play | Trends, streaks and your H-index | YOUR YEAR AT THE TABLE |
| 8 | 08-for-you.png | Find your next game | Full For You list with optional ShelfPick Pro | DISCOVER, SHELFPICK PRO |

All are 1206 x 2622, no transparency (iPhone 6.3-inch slot, the one the live listing uses).

## Description (plain text, paste as it is)

```text
Spend less time choosing. Spend more time playing.

Got a shelf full of board games but never know what to play? ShelfPick picks from the games you own, then helps you keep track of every game night. Free to download, with a free account.

PICK TONIGHT'S GAME
Say how many are playing and how long you have. ShelfPick suggests games from your own shelf and tells you why each one fits.

LET THE GROUP VOTE
Make a shortlist and open a vote. Friends scan the code and vote on their own phones, with no app or account needed.

YOUR COLLECTION
Import your BoardGameGeek collection or add games yourself. See player count, play time, weight and your history for each game, and keep a Want to Play list.

LOG EVERY PLAY
Record who played, the scores and who won, with built-in scoresheets for many games. No signal? Your play is saved on your phone and syncs later. You can also import your BG Stats history.

YOUR YEAR AT THE TABLE
Follow your trends, streaks and H-index, then turn your month or year into a recap card to share.

DISCOVER
Browse what's hot and preview suggestions picked For You.

SHELFPICK PRO (OPTIONAL)
Everything above is free to use. ShelfPick Pro adds the full For You list, records and head-to-head stats, stats filters, Help my H-index when picking, custom scoresheets and a live game timer.

Choose Pro Yearly (auto-renewing subscription) or Pro Lifetime (one-time purchase). Pro Yearly renews automatically every year at the price shown in the app unless you cancel at least 24 hours before the end of the current period. Manage or cancel it in your Apple Account settings. Payment is charged to your Apple Account.

Terms of Use: https://plutonightlabs.com/shelfpick/terms/
Privacy Policy: https://plutonightlabs.com/shelfpick/privacy/
Apple's standard terms: https://www.apple.com/legal/internet-services/itunes/dev/stdeula/

ShelfPick is an independent app by Pluto Night Labs. Game information is provided in part by BoardGameGeek. ShelfPick is not affiliated with or endorsed by BoardGameGeek.
```

## How the images were made

Browser captures of the 1.3.2 web build (commit 1375fab) with a local test account and invented sample games. No BoardGameGeek artwork. They are not iPhone or Simulator captures and have no status bar.

Regenerate from `frontend/`:

```bash
APP_STORE_SHOTS=1 E2E_PHONE_VOTING_ENABLED=true npx playwright test e2e/app-store-screenshots.spec.ts --project="iPhone 15"
```
