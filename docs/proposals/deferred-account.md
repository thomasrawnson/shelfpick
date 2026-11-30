# Proposal: first pick before an account (SP-NEXT item 9)

**Status:** proposal only. Nothing here is built. Written against the SP-NEXT branch.

## Goal

A new person imports or adds games and sees a first pick without registering. If they then create an account, those games are already on their shelf.

## What stands in the way today

- `App.tsx` shows only the sign-in screen until there is a user; onboarding (and so import) comes after.
- Every collection and picker route depends on `get_current_user`, which also requires a verified email.
- Shelf rows (`user_games`), plays, players, rankings and picker sessions all belong to a `user_id`. `users.email` is required and unique.
- Registration needs a 13+ declaration and email verification before any session exists, so today the first pick is at least an inbox round trip away.

## Options

| | A. Preview without an account (recommended) | B. Guest account on the server |
|---|---|---|
| How | The app keeps the guest's choices on the device; a stateless endpoint picks from them | A real `users` row with no email, claimed later |
| Database migration | None | Yes: nullable email, guest marker, pending email |
| Personal data on our server before sign-up | None stored (the BGG username is sent to fetch the shelf) | Shelf and BGG username |
| Authentication changes | None | Significant: guest tokens, a second path through `get_current_user`, claim and merge |
| What a guest can do | Import, add games, pick | Anything not explicitly blocked |
| Size | **M** | **L** |

Choose A. It reaches the goal without touching authentication or stored accounts. B is worth it only if guests should keep plays and rankings before signing up.

## Option A design

### Flow

1. Sign-in screen gains **Try it first**.
2. The guest enters a BoardGameGeek username, or searches and adds games.
3. They choose player count and time, and see a pick with its reasons.
4. **Save your shelf** on the result opens registration. After the first sign-in the app adds the saved games to the account.

### Server

- New router `api/routers/preview.py`, unauthenticated:
  - `GET /preview/collection?username=` returns owned game IDs and catalogue metadata. It fetches from BGG and may fill the shared `games` catalogue, but writes no `user_games` row.
  - `GET /preview/search?query=` is the existing game search without ownership flags.
  - `POST /preview/pick` takes up to a fixed number of BGG IDs plus the picker criteria and returns matches.
- `services/collection_service.py`: split "fetch and parse a BGG collection" from "write ownership", so both paths share it.
- `services/picker_service.py`: `rank_matches` already takes a list of games. Call it with no plays, rankings or H-index boosts.
- `repositories/game_repository.py`: read catalogue games by BGG ID without a user scope.
- Limits (required, see risks): per-IP rate limits through `DatabaseAuthRateLimiter`, a cache of BGG collection results, a lower game cap than the signed-in sync, and a separate global slot pool in `services/workload_limits.py` so guests cannot use both signed-in `collection-sync` slots.

### App

- `App.tsx`, `routes.ts`: a public `/try` route.
- New `components/preview/` screens that reuse the onboarding import step, `PlayerStep` and a read-only `PickerResult` (no Log a play, no share).
- `api/client.ts`: preview calls without a token.
- New `guest-shelf.ts`: `{ bggUsername, addedIds[], players, playTime, savedAt }` in the device store used by `offline/store.ts`. No token, no personal fields beyond the BGG username.
- `AuthView.tsx`: **Try it first**, and a note that the games will be saved.

### Attaching guest data to the account

Registration does not return a session until the email is verified, so the transfer happens at the first sign-in on that device:

1. If a guest shelf exists, ask: **Add these games to your shelf?**
2. On yes, call the existing `POST /collection/sync` for the BGG username, then `POST /collection/games/{id}` for each manually added game. Both are already idempotent for ownership.
3. Pass player count and play time into onboarding as starting values, and skip its import step.
4. Delete the guest shelf only after every call succeeds; otherwise keep it and offer Retry.
5. If the person signs in to an existing account, the same question applies. Games are only added, never removed. A BGG sync does reconcile removals for BGG-sourced games, so ask separately before replacing a different saved BGG username.

Verification opened on another device cannot carry the guest shelf across. The screen after registration should say so.

### Analytics

`collection_import_completed` and `first_pick_shown` would fire before `account_created`. The funnel order in `docs/analytics/tracking-plan.md` changes, and a `guest` property would be needed to compare the two paths.

### Privacy and store

- Update `PRIVACY.md` and the hosted policy: the BGG username and chosen game IDs are sent before an account exists and are not stored against a person.
- The 13+ declaration is asked at registration today. Decide whether the preview needs it. This needs the owner's decision, with legal advice if unsure.
- Fewer forced sign-ups are in line with App Review guideline 5.1.1(v), which asks apps not to require an account for features that do not need one.

## Risks

| Risk | Mitigation |
|---|---|
| Anonymous callers drive BoardGameGeek traffic and could breach the API terms or get the token limited | Per-IP limits, caching, game cap, separate slots, a switch to turn preview off |
| The only two global sync slots are taken by guests, blocking signed-in users | Separate pool |
| Large collections make a slow first impression | Cap, progress state, show the first pick from games already in the catalogue |
| Picks without play history are weaker than signed-in picks | Say so on the result |
| Guest shelf lost on reinstall or verification on another device | Explain it; re-import by username takes seconds |
| Public endpoints widen the attack surface | Strict input limits, no user data in responses, security review before deploy |

## Size

**M** for option A: one new router, a small service split, three or four app screens built from existing parts, no migration. It is a high-risk change under the Pluto rules because it adds unauthenticated endpoints, so it needs an approved plan and a security review. Option B is **L**.

## Decisions needed before building

1. Option A or B.
2. Whether manual search is in the first version, or BGG username only (**S** to **M**).
3. The age declaration question above.
