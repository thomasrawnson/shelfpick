# Prompt: update the Pluto Night Labs site with the new ShelfPick screenshots

Run this from `/Users/tomrawnson/Developer/pluto-night-labs/studio/pluto-night-labs-site`. Paste everything under the line.

---

Update the ShelfPick content on the Pluto Night Labs site with the new captioned store screenshots. This is a local change on a new branch. Do not push to `main`, deploy, or run `wrangler deploy`: pushing to `main` deploys production, so stop at a local branch with a passing build and report.

Read first: `AGENTS.md`, then `/Users/tomrawnson/Developer/pluto-night-labs/studio/pluto-standards/CORE.md` and `standards/DEVELOPMENT-WORKFLOW.md`. Preserve unrelated working-tree changes and the ShelfPick legal pages (`src/pages/shelfpick/privacy.astro`, `terms.astro`, `support.astro`).

## What changed

The ShelfPick repo (`/Users/tomrawnson/Developer/pluto-night-labs/apps/shelfpick`) has a new set of 15 captioned App Store screenshots: a coloured Gemini-generated background, a big two-line caption, framed phone, real board game covers. Sets: `default` (six), `group-vote`, `year-in-review`, `score-tracker` (three each). Plan and background prompts: `docs/marketing/custom-product-pages.md`.

Image sources, both 1206x2622 PNG:
- **Real covers (chosen for the stores, do not commit to the ShelfPick repo):** `apps/shelfpick/docs/screenshots/app-store-covers/`. Copy from there.
- **Fictional covers (rights-safe, committed):** `apps/shelfpick/docs/screenshots/app-store-next/`. Same names.

Use the real-cover set to match the store listing, but the box art belongs to publishers and BoardGameGeek's cover permission is still open. Make the set a single constant or folder so it can be switched to the fictional set in one edit, and say so in your report.

## Tasks

1. Look at the current ShelfPick pages: `src/pages/shelfpick/index.astro` (landing page), plus the ShelfPick entries in `src/pages/apps.astro`, `products.astro`, `software.astro`, `about.astro`, `index.astro`, and styles in `src/styles/shelfpick*.css`. List where ShelfPick screenshots or product imagery appear and what they currently show.
2. Replace the landing page screenshots with the new `default` set (01 to 06, in order). Keep alt text accurate to what each shows (for example "Group vote: host phone with QR code and a friend's ballot"). Resize and compress to sensible web sizes (for example 600px wide, WebP or optimised PNG), keep the originals' aspect ratio, and use `loading="lazy"` below the fold. Follow `public/README.md` and `MEDIA-SELECTION.md` for where media lives and how `media_manifest.json` is updated.
3. Add a short section to the landing page that shows the three feature pages: group vote (two phones), score tracker with offline play, and the year-in-review recap and share card. Reuse existing components and copy tone; no prices, no "free" claims, no new product claims beyond what the screenshots show.
4. Update the ShelfPick card or thumbnail on the other listing pages (`apps`, `products`, `software`, home) to use the new `01-pick` image if they show a screenshot.
5. Check mobile and desktop widths with the dev server. Confirm no layout shift, no broken images, and that the privacy, terms and support routes are unchanged.
6. Run `npm run build` and any test or lint script in `package.json`. Fix failures you caused.

## Rules

- Create a branch such as `sp-site-screenshots`. Commit locally only if the repo workflow expects it; never push, open a PR, or deploy without the owner's say-so.
- Do not touch app copy about pricing, privacy or data handling, and do not alter the legal pages.
- Do not use Simulator or browser captures as "device screenshots" in any wording. These are browser-rendered store graphics.

## Report

State: the branch and SHA, files changed, which image set is wired in and how to switch it, build and test results, screenshots of the landing page at mobile and desktop widths, and anything you could not verify. Do not say anything is live.
