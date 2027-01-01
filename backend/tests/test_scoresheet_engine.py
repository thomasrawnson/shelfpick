"""Scoring engine: SCORE-00 fixtures and property checks."""

import json
import random
from itertools import product

import pytest

from services import scoresheet_engine as engine
from services.scoresheet_validation import (
    SCORESHEETS_DIR,
    custom_sheet_problems,
    template_problems,
)

TEMPLATES = {
    json.loads(path.read_text())["bgg_id"]: json.loads(path.read_text())
    for path in sorted((SCORESHEETS_DIR / "templates").glob("*.json"))
}
FIXTURES = sorted((SCORESHEETS_DIR / "fixtures").glob("*.json"))


def test_every_template_has_a_fixture():
    assert len(TEMPLATES) >= 25
    assert {int(path.stem) for path in FIXTURES} == set(TEMPLATES)


@pytest.mark.parametrize("path", FIXTURES, ids=lambda p: p.stem)
def test_fixture_totals_and_winner(path):
    fixture = json.loads(path.read_text())
    sheet = TEMPLATES[fixture["bgg_id"]]
    assert template_problems(sheet) == []
    players = fixture["players"]
    for player in players:
        assert engine.check_inputs(sheet, player["scores"], len(players)) == []

    result = engine.score_play(sheet, [p["scores"] for p in players])

    names = [p["name"] for p in players]
    assert dict(zip(names, result["totals"])) == fixture["expected"]["totals"]
    assert sorted(names[i] for i in result["winners"]) == sorted(
        fixture["expected"]["winner"]
    )
    assert result["tied_lead"] == fixture["expected"].get("tied_lead", False)
    if "result_band" in fixture["expected"]:
        assert result["result_band"] == fixture["expected"]["result_band"]


def sheet(**overrides):
    base = {
        "format_version": 1,
        "bgg_id": 1,
        "name": "Test",
        "supported_players": [1, 6],
        "win_condition": "highest",
        "rounds": None,
        "categories": [
            {"id": "points", "label": "Points", "help": "Points.",
             "type": "number", "points_per": 1, "allow_negative": True,
             "scope": "once"},
            {"id": "coins", "label": "Coins", "help": "Coins.",
             "type": "count", "points_per": 0, "allow_negative": False,
             "scope": "once"},
        ],
        "tie_breakers": [],
        "source": {"rulebook_title": "x", "edition_or_year": "x",
                   "checked_against_rulebook": False},
        "notes": "",
    }
    return {**base, **overrides}


def brute_force_ranks(template, players):
    """Reference: rank = 1 + number of players who beat you outright."""
    totals = [engine.player_total(template, p) for p in players]
    lowest = template["win_condition"] == "lowest"
    breakers = []
    for cid in template["tie_breakers"]:
        if cid == "shared":
            break
        breakers.append(cid)
    by_id = {c["id"]: c for c in template["categories"]}

    def beats(a, b):
        if totals[a] != totals[b]:
            return totals[a] < totals[b] if lowest else totals[a] > totals[b]
        for cid in breakers:
            c = by_id[cid]
            x = engine.raw_total(c, players[a].get(cid))
            y = engine.raw_total(c, players[b].get(cid))
            if x != y:
                lower = c.get("tie_break_direction") == "lower"
                return x < y if lower else x > y
        return False

    return [
        1 + sum(beats(b, a) for b in range(len(players)))
        for a in range(len(players))
    ]


@pytest.mark.parametrize("condition", ["highest", "lowest"])
@pytest.mark.parametrize("breakers", [[], ["coins"], ["coins", "shared"]])
def test_ranks_match_brute_force_with_ties_and_negatives(condition, breakers):
    rng = random.Random(f"{condition}{breakers}")
    template = sheet(win_condition=condition, tie_breakers=breakers)
    for _ in range(300):
        count = rng.randint(2, 6)
        players = [
            {"points": rng.randint(-3, 3), "coins": rng.randint(0, 2)}
            for _ in range(count)
        ]
        result = engine.score_play(template, players)
        assert result["ranks"] == brute_force_ranks(template, players)
        assert result["winners"] == [
            i for i, r in enumerate(result["ranks"]) if r == 1
        ]
        best = (min if condition == "lowest" else max)(result["totals"])
        assert all(result["totals"][i] == best for i in result["winners"])


def test_tie_breaker_direction_lower():
    template = sheet(
        categories=[
            sheet()["categories"][0],
            {**sheet()["categories"][1], "tie_break_direction": "lower"},
        ],
        tie_breakers=["coins"],
    )
    result = engine.score_play(
        template, [{"points": 5, "coins": 2}, {"points": 5, "coins": 1}]
    )
    assert result["ranks"] == [2, 1]


def test_shared_tie_is_a_draw():
    result = engine.score_play(
        sheet(tie_breakers=["shared"]),
        [{"points": 4}, {"points": 4}, {"points": 1}],
    )
    assert result["ranks"] == [1, 1, 3]
    assert result["winners"] == [0, 1]


