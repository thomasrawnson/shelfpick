# SP-STORE-01 manifest

Written by `check.mjs`. Edit the text files, then run it again.

## Apple: App name

- **Current:** ShelfPick: Board Game Picker
- **Proposed:** ShelfPick: Board Game Picker
- **File:** [ios/en-GB/name.txt](ios/en-GB/name.txt)
- **Size:** 28 characters, 28 bytes (limit 30 characters)
- **Source of current value:** Public store page, checked 27 Dec 2026
- **Why:** No change. Says what the app does.

## Apple: Subtitle

- **Current:** Collection, plays & group vote
- **Proposed:** Collection, plays & group vote
- **File:** [ios/en-GB/subtitle.txt](ios/en-GB/subtitle.txt)
- **Size:** 30 characters, 30 bytes (limit 30 characters)
- **Source of current value:** Public store page, checked 27 Dec 2026
- **Why:** No change. Adds the three jobs the name leaves out.

## Apple: Promotional text

- **Current:** Your 2026 Year in Review is here. Pick tonight’s game, let friends vote on their phones and log every play. Free with an account; optional ShelfPick Pro.
- **Proposed:** Pick tonight’s game from your own shelf, let friends vote on their phones, then log the scores and who won. Free with an account; optional ShelfPick Pro.
- **File:** [ios/en-GB/promotional-text.txt](ios/en-GB/promotional-text.txt)
- **Size:** 153 characters, 155 bytes (limit 170 characters)
- **Source of current value:** Public store page, checked 27 Dec 2026
- **Why:** Evergreen replacement. Switch on 1 February 2027, once the Year in Review campaign ends.

## Apple: Keywords

- **Current:** Not public. The last plan in this repository is “game night,game picker,play tracker,score tracker,scoresheet,stats,recap,decide,random,friends,shelf”; read the real field in App Store Connect first.
- **Proposed:** game night,game picker,play tracker,score tracker,scoresheet,stats,tabletop,library,random,decide
- **File:** [ios/en-GB/keywords.txt](ios/en-GB/keywords.txt)
- **Size:** 97 characters, 97 bytes (limit 100 bytes)
- **Source of current value:** fastlane/store_listing.rb and docs/marketing/custom-product-pages.md
- **Why:** Keeps the four phrases the custom pages use. Swaps recap, friends and shelf for tabletop and library. See Keywords in README.md.

## Apple: Description

- **Current:** Same opening lines, sections in the order pick, vote, collection, plays, year, discover.
- **Proposed:** see the file
- **File:** [ios/en-GB/description.txt](ios/en-GB/description.txt)
- **Size:** 2102 characters, 2102 bytes (limit 4000 characters)
- **Source of current value:** Public store page, checked 27 Dec 2026
- **Why:** Moves scores and wins up to third, to match the screenshots, and says the host needs an account. The Pro, billing, legal and BoardGameGeek text is unchanged.

## Google: Title

- **Current:** ShelfPick
- **Proposed:** ShelfPick: Board Game Picker
- **File:** [android/en-GB/title.txt](android/en-GB/title.txt)
- **Size:** 28 characters, 28 bytes (limit 30 characters)
- **Source of current value:** Public store page, checked 27 Dec 2026
- **Why:** “ShelfPick” alone does not say what the app does. Matches Apple.

## Google: Short description

- **Current:** Pick your next board game, log plays and remember every game night.
- **Proposed:** Pick from your shelf, let friends vote, then log scores and wins.
- **File:** [android/en-GB/short-description.txt](android/en-GB/short-description.txt)
- **Size:** 65 characters, 65 bytes (limit 80 characters)
- **Source of current value:** Public store page, checked 27 Dec 2026
- **Why:** Adds the group vote, the clearest difference.

## Google: Full description

- **Current:** Opens “ShelfPick helps you choose what to play…”, with voting last.
- **Proposed:** see the file
- **File:** [android/en-GB/full-description.txt](android/en-GB/full-description.txt)
- **Size:** 1310 characters, 1310 bytes (limit 4000 characters)
- **Source of current value:** Public store page, checked 27 Dec 2026
- **Why:** Opens with the problem and puts pick, vote and scores first. No Pro or billing text, because recorded Android builds have purchases off. The BoardGameGeek credit is unchanged.

## Check results

| Check | Result | Detail |
| --- | --- | --- |
| Apple App name within 30 characters | Pass | 28 characters, 28 bytes |
| Apple App name has no stray whitespace | Pass |  |
| Apple Subtitle within 30 characters | Pass | 30 characters, 30 bytes |
| Apple Subtitle has no stray whitespace | Pass |  |
| Apple Promotional text within 170 characters | Pass | 153 characters, 155 bytes |
| Apple Promotional text has no stray whitespace | Pass |  |
| Apple Keywords within 100 bytes | Pass | 97 characters, 97 bytes |
| Apple Keywords has no stray whitespace | Pass |  |
| Apple Description within 4000 characters | Pass | 2102 characters, 2102 bytes |
| Apple Description has no stray whitespace | Pass |  |
| Google Title within 30 characters | Pass | 28 characters, 28 bytes |
| Google Title has no stray whitespace | Pass |  |
| Google Short description within 80 characters | Pass | 65 characters, 65 bytes |
| Google Short description has no stray whitespace | Pass |  |
| Google Full description within 4000 characters | Pass | 1310 characters, 1310 bytes |
| Google Full description has no stray whitespace | Pass |  |
| Keywords: no space beside a comma, no duplicates, each over two characters | Pass |  |
| Keywords: the four custom-page phrases are kept | Pass |  |
| Keywords: only the custom-page phrases repeat a word from the name or subtitle | Pass | game night, game picker |
| Both descriptions link https://plutonightlabs.com/shelfpick/terms/ | Pass |  |
| Both descriptions link https://plutonightlabs.com/shelfpick/privacy/ | Pass |  |
| Apple description links Apple's standard terms | Pass |  |
| Google copy has no Pro, Apple or billing wording | Pass |  |
| ios: exactly six ordered PNGs | Pass | 01-pick.png, 02-group-vote.png, 03-result.png, 04-shelf.png, 05-scoresheet.png, 06-month.png |
| ios: all 1206x2622, 8-bit RGB, no alpha, under 8 MB | Pass |  |
| ios: all different | Pass |  |
| android: exactly six ordered PNGs | Pass | 01-pick.png, 02-group-vote.png, 03-result.png, 04-shelf.png, 05-scoresheet.png, 06-month.png |
| android: all 1080x1920, 8-bit RGB, no alpha, under 8 MB | Pass |  |
| android: all different | Pass |  |
