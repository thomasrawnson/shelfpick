"""SP-PLAYERS-PLACES-01: per-game player stats, participant player ids and saved places.

Runs through the API against the local PostgreSQL development database
(DATABASE_URL) with throwaway accounts, like test_play_ownership_postgres.
"""

import uuid
from datetime import datetime, timezone
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from api.current_user import get_current_user
from api.main import app
from database.connection import SessionLocal, get_db
from database.models import (
    Game,
    LivePlayTimer,
    Mechanic,
    Place,
    Play,
    Player,
    User,
    UserGame,
)
from services.account_service import AccountService
from auth.security import hash_password


class World:
    def __init__(self, db):
        self.db = db
        self.tag = uuid.uuid4().hex[:10]
        self.users = []
        self.bgg = 1_700_000_000 + int(uuid.uuid4().int % 100_000_000)
        self.mechanic_created = None

    def user(self, password_hash=None):
        user = User(
            email=f"places-{self.tag}-{len(self.users)}@example.com",
            tier="FREE",
            password_hash=password_hash,
        )
        self.db.add(user)
        self.db.commit()
        self.users.append(user.id)
        return user

    def game(self, name, thumbnail_url=None, cooperative=False):
        self.bgg += 1
        game = Game(
            bgg_id=self.bgg,
            name=f"{name} {self.tag}",
            thumbnail_url=thumbnail_url,
        )
        if cooperative:
            mechanic = (
                self.db.query(Mechanic)
                .filter(Mechanic.name == "Cooperative Game")
                .first()
            )
            if mechanic is None:
                mechanic = Mechanic(name="Cooperative Game")
                self.db.add(mechanic)
                self.mechanic_created = mechanic
            game.mechanics.append(mechanic)
        self.db.add(game)
        self.db.commit()
        return game

    def cleanup(self):
        self.db.rollback()
        ids = list(self.users)
        self.db.query(LivePlayTimer).filter(LivePlayTimer.user_id.in_(ids)).delete(synchronize_session=False)
        self.db.query(Play).filter(Play.user_id.in_(ids)).delete(synchronize_session=False)
        self.db.query(Place).filter(Place.user_id.in_(ids)).delete(synchronize_session=False)
        self.db.query(Player).filter(Player.user_id.in_(ids)).delete(synchronize_session=False)
        self.db.query(UserGame).filter(UserGame.user_id.in_(ids)).delete(synchronize_session=False)
        self.db.query(User).filter(User.id.in_(ids)).delete(synchronize_session=False)
        for game in self.db.query(Game).filter(Game.name.like(f"% {self.tag}")):
            game.mechanics.clear()
        self.db.flush()
        self.db.query(Game).filter(Game.name.like(f"% {self.tag}")).delete(synchronize_session=False)
        if self.mechanic_created is not None:
            self.db.query(Mechanic).filter(Mechanic.id == self.mechanic_created.id).delete(synchronize_session=False)
        self.db.commit()


@pytest.fixture
def world():
    db = SessionLocal()
    world = World(db)
    try:
        yield world
    finally:
        world.cleanup()
        db.close()


@pytest.fixture
def api(world):
    current = {"user": None}

    def override_db():
        db = SessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_db
    app.dependency_overrides[get_current_user] = lambda: SimpleNamespace(
        id=current["user"].id, tier="FREE"
    )
    try:
        with TestClient(app) as client:
            yield SimpleNamespace(client=client, current=current)
    finally:
        app.dependency_overrides.clear()


def log(client, bgg_id, participants, day=1, **extra):
    response = client.post("/plays", json={
        "bgg_id": bgg_id,
        "played_at": f"2026-12-{day:02d}T20:00:00Z",
        "participants": participants,
        **extra,
    })
    assert response.status_code in (200, 201), response.text
    return response.json()["id"]


def places(client):
    response = client.get("/places")
    assert response.status_code == 200, response.text
    return response.json()


# --------------------------------------------------------------------- #
# participant player_id
# --------------------------------------------------------------------- #


