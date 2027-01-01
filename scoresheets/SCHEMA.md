# Scoresheet format, version 1

Machine-readable definition: [`schema.v1.json`](schema.v1.json) (JSON Schema draft 2020-12).
Worked-example fixtures: [`fixture.schema.v1.json`](fixture.schema.v1.json).
The reference scoring engine is [`score.mjs`](score.mjs); SP-SCORE-01 should reproduce its behaviour.

## Template fields

| Field | Type | Meaning |
|-------|------|---------|
| `format_version` | `1` | Bump only for breaking format changes. |
| `bgg_id` | integer | BoardGameGeek id. The file is `templates/<bgg_id>-<slug>.json`. |
| `name` | string | Display name. |
| `supported_players` | `[min, max]` | Inclusive player counts. |
| `win_condition` | `highest` \| `lowest` \| `cooperative` \| `target` | See "Winning". |
| `target_score` | number, optional | Required for `target`. For `highest` or `lowest` it records the score that ends the game and does not change who wins. Not allowed for `cooperative`. |
| `starting_score` | number, optional | Added to every player's total (Hot Streak's $10). Not allowed for `cooperative`. |
| `floor` | number, optional | A running total may not go below it after any round: an input problem, not a clamp. At most `starting_score`. |
| `rounds` | integer \| null | Fixed round count, or `null` for open-ended games. |
| `tick_grid` | object, optional | `{row_label}`. Shows a cooperative sheet as a grid: one row per round (named by `row_label`, such as Chapter) and one column per category. Needs fixed `rounds` and only per-round tick boxes. See "Tick grids". |
| `categories` | array | Ordered scoring lines. See below. |
| `tie_breakers` | array of strings | Ordered category ids; may end with `"shared"` or `"play_on"`. |
| `contract` | object, optional | Bid-and-take scoring. See "Contract rounds". |
| `result_bands` | array, optional | `{min_total, label}` bands, typically for cooperative games. |
| `source` | object | `rulebook_title`, `edition_or_year`, optional `url` of the text that was read, and `checked_against_rulebook`. |
| `notes` | string | Scope limits and caveats. |

### Category

| Field | Meaning |
|-------|---------|
| `id` | `snake_case`, unique within the template. |
| `label`, `help` | Our own wording; the help line tells a player what to enter. |
| `type` | `number` (any entry), `count` (whole number, 0 or more), `boolean` (tick box). |
| `points_per` | Multiplier. Default intent is 1. Negative values make penalties; **0 makes a tracking-only category** that scores nothing but can break ties. |
| `allow_negative` | Whether a `number` entry may be below zero. `count` and `boolean` never can. |
| `scope` | `once` (one entry per game) or `per_round` (one entry per round). |
| `tie_break_direction` | Optional, `higher` (default) or `lower`; used only when the category appears in `tie_breakers`. |
| `zeroed_by` | Optional, per-round only: the id of another per-round tick box. This category scores 0 in any round where that box is ticked (a bust). |
| `multiplied_by`, `factor` | Optional together, per-round only: in rounds where the named per-round tick box is ticked, this category's points are multiplied by `factor` (a ×2 card). Applied after `points_per`, before summing. |

`id` to `scope` are required in every category, so a loader never needs defaults; the fields after them are optional additions that never change the meaning of a sheet without them.

## Scoring

- `once` categories take a single value; `per_round` categories take an array, one entry per round. If `rounds` is an integer the array length must match it; if `rounds` is `null` any length is accepted.
- A per-round entry may be `null`: a round not entered yet. It scores 0, but it is not 0, and the app shows that round as unfinished. Per-round tick boxes are `true` or `false`.
- Points for a category are `raw * points_per`, where `raw` is the value (summed over rounds), and a `boolean` is 1 when ticked, else 0.
- Penalties are entered as positive amounts with a negative `points_per` (for example, Dominion curses use a count with `points_per: -1`).
- A missing entry counts as 0.
- A player's total is `starting_score` (default 0) plus the sum of all categories plus any contract points.

## Tick grids

In a `tick_grid` sheet each box has three states: `true` is a tick, `false` is a cross, and `null` is not played. Only ticks score. The app also shows the boxes ticked in earlier plays and where to carry on.

## Contract rounds

`contract` names three per-round `count` categories with `points_per: 0`: `bid`, `taken` and an optional `bonus`. Each round scores:

- bid 1 or more, taken equal to bid: `hit_per_trick × bid + bonus`;
- bid 1 or more, missed: `miss_per_trick × |bid − taken|` (no bonus);
- bid 0, taken 0: `zero_per_card × cards dealt + bonus`;
- bid 0, missed: `−zero_per_card × cards dealt`.

`cards_dealt` maps a player count (as a string) to the cards dealt in each round, with a required `default`. Each list has one entry per round, so a contract sheet needs a fixed `rounds`. A round with a blank bid or take scores 0. Bids and takes above the cards dealt are input problems.

## Winning

- `highest` / `lowest`: best total wins.
- `target`: only players with a total at or above `target_score` can win; the highest of them wins. If nobody has reached it there is no winner yet.
- `cooperative`: nobody wins. The fixture and app record one team entry; `result_bands` map its total to a label.

Ties are resolved by walking `tie_breakers` in order. Each id compares the players' raw entries (not points) for that category, using `tie_break_direction`. Evaluation stops at `"shared"`, `"play_on"` or when one player remains. Anyone still tied shares the win, except after `"play_on"`: then there is no winner yet and the result is a tied lead, meaning the players play another round.

## Source and checking

`source.checked_against_rulebook` is `true` only when the template was compared with the rulebook text named in `source`. It is not a claim about the BGG id or the box player count; both are noted in `notes` where they could not be confirmed. Some texts were read from third-party mirrors of the publisher PDF; `notes` says so.

## Fixtures

`fixtures/<bgg_id>.json` holds `players` (names and entries), `expected.totals`, `expected.winner` (list of names, empty for coop, target-not-reached or a tied lead), `expected.result_band` where the template has bands, `expected.tied_lead` when the lead is tied on a `play_on` sheet, and a `provenance` of `rulebook-example` or `hand-calculated`. The player count for cards dealt is the number of fixture players.

## Visible working

Every engine exposes the calculation behind a total (`working` in `score.mjs` and the app, `working` on the server): the starting amount, each once-category's points, and for each round every per-round category's points, the contract points and the round total.

## Version policy

Changes that add optional fields stay on version 1. Anything that changes the meaning of existing fields creates `schema.v2.json` with a migration; there are no compatibility shims in v1.
