"""Scoresheet scoring engine: the server's single source of truth.

Mirrors ``scoresheets/score.mjs``; the rules are in ``scoresheets/SCHEMA.md``.
Pure functions over plain dicts: a ``sheet`` is a format-1 template and a
``scores`` dict maps category ids to entries (a number or tick for ``once``
categories, a list for ``per_round`` ones). A missing or ``None`` entry,
including a blank round, counts as 0. ``player_count`` matters only for
contract (bid-and-take) sheets, whose cards dealt depend on it.
"""

import math

MAX_ABS_VALUE = 1_000_000
MAX_OPEN_ROUNDS = 50
# Tie-breaker entries that end the walk: a shared win, or play another round.
TIE_STOPS = ("shared", "play_on")


def _is_number(value) -> bool:
    return (
        isinstance(value, (int, float))
        and not isinstance(value, bool)
        and math.isfinite(value)
    )


def _categories_by_id(sheet: dict) -> dict[str, dict]:
    return {category["id"]: category for category in sheet["categories"]}


def _raw_item(category: dict, item):
    if item is None:
        return 0
    if category["type"] == "boolean":
        return 1 if item else 0
    return item


def raw_total(category: dict, value):
    """Sum of the raw inputs for one category (ticks are 1 or 0, blanks 0)."""
    if value is None:
        value = [] if category["scope"] == "per_round" else 0
    if isinstance(value, list):
        return sum(_raw_item(category, item) for item in value)
    return _raw_item(category, value)


def _ticked(scores: dict, cid: str | None, round_index: int) -> bool:
    if cid is None:
        return False
    flags = scores.get(cid)
    return (
        isinstance(flags, list)
        and round_index < len(flags)
        and flags[round_index] is True
    )


def round_category_points(category: dict, scores: dict) -> list:
    """Points a per-round category scores in each round, after its modifiers."""
    items = scores.get(category["id"]) or []
    points = []
    for index, item in enumerate(items):
        if _ticked(scores, category.get("zeroed_by"), index):
            points.append(0)
            continue
        value = _raw_item(category, item) * category["points_per"]
        if _ticked(scores, category.get("multiplied_by"), index):
            value *= category["factor"]
        points.append(value)
    return points


def category_points(category: dict, value, scores: dict | None = None):
    if category["scope"] == "per_round":
        merged = {**(scores or {}), category["id"]: value}
        return sum(round_category_points(category, merged))
    return raw_total(category, value) * category["points_per"]


def cards_dealt(sheet: dict, player_count: int | None) -> list[int]:
    dealt = sheet["contract"]["cards_dealt"]
    return dealt.get(str(player_count), dealt["default"])


def contract_points(sheet: dict, scores: dict, player_count: int | None):
    """Bid-and-take points per round; a blank bid or take scores 0."""
    contract = sheet.get("contract")
    if not contract:
        return None

    def at(cid, index):
        values = scores.get(cid) if cid else None
        if isinstance(values, list) and index < len(values):
            return values[index]
        return None

    points = []
    for index, cards in enumerate(cards_dealt(sheet, player_count)):
        bid = at(contract["bid"], index)
        taken = at(contract["taken"], index)
        if bid is None or taken is None:
            points.append(0)
            continue
        bonus = at(contract.get("bonus"), index) or 0
        if bid == 0:
            points.append(
                contract["zero_per_card"] * cards + bonus
                if taken == 0
                else -contract["zero_per_card"] * cards
            )
        elif taken == bid:
            points.append(contract["hit_per_trick"] * bid + bonus)
        else:
            points.append(contract["miss_per_trick"] * abs(bid - taken))
    return points


def _round_length(sheet: dict, scores: dict) -> int:
    if sheet["rounds"] is not None:
        return sheet["rounds"]
    lengths = [
        len(scores[c["id"]])
        for c in sheet["categories"]
        if c["scope"] == "per_round" and isinstance(scores.get(c["id"]), list)
    ]
    return max(lengths, default=0)


def working(sheet: dict, scores: dict, player_count: int | None = None) -> dict:
    """Starting amount, once-category points and each round's points."""
    contract = contract_points(sheet, scores, player_count)
    per_round = [c for c in sheet["categories"] if c["scope"] == "per_round"]
    points = {c["id"]: round_category_points(c, scores) for c in per_round}
    rounds = []
    for index in range(_round_length(sheet, scores)):
        categories = {
            cid: values[index] if index < len(values) else 0
            for cid, values in points.items()
        }
        contract_round = (
            None
            if contract is None
            else contract[index] if index < len(contract) else 0
        )
        rounds.append({
            "categories": categories,
            "contract": contract_round,
            "total": sum(categories.values()) + (contract_round or 0),
        })
    once = {
        c["id"]: category_points(c, scores.get(c["id"]), scores)
        for c in sheet["categories"]
        if c["scope"] == "once"
    }
    return {
        "start": sheet.get("starting_score", 0),
        "once": once,
        "rounds": rounds,
    }


def player_total(sheet: dict, scores: dict, player_count: int | None = None):
    result = working(sheet, scores, player_count)
    return (
        result["start"]
        + sum(result["once"].values())
        + sum(r["total"] for r in result["rounds"])
    )


