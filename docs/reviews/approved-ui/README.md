# ShelfPick visual review

Open comparison.pdf or comparison.html locally. Each pairs the build 45 browser capture with the implemented screen on the same 430 × 932 viewport. Both files contain the images. All captures use local fixtures. The play editor uses matching player history to exercise personal bests, so the records can differ.

The 14 views cover Plays, Edit play, Tonight, the pick result, ranking, Shelf, game history, Discover, three Stats views, Settings, Profile and Picker defaults. Update notes now follow recent games. Share and list sizes appear when there are ranked games. The Shelf row keeps the publication year in its accessible name and the detail view shows it visually.

Chrome captures include dark at 430, light at 375, black at 390 and dark at 768, 1024 and 1440 pixels. Each set includes a separate update notice capture. All 84 primary captures fit their viewport widths. Keyboard selection of playing time and automatic winner changes were checked at each width. Ranking was checked with empty, populated and failed responses. At 390px, 200% root text caused no document overflow on Tonight, Plays, Stats or Picker defaults.

428 frontend tests, lint, build, PWA checks and git diff --check passed. The colour scan completed with 35 existing warnings. The shared workflow file was missing. The workspace tidy scan reported 19 findings including worktree locations. No external changes or physical device checks.