def test_play_payloads_carry_the_linked_player_id(world, api):
    client = api.client
    api.current["user"] = world.user()
    game = world.game("Azul")
    play_id = log(client, game.bgg_id, [
        {"name": "Alex", "score": 60, "is_winner": True},
        {"name": " alex  reed ", "score": 40},
    ])
    players = {p["name"]: p["id"] for p in client.get("/players").json()}

    listed = next(p for p in client.get("/plays").json()["plays"] if p["id"] == play_id)
    history = client.get(f"/games/{game.bgg_id}/plays").json()["recent_plays"][0]
    edited = client.patch(f"/plays/{play_id}", json={"duration_minutes": 30}).json()

    for payload in (listed, history, edited):
        by_name = {p["name"]: p for p in payload["participants"]}
        assert by_name["Alex"]["player_id"] == players["Alex"]
        assert by_name["alex reed"]["player_id"] == players["alex reed"]
        # The participant row id is unchanged and distinct from the player id.
        assert all(isinstance(p["id"], int) for p in payload["participants"])


# --------------------------------------------------------------------- #
# per-game player stats
# --------------------------------------------------------------------- #


def test_player_stats_list_every_game_with_outcomes_that_add_up(world, api):
    client = api.client
    api.current["user"] = world.user()
    azul = world.game("Azul", thumbnail_url="https://cf.geekdo-images.com/azul.jpg")
    brass = world.game("Brass")
    pandemic = world.game("Pandemic", cooperative=True)
    cascadia = world.game("Cascadia")
    dune = world.game("Dune")
    everdell = world.game("Everdell")
    fog = world.game("Fog")

    win = [{"name": "Alex", "score": 10, "is_winner": True}, {"name": "Sam", "score": 5}]
    loss = [{"name": "Alex", "score": 5}, {"name": "Sam", "score": 10, "is_winner": True}]
    draw = [{"name": "Alex", "score": 10, "is_winner": True}, {"name": "Sam", "score": 10, "is_winner": True}]
    unknown = [{"name": "Alex"}, {"name": "Sam"}]

    # Azul: 3 plays (2 wins, 1 draw). Brass: 3 plays, older (1 loss, 2 unknown).
    log(client, azul.bgg_id, win, day=10)
    log(client, azul.bgg_id, win, day=11)
    log(client, azul.bgg_id, draw, day=12)
    log(client, brass.bgg_id, loss, day=2)
    log(client, brass.bgg_id, unknown, day=3)
    log(client, brass.bgg_id, unknown, day=4)
    # Pandemic: a cooperative win counts as a win for everyone.
    log(client, pandemic.bgg_id, [{"name": "Alex"}, {"name": "Sam"}], day=5,
        outcome_type="cooperative", coop_result="won")
    # Five more single-play games, so more than the old top five are listed.
    log(client, cascadia.bgg_id, loss, day=6)
    log(client, dune.bgg_id, win, day=7)
    log(client, everdell.bgg_id, unknown, day=7)
    log(client, fog.bgg_id, win, day=1)

    alex_id = next(p["id"] for p in client.get("/players").json() if p["name"] == "Alex")
    response = client.get(f"/players/{alex_id}/stats")
    assert response.status_code == 200, response.text
    stats = response.json()

    assert stats["player"]["id"] == alex_id
    assert stats["player"]["name"] == "Alex"
    assert stats["player"]["avatar_key"] in {"forest", "gold", "clay", "dice", "meeple", "cards"}
    # Older app builds (up to 1.3.4 (38)) read the old top-five list.
    legacy = stats["most_played_games"]
    assert [g["name"].removesuffix(f" {world.tag}") for g in legacy] == [
        "Azul", "Brass", "Cascadia", "Dune", "Everdell",
    ]
    assert all(set(g) == {"bgg_id", "name", "play_count", "last_played_at"} for g in legacy)

    games = stats["games"]
    assert len(games) == 7 == stats["unique_games"]
    tag = f" {world.tag}"
    # play_count desc, then last_played_at desc, then name.
    assert [g["name"].removesuffix(tag) for g in games] == [
        "Azul", "Brass", "Dune", "Everdell", "Cascadia", "Pandemic", "Fog",
    ]
    by_name = {g["name"].removesuffix(tag): g for g in games}

    assert by_name["Azul"] == {
        "bgg_id": azul.bgg_id,
        "name": azul.name,
        "thumbnail_url": "https://cf.geekdo-images.com/azul.jpg",
        "play_count": 3,
        "wins": 2,
        "losses": 0,
        "draws": 1,
        "unknown_results": 0,
        "decided_plays": 3,
        "win_rate": 66.7,
        "last_played_at": "2026-12-12T20:00:00+00:00",
    }
    assert by_name["Brass"]["thumbnail_url"] is None
    assert (by_name["Brass"]["losses"], by_name["Brass"]["unknown_results"]) == (1, 2)
    assert by_name["Brass"]["win_rate"] == 0.0
    assert by_name["Everdell"]["decided_plays"] == 0
    assert by_name["Everdell"]["win_rate"] is None
    assert by_name["Pandemic"]["wins"] == 1
    assert by_name["Pandemic"]["win_rate"] == 100.0

    for key in ("wins", "losses", "draws", "unknown_results", "decided_plays"):
        assert sum(g[key] for g in games) == stats[key], key
    assert sum(g["play_count"] for g in games) == stats["total_plays"] == 11