def check_inputs(
    sheet: dict,
    scores,
    player_count: int | None = None,
) -> list[str]:
    """Input problems for one player's entries; empty when valid.

    Blanks (``None``) are allowed inside per-round lists and score 0.
    """
    if not isinstance(scores, dict):
        return ["scores must be an object"]
    problems = []
    by_id = _categories_by_id(sheet)
    for key in scores:
        if key not in by_id:
            problems.append(f"unknown category {key}")
    for category in sheet["categories"]:
        cid = category["id"]
        value = scores.get(cid)
        if value is None:
            continue
        if category["scope"] == "per_round":
            if not isinstance(value, list):
                problems.append(f"{cid}: per_round needs a list")
                continue
            rounds = sheet["rounds"]
            if rounds is not None and len(value) != rounds:
                problems.append(f"{cid}: needs {rounds} rounds")
            if rounds is None and len(value) > MAX_OPEN_ROUNDS:
                problems.append(f"{cid}: at most {MAX_OPEN_ROUNDS} rounds")
            items = value
        elif isinstance(value, list):
            problems.append(f"{cid}: once-scope needs a single value")
            continue
        else:
            items = [value]
        for item in items:
            if item is None:
                continue
            if category["type"] == "boolean":
                if not isinstance(item, bool):
                    problems.append(f"{cid}: must be true or false")
            elif not _is_number(item):
                problems.append(f"{cid}: must be a number")
            elif abs(item) > MAX_ABS_VALUE:
                problems.append(f"{cid}: number is too large")
            elif category["type"] == "count" and (
                item < 0 or not float(item).is_integer()
            ):
                problems.append(
                    f"{cid}: count must be a whole number, 0 or more"
                )
            elif (
                category["type"] == "number"
                and item < 0
                and not category["allow_negative"]
            ):
                problems.append(f"{cid}: negative values are not allowed")
    if problems:
        return problems
    contract = sheet.get("contract")
    if contract and player_count is not None:
        dealt = cards_dealt(sheet, player_count)
        for cid in (contract["bid"], contract["taken"]):
            for index, item in enumerate(scores.get(cid) or []):
                if item is not None and index < len(dealt) and item > dealt[index]:
                    problems.append(
                        f"{cid}: round {index + 1} deals only {dealt[index]} cards"
                    )
    if "floor" in sheet:
        balance = sheet.get("starting_score", 0)
        for index, played in enumerate(
            working(sheet, scores, player_count)["rounds"]
        ):
            balance += played["total"]
            if balance < sheet["floor"]:
                problems.append(
                    f"round {index + 1}: the total can't go below {sheet['floor']}"
                )
    return problems


def result_band(sheet: dict, total) -> str | None:
    bands = sheet.get("result_bands")
    if not bands:
        return None
    for band in sorted(bands, key=lambda b: b["min_total"], reverse=True):
        if total >= band["min_total"]:
            return band["label"]
    return None


def _ordering_key(sheet: dict, scores: dict, total) -> tuple:
    """Smaller keys finish higher: total first, then each tie-breaker."""
    lowest_wins = sheet["win_condition"] == "lowest"
    key = [total if lowest_wins else -total]
    by_id = _categories_by_id(sheet)
    for cid in sheet["tie_breakers"]:
        if cid in TIE_STOPS:
            break
        category = by_id[cid]
        raw = raw_total(category, scores.get(cid))
        lower = category.get("tie_break_direction", "higher") == "lower"
        key.append(raw if lower else -raw)
    return tuple(key)


def score_play(sheet: dict, players: list[dict]) -> dict:
    """Totals, finishing ranks, winners and band for one play.

    ``players`` is a list of score dicts in seat order. Returns
    ``totals`` (one per player), ``ranks`` (1 is first, equal ranks tie;
    ``None`` when there is no finishing order), ``winners`` (player indices)
    ``result_band`` (cooperative sheets with bands only) and ``tied_lead``
    (a tied lead on a sheet whose tie-breakers end in ``play_on``).

    Cooperative sheets and single-player plays have no finishing order. A
    ``target`` sheet ranks players who reached the target above those who did
    not, and has no order at all until someone reaches it.
    """
    totals = [player_total(sheet, scores, len(players)) for scores in players]
    condition = sheet["win_condition"]

    if condition == "cooperative":
        band = result_band(sheet, totals[0]) if totals else None
        return {
            "totals": totals,
            "ranks": None,
            "winners": [],
            "result_band": band,
            "tied_lead": False,
        }

    reached = [
        condition != "target" or total >= sheet["target_score"]
        for total in totals
    ]
    if len(players) < 2 or not any(reached):
        return {
            "totals": totals,
            "ranks": None,
            "winners": [],
            "result_band": None,
            "tied_lead": False,
        }

    keys = [
        (0 if reached[i] else 1, *_ordering_key(sheet, scores, totals[i]))
        for i, scores in enumerate(players)
    ]
    ranks = [1 + sum(1 for other in keys if other < key) for key in keys]
    leaders = [i for i, rank in enumerate(ranks) if rank == 1]
    if len(leaders) > 1 and "play_on" in sheet["tie_breakers"]:
        # A tied lead means another round, so nobody has finished yet.
        return {
            "totals": totals,
            "ranks": None,
            "winners": [],
            "result_band": None,
            "tied_lead": True,
        }
    return {
        "totals": totals,
        "ranks": ranks,
        "winners": leaders,
        "result_band": None,
        "tied_lead": False,
    }


def target_reached(sheet: dict, total) -> bool | None:
    """Whether a solo total reached the sheet's target; None without one."""
    if sheet["win_condition"] != "target":
        return None
    return total >= sheet["target_score"]
