"""SP-PLAY-POLISH-01: the saved-play summary reads only the signed-in account's plays.

The app builds personal bests, Top score and group figures from the game-history
read (`GET /games/{bgg_id}/plays`, limit 500). These tests run that read against the
local PostgreSQL development database with throwaway accounts.
"""

from tests.test_play_ownership_postgres import api, history, log, world  # noqa: F401  (pytest fixtures)

SUMMARY_LIMIT = 500


def summary_read(client, bgg_id):
    response = client.get(f"/games/{bgg_id}/plays", params={"limit": SUMMARY_LIMIT})
    assert response.status_code == 200, response.text
    return response.json()


def scores(read):
    return {
        (participant["name"], participant["score"])
        for play in read["recent_plays"]
        for participant in play["participants"]
    }


def test_another_accounts_record_never_reaches_the_summary(world, api):
    client = api.client
    owner = world.user()
    other = world.user()
    game = world.game("Hot Streak")

    api.current["user"] = owner
    first = log(client, game.bgg_id)

    # Same game, same player names, a far higher score: it must never count as the owner's record.
    api.current["user"] = other
    log(
        client,
        game.bgg_id,
        participants=[
            {"name": "Alex", "score": 999, "is_winner": True},
            {"name": "Sam", "score": 998},
        ],
    )

    api.current["user"] = owner
    saved = log(
        client,
        game.bgg_id,
        participants=[
            {"name": "Alex", "score": 70, "is_winner": True},
            {"name": "Sam", "score": 45},
        ],
    )
    read = summary_read(client, game.bgg_id)
    assert read["play_count"] == len(read["recent_plays"]) == 2
    assert {play["id"] for play in read["recent_plays"]} == {first, saved}
    assert ("Alex", 999) not in scores(read)
    assert scores(read) == {("Alex", 60), ("Sam", 40), ("Alex", 70), ("Sam", 45)}

    api.current["user"] = other
    other_read = summary_read(client, game.bgg_id)
    assert other_read["play_count"] == 1
    assert ("Alex", 70) not in scores(other_read)


def test_the_saved_play_carries_what_the_summary_needs(world, api):
    client = api.client
    owner = world.user()
    game = world.game("Flip 7")
    api.current["user"] = owner
    saved = log(
        client,
        game.bgg_id,
        participants=[
            {"name": "Alex", "score": 12, "is_winner": False, "rank": 2},
            {"name": "Sam", "score": 30, "is_winner": True, "rank": 1},
        ],
    )
    play = next(play for play in summary_read(client, game.bgg_id)["recent_plays"] if play["id"] == saved)
    assert play["outcome_type"] == "competitive"
    assert [
        (participant["name"], participant["score"], participant["rank"], participant["is_winner"])
        for participant in play["participants"]
    ] == [("Alex", 12, 2, False), ("Sam", 30, 1, True)]