def test_negatives_and_penalties():
    template = sheet(categories=[
        sheet()["categories"][0],
        {"id": "curses", "label": "Curses", "help": "Curses.",
         "type": "count", "points_per": -1, "allow_negative": False,
         "scope": "once"},
    ])
    assert engine.player_total(template, {"points": -4, "curses": 3}) == -7
    assert engine.check_inputs(template, {"curses": -1}) == [
        "curses: count must be a whole number, 0 or more"
    ]


def test_per_round_categories_and_multipliers():
    template = sheet(rounds=3, categories=[
        {"id": "round", "label": "Round", "help": "Round.", "type": "number",
         "points_per": 2, "allow_negative": False, "scope": "per_round"},
        {"id": "bonus", "label": "Bonus", "help": "Bonus.", "type": "boolean",
         "points_per": 5, "allow_negative": False, "scope": "once"},
    ])
    assert engine.player_total(
        template, {"round": [1, 2, 3], "bonus": True}
    ) == 17
    assert engine.check_inputs(template, {"round": [1, 2]}) == [
        "round: needs 3 rounds"
    ]
    assert engine.check_inputs(template, {"round": 4}) == [
        "round: per_round needs a list"
    ]
    assert engine.check_inputs(template, {"bonus": 1}) == [
        "bonus: must be true or false"
    ]


def test_inputs_reject_unknown_and_non_numbers():
    template = sheet()
    assert engine.check_inputs(template, {"nope": 1}) == [
        "unknown category nope"
    ]
    assert engine.check_inputs(template, {"points": "12"}) == [
        "points: must be a number"
    ]
    assert engine.check_inputs(template, {"points": True}) == [
        "points: must be a number"
    ]
    assert engine.check_inputs(template, {"points": 10**9}) == [
        "points: number is too large"
    ]
    assert engine.check_inputs(template, {"points": None}) == []


def test_target_ranks_reached_players_first():
    template = sheet(win_condition="target", target_score=10)
    result = engine.score_play(
        template, [{"points": 9}, {"points": 10}, {"points": 12}]
    )
    assert result["winners"] == [2]
    assert result["ranks"] == [3, 2, 1]
    nobody = engine.score_play(template, [{"points": 9}, {"points": 2}])
    assert nobody["winners"] == [] and nobody["ranks"] is None


def test_cooperative_band_and_no_winners():
    template = sheet(
        win_condition="cooperative",
        result_bands=[{"min_total": 0, "label": "Low"},
                      {"min_total": 10, "label": "High"}],
    )
    for value, band in product([0, 9, 10, 25], [None]):
        result = engine.score_play(template, [{"points": value}] * 3)
        assert result["winners"] == [] and result["ranks"] is None
        assert result["result_band"] == ("High" if value >= 10 else "Low")


def test_solo_has_no_finishing_order():
    result = engine.score_play(sheet(), [{"points": 3}])
    assert result == {
        "totals": [3], "ranks": None, "winners": [], "result_band": None,
        "tied_lead": False,
    }


def test_custom_limits():
    assert custom_sheet_problems(sheet()) == []
    long_label = sheet(categories=[
        {**sheet()["categories"][0], "label": "x" * 61},
    ])
    assert custom_sheet_problems(long_label) == ["points: label is too long"]
    assert "unexpected property" in " ".join(
        custom_sheet_problems({**sheet(), "extra": 1})
    )
    assert custom_sheet_problems(sheet(tie_breakers=["shared", "coins"])) == [
        '"shared" must be last in tie_breakers'
    ]


# SP-PLAY-OWNERSHIP-01 C: per-round modifiers, contracts, starting amounts,
# blanks and tied leads.

FLIP_7 = TEMPLATES[420087]


def flip_round(numbers, modifiers=0, doubler=False, seven=False, bust=False):
    return {
        "numbers": [numbers], "modifiers": [modifiers], "doubler": [doubler],
        "flip_seven": [seven], "bust": [bust],
    }


def test_flip_7_doubles_numbers_only_and_a_bust_scores_nothing():
    # 1-7 doubled, +4 and the seven-card bonus: the publisher's 75.
    assert engine.player_total(FLIP_7, flip_round(28, 4, True, True)) == 75
    assert engine.player_total(FLIP_7, flip_round(28, 4, True, True, True)) == 0
    assert engine.player_total(FLIP_7, flip_round(10, 6)) == 16
    working = engine.working(FLIP_7, flip_round(28, 4, True, True))
    assert working["rounds"][0]["categories"] == {
        "numbers": 56, "modifiers": 4, "doubler": 0, "flip_seven": 15, "bust": 0,
    }


def test_flip_7_tied_lead_over_200_plays_another_round():
    ana = {
        "numbers": [100, 105], "modifiers": [0, 0], "doubler": [False, False],
        "flip_seven": [False, False], "bust": [False, False],
    }
    result = engine.score_play(FLIP_7, [ana, dict(ana), flip_round(5)])
    assert result["tied_lead"] is True
    assert result["winners"] == []
    assert result["ranks"] is None


