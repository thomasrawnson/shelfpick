# SP-PLAY-OWNERSHIP-01 B · Persistence plan for owner review

**Status** Proposed, 20 December 2026. Nothing in this plan is implemented. Owner approval is required before any of the backend changes below.
Branch `codex/sp-play-ownership-01`, base `d97acd7`, milestone A at `3ddbeb8`.

## Summary

Plays already belong to the account and point at the shared catalogue row (`plays.user_id`, `plays.game_id → games.id`). Removing a game from Owned deletes only the `user_games` membership row; the catalogue row and every play survive. **No schema migration is needed.**

The coupling is in five membership joins that decide whether a play may be written or read. The change replaces "game is on your shelf" with "game is in the catalogue" for play writes and per-game history, and adds one endpoint that puts a BoardGameGeek title into the catalogue without touching the shelf or wishlist.

## Current account checks

| Operation | Code | Account check today | Shelf check today |
|---|---|---|---|
| Create play | `PlayWriteRepository.create` | Writes `user_id` from the token | Joins `user_games`; unowned → `None` → **404 "Game not found"** |
| Offline retry | same, via `client_id` | `_play_by_client_id` scoped to user returns the existing play | Same join, but only after the duplicate check |
| Update play | `PlayWriteRepository.update` | `_owned_play` (play.user_id = caller) | Joins `user_games` on the new `bgg_id`; unowned → 400 "Game not found in your collection" |
| Delete play | `PlayService.delete_play` | Play owned by caller | None |
| Edit read | `get_play_for_edit` | `_owned_play` | None |
| Import (BG Stats) | `create_imported` | Writes caller's `user_id` | Joins `user_games` |
| Per-game history | `get_game_history` (`GET /games/{id}/plays`) | `plays.user_id` | Joins `user_games` → removed games show no plays |
| Plays feed | `list_plays` | `plays.user_id` | Outer join, exposes `on_shelf` (correct) |
| Live timer start | `LiveTimerRepository.start` | Caller | Joins `user_games` |
| Shelf stats, coverage, Picker, Tonight | `get_collection_stats`, `get_game_play_stats`, picker | Caller | Owned only (**keep**) |

A queued offline play whose game is removed before it syncs currently gets a 404 and is marked failed in the queue: it is not saved. The change below fixes that.

## Proposed changes

### 1. Resolve a catalogue title without ownership

New `POST /catalogue/games/{bgg_id}` (authenticated, same BoardGameGeek error mapping and workload limits as `POST /collection/games/{bgg_id}`).

- If the catalogue row exists, return it without calling BoardGameGeek.
- Otherwise fetch metadata, create the `games` row and return it. On a unique-key race (`IntegrityError` on `games.bgg_id`), roll back and re-read.
- Never writes `user_games` or `user_wishlist_games`.
- Expansions are refused, matching `add_game` ("Expansions can't be logged on their own yet."). Open question 3.
- Response includes `owned` and `wishlisted` for the caller so the logger can label the title.

Transaction: the BoardGameGeek call happens before the database transaction; the insert is one commit. Failure leaves nothing behind.

### 2. Play writes need a catalogue row, not a shelf row

`create` and `update` look up `games` by `bgg_id` only. Unknown `bgg_id` (never resolved) stays `None` → **404 on create, 400 on update**, as today. All existing account checks stay: `user_id` from the token, `_owned_play` for edits, `client_id` duplicate protection scoped to the caller, timer ownership. No ownership flag is stored on plays.

`create_imported` keeps its shelf join: imports must not start recording plays for titles the importer has never seen. Open question 2.

`LiveTimerRepository.start` stays owned-only in this milestone (the timer is started from the owned game screen). Open question 4.

### 3. Per-game history and game detail for any played title

`get_game_history` drops the shelf join and keeps `plays.user_id = caller`, so a removed or borrowed game's detail still lists its plays with edit and rematch. `get_collection_stats`, `get_game_play_stats`, the Picker and Tonight stay owned-only. Lifetime totals in Stats already count every play.

### 4. Removal and Undo

`DELETE /collection/{bgg_id}` is unchanged: one membership delete in one commit. Plays, rankings, comparisons, wishlist, saved sheets and queued writes are untouched. The response gains `play_count` and the deleted membership's `source` so the client can say "Your N plays are saved." and offer Undo.

Undo calls the existing `POST /collection/games/{bgg_id}`. It is local (the catalogue row exists), but it re-adds the membership with `source="manual"`. A title originally imported from BoardGameGeek would then survive the next BGG import sync instead of being removed by it. Open question 1.

### 5. Frontend data flow (no new persistence)

- Log play search: owned games plus titles from `GET /plays` (already returns `bgg_id`, name and `on_shelf`), deduplicated by `bgg_id`, recent first, labelled Owned or Played. "Search BoardGameGeek for '…'" runs the milestone A search and selecting an edition calls the new catalogue endpoint, then opens the existing logger.
- Offline: titles already in the cached feed or shelf can be logged and queued. A new BoardGameGeek lookup says it needs a connection.
- Save confirmation: Play again and optional Add to Owned (existing add endpoint). Logging never calls an ownership endpoint.

## Ownership scenarios to test against local PostgreSQL

One account, one catalogue id. Backend integration tests through the API plus a Playwright flow.

| Scenario | Owned change | Editable plays | Tonight |
|---|---:|---:|---|
| Log a friend's game twice | 0 | 2 | No |
| Buy it, then repeat Add | +1 | 2 | Yes, subject to filters |
| Remove it, correct a score and rematch | 0 | 3 | No |
| Add again, remove and Undo | +1 | 3 | Yes, subject to filters |

Plus: wishlist-only title (logging leaves wishlist and shelf unchanged); imported play on a removed title (still editable); failed removal (state restored); a second account cannot read, edit or delete these plays (404); an offline play queued before removal and retried twice produces exactly one record.

## Owner decisions needed

1. **Undo source.** (a) Accept `source="manual"` after Undo (simplest; title becomes protected from BGG-sync removal), or (b) add a `source` field to the add request, accepted only as `bgg` or `manual`, so Undo restores it exactly. Recommended: (b).
2. **Imports.** Keep BG Stats imports limited to titles on the importer's shelf (recommended, unchanged), or allow any catalogue title.
3. **Expansions.** Refuse logging an expansion on its own (recommended, matches shelf rules), or allow it.
4. **Live timer.** Keep owned-only for now (recommended), or allow it for any catalogue title.

## Risk

No migration, no destructive operation, no change to entitlements or billing. The account boundary is unchanged: every play read and write still filters on the caller's `user_id`. The only widening is that a signed-in account may log plays for any catalogue title rather than only owned ones, which is the feature.

## Owner approval, 20 December 2026

Approved with the recommended answers: (1) b, Undo restores the original membership source; (2) imports stay limited to the importer's shelf; (3) expansions are refused; (4) the live timer stays owned-only.
