# SP-SCORE-00b: proposed next templates (awaiting owner approval)

Status: APPROVED by the owner on 2026-11-17 (all 20). Templates written; 19 delivered, High Society not written (see below).
Games were chosen from the owner's own play history (play counts only; no names or dates are kept here),
keeping games that end in category-based scoring. Scoring shapes below are from my memory of the games
and are unchecked; every template will be built from the publisher rulebook as in SP-SCORE-00.
BGG ids are the ids used in the owner's export, so they match the owner's plays.

| # | Game | BGG ID | Plays | Expected shape |
|---|------|--------|-------|----------------|
| 1 | Res Arcana | 262712 | 25 | Points on cards, places of power and monuments |
| 2 | Race for the Galaxy | 28143 | 20 | Victory chips, card points, 6-cost development bonuses |
| 3 | Hansa Teutonica: Big Box | 286749 | 20 | Track points, bonus tokens, keys, city and network scoring |
| 4 | Brass: Birmingham | 224517 | 18 | **Per-round** scoring over two eras (canals, then rails) |
| 5 | Fantasy Realms | 223040 | 17 | One hand total: card values plus bonuses and penalties (negatives) |
| 6 | Barrage | 251247 | 16 | Contracts, buildings, bonus tiles, resources |
| 7 | Grand Austria Hotel | 182874 | 14 | Guests, rooms, bonus and penalty tiles, leftover resources |
| 8 | Ra | 12 | 13 | **Per-round** (3 epochs) with a sun-disc penalty |
| 9 | Orléans | 164928 | 12 | Citizens, buildings, trade tokens, coins, development track |
| 10 | Troyes | 73439 | 11 | Influence points per category |
| 11 | Caylus 1303 | 284818 | 11 | Prestige, castle and building points |
| 12 | The Quacks of Quedlinburg | 244521 | 10 | **Per-round** (9 rounds): victory points plus end bonuses |
| 13 | Imperial Settlers: Empires of the North | 270844 | 10 | Card points, tokens and bonus points |
| 14 | Concordia Venus | 256916 | 8 | God-card scoring per category, a multiplier game |
| 15 | The Castles of Burgundy: Special Edition | 363622 | 8 | The owner plays this edition, not the 2011 original already templated |
| 16 | Dwellings of Eldervale | 271055 | 15 | Victory points from several sources |
| 17 | High Society | 220 | 14 | Card values; the player with the least money is out (needs a rule for that) |
| 18 | Babylonia | 266164 | 14 | Area and set scoring |
| 19 | Caesar's Empire | 341496 | 10 | Points from several areas |
| 20 | Jamaica | 28023 | 9 | Gold, doubloons and a point track |

## Left out on purpose

- Agent Avenue, Strike, Star Realms, That's Not a Hat, Can't Stop!, Hanamikoji: scores are win counts or 0/1,
  or the game is won by a condition rather than a score, so a sheet adds little.
- Prey Another Day: scores range from 0 to 8, but I do not know the game well enough to say what they are; tell me if it has a scoresheet you want.
- Hearts: a very common low-score card game, but it is a public-domain game with no single publisher rulebook.

## Risks

- Several of these are heavy games with scoring that depends on cards or boards (Concordia, Brass, Barrage, Troyes, Orléans). Some will need a `number` category with a help line telling the player how to total it, as with Scythe.
- High Society and Ra have rules (eliminating a player, penalty tokens) that may not fit the schema without a change; I would raise that rather than add a special case.
- Dwellings of Eldervale, Babylonia, Caesar's Empire and Jamaica: I am least sure of the scoring, so they are last and can be dropped.

## Outcome

- High Society (220) was not written. The rulebook eliminates the player with the least money, doubles and halves status with cards, and applies a -5 card before the doubling. The schema has no eligibility rule or multiplicative scoring, and the task bars game-specific special cases. Supporting it needs a schema change, which is the owner's decision. Written on 2026-12-26 after `zeroed_by` was added: the player enters their final status, and a "Cast out" tick sets it to 0.
- Some rulebooks were read from mirrors, translations (Castles of Burgundy Special Edition from Hungarian, Concordia Venus and Caylus 1303 from German) or by OCR; each template's `notes` says which.

## Decision (original)

Approved: all 20.