def test_player_stats_stay_user_scoped(world, api):
    client = api.client
    owner = api.current["user"] = world.user()
    game = world.game("Azul")
    log(client, game.bgg_id, [{"name": "Alex", "is_winner": True}, {"name": "Sam"}])
    alex_id = world.db.query(Player.id).filter(Player.user_id == owner.id, Player.name == "Alex").scalar()

    api.current["user"] = world.user()
    assert client.get(f"/players/{alex_id}/stats").status_code == 404


# --------------------------------------------------------------------- #
# places
# --------------------------------------------------------------------- #


def test_places_crud_dedupe_and_single_home(world, api):
    client = api.client
    api.current["user"] = world.user()

    created = client.post("/places", json={"name": "  Sam's   Flat "})
    assert created.status_code == 201, created.text
    flat = created.json()
    assert flat == {
        "id": flat["id"], "name": "Sam's Flat", "is_home": False,
        "play_count": 0, "last_used_at": None,
    }

    # Same name in another case and spacing returns the saved place with 200.
    again = client.post("/places", json={"name": "sam's flat"})
    assert again.status_code == 200
    assert again.json()["id"] == flat["id"]
    assert again.json()["name"] == "Sam's Flat"

    home = client.post("/places", json={"name": "Home", "is_home": True})
    assert home.status_code == 201
    assert home.json()["is_home"] is True

    # Posting an existing place with is_home makes it home and clears the old one.
    moved = client.post("/places", json={"name": "SAM'S FLAT", "is_home": True})
    assert moved.status_code == 200
    assert moved.json()["is_home"] is True
    listed = places(client)
    assert [p["name"] for p in listed if p["is_home"]] == ["Sam's Flat"]

    patched = client.patch(f"/places/{home.json()['id']}", json={"is_home": True})
    assert patched.status_code == 200
    assert patched.json()["is_home"] is True
    assert [p["name"] for p in places(client) if p["is_home"]] == ["Home"]

    cleared = client.patch(f"/places/{home.json()['id']}", json={"is_home": False})
    assert cleared.json()["is_home"] is False
    assert not any(p["is_home"] for p in places(client))

    # Validation: blank names, too long names, renames.
    assert client.post("/places", json={"name": "   "}).status_code == 422
    assert client.post("/places", json={"name": "x" * 201}).status_code == 422
    assert client.patch(f"/places/{flat['id']}", json={"is_home": True, "name": "New"}).status_code == 422

    assert client.delete(f"/places/{flat['id']}").status_code == 204
    assert client.delete(f"/places/{flat['id']}").status_code == 404
    assert [p["name"] for p in places(client)] == ["Home"]