def test_blank_rounds_score_zero_and_are_valid():
    scores = {
        "numbers": [12, None], "modifiers": [None, 3],
        "doubler": [False, False], "flip_seven": [False, False],
        "bust": [False, False],
    }
    assert engine.check_inputs(FLIP_7, scores) == []
    assert engine.player_total(FLIP_7, scores) == 15


def test_modifiers_must_name_another_round_tick_box():
    broken = json.loads(json.dumps(FLIP_7))
    broken["categories"][0]["zeroed_by"] = "modifiers"
    broken["categories"][1]["multiplied_by"] = "doubler"
    problems = template_problems(broken)
    assert "numbers: zeroed_by must name another per_round tick box" in problems
    assert "modifiers: multiplied_by and factor go together" in problems


def test_play_on_must_be_last():
    broken = {**FLIP_7, "tie_breakers": ["play_on", "numbers"]}
    assert '"play_on" must be last in tie_breakers' in template_problems(broken)


HOT_STREAK = TEMPLATES[446497]


def test_hot_streak_balance_starts_at_ten_and_cannot_go_below_zero():
    # The brief's +3, −3, +7 is a net +7 on the $10 start: $17 in hand.
    assert engine.player_total(HOT_STREAK, {"cash": [3, -3, 7]}) == 17
    # With $3 in hand a loss of 5 costs only 3: enter −3, not −5.
    assert engine.check_inputs(HOT_STREAK, {"cash": [-7, -3, 0]}) == []
    assert engine.check_inputs(HOT_STREAK, {"cash": [-7, -5, 5]}) == [
        "round 2: the total can't go below 0",
    ]
    # Race three: a doubled +4 and an ordinary −1 pay +7; a doubled −3 and
    # an ordinary +2 cost 4.
    assert engine.player_total(HOT_STREAK, {"cash": [0, 0, 7]}) == 17
    assert engine.player_total(HOT_STREAK, {"cash": [0, 0, -4]}) == 6
    working = engine.working(HOT_STREAK, {"cash": [3, -3, 7]})
    assert working["start"] == 10
    assert [r["total"] for r in working["rounds"]] == [3, -3, 7]


def test_hot_streak_tie_is_shared():
    result = engine.score_play(
        HOT_STREAK, [{"cash": [3, -3, 7]}, {"cash": [6, -2, 3]}],
    )
    assert result["winners"] == [0, 1]
    assert result["tied_lead"] is False


SKULL_KING = TEMPLATES[150145]


def skull_round(round_number, bid, taken, bonus=None):
    blank = [None] * 10
    scores = {"bid": list(blank), "taken": list(blank), "bonus": list(blank)}
    scores["bid"][round_number - 1] = bid
    scores["taken"][round_number - 1] = taken
    scores["bonus"][round_number - 1] = bonus
    return scores


def test_skull_king_brief_examples():
    total = engine.player_total
    assert total(SKULL_KING, skull_round(5, 0, 0), 4) == 50
    assert total(SKULL_KING, skull_round(5, 0, 2), 4) == -50
    assert total(SKULL_KING, skull_round(3, 2, 3, 20), 4) == -10
    assert total(SKULL_KING, skull_round(3, 2, 2, 20), 4) == 60
    # A zero bid uses cards dealt: with 8 players round 10 deals 8, not 10.
    assert total(SKULL_KING, skull_round(10, 0, 0), 8) == 80
    assert total(SKULL_KING, skull_round(10, 0, 0), 4) == 100
    # A round without both a bid and tricks scores nothing yet.
    assert total(SKULL_KING, skull_round(3, 2, None, 20), 4) == 0
    working = engine.working(SKULL_KING, skull_round(3, 2, 2, 20), 4)
    assert working["rounds"][2]["contract"] == 60


def test_skull_king_bids_cannot_exceed_cards_dealt():
    assert engine.check_inputs(SKULL_KING, skull_round(9, 9, 0), 8) == [
        "bid: round 9 deals only 8 cards",
    ]
    assert engine.check_inputs(SKULL_KING, skull_round(9, 9, 0), 4) == []


def test_skull_king_tied_lead_needs_a_deciding_round():
    tied = skull_round(4, 2, 2)
    result = engine.score_play(SKULL_KING, [tied, dict(tied), skull_round(1, 0, 1)])
    assert result["tied_lead"] is True
    assert result["winners"] == []


def test_tick_grid_needs_a_cooperative_sheet_of_round_tick_boxes():
    grid = TEMPLATES[440540]
    message = (
        "tick_grid needs a cooperative sheet with fixed rounds and only "
        "per_round tick boxes"
    )
    assert template_problems(grid) == []
    assert message in template_problems({**grid, "rounds": None})
    assert message in template_problems({**grid, "win_condition": "highest"})
    counted = json.loads(json.dumps(grid))
    counted["categories"][0]["type"] = "count"
    assert message in template_problems(counted)


def test_tick_grid_scores_ticks_only():
    grid = TEMPLATES[440540]
    blank = [None] * 10
    scores = {"clock_1": [True, False, *blank[2:]], "clock_2": blank}
    assert engine.check_inputs(grid, scores) == []
    assert engine.player_total(grid, scores) == 1
