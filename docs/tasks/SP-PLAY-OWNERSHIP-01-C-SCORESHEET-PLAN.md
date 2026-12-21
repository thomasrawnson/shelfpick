# SP-PLAY-OWNERSHIP-01 C · Scoresheet format extension for owner review

**Status** Proposed, 20 December 2026. Rules checked against publisher sources; nothing implemented. Built-in templates seed idempotently from `scoresheets/templates` at startup, so no database migration is needed. Every saved play stays pinned to its sheet version.

## Rules confirmed

| Game | Source read | Confirmed | Differs from the brief |
|---|---|---|---|
| Flip 7 | [Publisher FAQ](https://theop.games/pages/flip-7-faqs) | Sum numbers, then ×2 (numbers only), then add modifiers, then +15 for seven numbers. A duplicate number busts the round to 0. Ties over 200 at a round's end keep playing until one winner. | None. 1–7 doubled + 4 + 15 = 75. |
| Hot Streak | [Second-printing rulebook](https://cdn.svc.asmodee.net/production-asmodeeca/uploads/2026/05/Hot_Streak_rulebook_2nd_printing.pdf#page=26), setup and pp. 26–29 | Everyone starts with $10. Three races. In race three one chosen ticket pays double, losses included. A loss you can't cover takes you to $0. Most money wins. The 2-player and 9+ variants change drafting, not scoring. | The brief's "+3, −3, +7 end at 7" leaves out the $10 start. The balance is **$17** (net +7). No tie rule is printed: proposed shared win. |
| Skull King | [Publisher rulebook, English, ©2024](https://heyzine.com/flip-book/46b5bd7166.html), Scoring and Bonus Points | Exact bid of 1+: 20 per trick. Missed bid: −10 per trick off. Zero bid: ±10 × cards dealt. Bonuses (14s 10/20, Mermaid by Pirate 20, Pirate by Skull King 30, Skull King by Mermaid 40, Loot 20) only on an exact bid. Ten rounds; a tie plays another round. Rascal scoring is separate. | Zero bids use **cards dealt**, not round number: with 8 players rounds 9 and 10 deal 8. All brief examples hold (+50, −50, −10, 60). |

## Why the current format is not enough

Every v1 category scores `raw × points_per` and sums. These sheets need: a flag that zeroes or doubles other entries in the same round (Flip 7), a round score that depends on bid against tricks and cards dealt (Skull King), a starting amount with a floor (Hot Streak), a blank kept separate from 0, and a tied lead that means "play on" rather than a shared win. Entering totals by hand would silently approximate the rules, which the brief rules out.

## Proposed additions (all optional, format stays version 1)

Each is implemented identically in `scoresheets/score.mjs`, `frontend/src/scoresheets/engine.ts` and `backend/services/scoresheet_engine.py`, with shared fixtures run against all three. The server stays authoritative; client totals are previews only.

1. **Per-round modifiers on a category.** `zeroed_by: "<boolean id>"` scores the category 0 in any round where that tick is set. `multiplied_by: "<boolean id>"` with `factor` multiplies it in those rounds. Flip 7: `numbers` (count, ×2 by `doubler`), `modifiers` (count), `seven_cards` (tick, 15 points), all `zeroed_by: "bust"`.
2. **Contract rounds.** Template-level `contract`: `{ bid, taken, bonus, hit_per_trick: 20, miss_per_trick: -10, zero_per_card: 10, cards_dealt: { default: [1…10], "8": [1…8, 8, 8] } }`. The bonus counts only on an exact bid. Generic for bid-and-take games (Skull King now; Oh Hell-style later).
3. **Starting amount and floor.** `starting_score: 10` is added to every total. `floor: 0` makes a running balance below 0 an input problem ("Enter what you actually paid: you can't go below $0."). Hot Streak entries are the settled cash change per race. The race-three double is an entry helper in the client that writes the settled change; the server stores and checks only the change.
4. **Blank is not zero.** `null` is allowed inside per-round lists and means not entered. It scores 0, but the sheet shows the round as unfinished and never pads blanks to 0 on save.
5. **Tied lead plays on.** `tie_breakers: ["play_on"]` makes a tied lead return no winner plus `tied_lead: true` ("Tied for the lead: play another round"). Flip 7 adds a round. Skull King keeps its ten-round sheet, says to play a deciding round, and the existing result override records the winner.
6. **Visible working.** Engines return points per category per round, so each total can show its calculation.

Schema, validator, `SCHEMA.md` and fixture schema gain these fields. Existing 44 templates are untouched, and their fixtures must still pass unchanged.

## Delivery per game

Flip 7, then Hot Streak, then Skull King, one commit each: template with original help text and linked source, fixtures with the brief's worked examples and the corrections above, three-engine tests, API test, and a Playwright flow (owned and borrowed game, edit an earlier round, save/reopen, offline retry, rematch clears entries). Supported players: Flip 7 3 or more (exact range to confirm against the box and BoardGameGeek), Hot Streak 2–8 standard scoring, Skull King 2–8.

## Owner decisions needed

1. Approve the six additions above, or ask for a narrower set.
2. Hot Streak: show the balance including the $10 start ($17 in the brief's example), and treat a tie as shared.
3. Skull King ties: no automatic winner and a "play a deciding round" prompt with manual result, rather than adding an eleventh round to the sheet.

## Owner approval, 20 December 2026

Approved with the recommended answers: all six additions; Hot Streak shows the balance including the $10 start and treats a tie as shared; a Skull King tie gives no automatic winner and prompts for a deciding round with a manual result.