def test_places_are_user_scoped(world, api):
    client = api.client
    api.current["user"] = world.user()
    mine = client.post("/places", json={"name": "Club", "is_home": True}).json()

    api.current["user"] = world.user()
    assert places(client) == []
    assert client.patch(f"/places/{mine['id']}", json={"is_home": False}).status_code == 404
    assert client.delete(f"/places/{mine['id']}").status_code == 404
    # The same name is a separate place, and its own home, for this account.
    theirs = client.post("/places", json={"name": "club", "is_home": True})
    assert theirs.status_code == 201
    assert theirs.json()["id"] != mine["id"]

    stored = world.db.query(Place).filter(Place.id == mine["id"]).one()
    world.db.refresh(stored)
    assert stored.is_home is True


def test_play_writes_save_their_place_and_list_usage(world, api):
    client = api.client
    user = api.current["user"] = world.user()
    game = world.game("Azul")
    people = [{"name": "Alex", "is_winner": True}, {"name": "Sam"}]

    first = log(client, game.bgg_id, people, day=3, location="  The   Club ")
    # Offline sync: a play with a client id, sent twice.
    client_id = str(uuid.uuid4())
    log(client, game.bgg_id, people, day=5, location="the club", client_id=client_id)
    log(client, game.bgg_id, people, day=5, location="the club", client_id=client_id)
    log(client, game.bgg_id, people, day=4, location="Park")
    log(client, game.bgg_id, people, day=6, location="   ")
    log(client, game.bgg_id, people, day=6)

    listed = places(client)
    assert [(p["name"], p["play_count"]) for p in listed] == [("The Club", 2), ("Park", 1)]
    assert listed[0]["last_used_at"] == "2026-12-05T20:00:00+00:00"

    # Editing a play to a new place saves it too.
    edited = client.patch(f"/plays/{first}", json={"location": "Library"})
    assert edited.status_code == 200, edited.text
    listed = places(client)
    assert {p["name"]: p["play_count"] for p in listed} == {"The Club": 1, "Park": 1, "Library": 1}

    # Finishing a live timer into a play goes through the same write.
    world.db.add(UserGame(user_id=user.id, game_id=game.id))
    timer_id = str(uuid.uuid4())
    world.db.add(LivePlayTimer(
        public_id=timer_id, user_id=user.id, game_id=game.id, status="finished",
        accumulated_seconds=1800, finished_at=datetime(2026, 12, 7, 21, tzinfo=timezone.utc),
    ))
    world.db.commit()
    log(client, game.bgg_id, people, day=7, location="Cafe", timer_session_id=timer_id)
    assert "Cafe" in [p["name"] for p in places(client)]

    # Home first, then most recently used, then name; unused places last.
    client.post("/places", json={"name": "Attic"})
    client.post("/places", json={"name": "Park", "is_home": True})
    assert [p["name"] for p in places(client)] == ["Park", "Cafe", "The Club", "Library", "Attic"]


def test_deleting_a_place_leaves_plays_untouched(world, api):
    client = api.client
    user = api.current["user"] = world.user()
    game = world.game("Azul")
    people = [{"name": "Alex", "is_winner": True}, {"name": "Sam"}]
    play_id = log(client, game.bgg_id, people, location="Garden")
    place = places(client)[0]

    assert client.delete(f"/places/{place['id']}").status_code == 204
    assert places(client) == []
    play = world.db.query(Play).filter(Play.id == play_id).one()
    world.db.refresh(play)
    assert play.location == "Garden"
    assert world.db.query(Play).filter(Play.user_id == user.id).count() == 1

    # A later play at the same place saves it again.
    log(client, game.bgg_id, people, day=2, location="garden")
    assert [(p["name"], p["play_count"]) for p in places(client)] == [("garden", 2)]


def test_account_deletion_removes_places(world, api):
    user = world.user(password_hash=hash_password("password123"))
    api.current["user"] = user
    api.client.post("/places", json={"name": "Home", "is_home": True})
    user_id = user.id
    assert world.db.query(Place).filter(Place.user_id == user_id).count() == 1

    db = SessionLocal()
    try:
        AccountService(db).delete_account(db.get(User, user_id), "password123")
    finally:
        db.close()

    world.db.expire_all()
    assert world.db.query(Place).filter(Place.user_id == user_id).count() == 0
    assert world.db.get(User, user_id) is None
