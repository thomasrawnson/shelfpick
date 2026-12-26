# Tab switching after build 46

Production web bundle in local Chrome, 390 × 844, 851 synthetic plays spread over 851 days. Each fixture API response waited 220 ms. Service worker disabled. Starting on Tonight, clicked each primary tab in order and measured to the first animation frame after detecting a shelf row, play row, Discover title, Stats chart or Tonight action area. Numbers in ms. Two repeat loops within 30 seconds, after one initial loop. These are local samples, not physical device timings or times to download all data.

| Tab | First before | First after | Repeat before | Repeat after |
| --- | ---: | ---: | ---: | ---: |
| Shelf | 259 | 36 | 258, 259 | 24, 28 |
| Plays | 1324 | 263 | 1303, 1300 | 27, 26 |
| Discover | 296 | 257 | 295, 287 | 26, 26 |
| Stats | 493 | 508 | 259, 262 | 26, 27 |
| Tonight | 27 | 27 | 26, 25 | 26, 27 |

Shelf reuses games and counts already requested by Tonight. The history fetch still requests five pages. The first page appears while later pages load. Forty rows mount initially, more on approach or via Show more plays. Confirmed 851 after scrolling, 142 of 851 for one game and all five pages requested on a pull. Forced second-page failure retained rows and retry recovered. Checked layouts at 390, 768, 1024 and 1440 px. Stats continues to refresh its six chart and filter requests in the background. The first Stats visit still waits for data.

Session memory lasts up to 30 seconds and clears on account, visibility or connectivity changes, writes and pull-to-refresh. No new persistent storage. 433 tests passed including expiry, renewal and account switching. Lint, production build, PWA checks and whitespace checks passed. Colour scan reported 35 existing warnings.
