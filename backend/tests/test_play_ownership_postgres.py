"""SP-PLAY-OWNERSHIP-01: plays belong to the account, ownership to the shelf.

Runs the brief's ownership table and edge cases through the API against
the local PostgreSQL development database, with throwaway accounts.
"""

import uuid
from types import SimpleNamespace

import pytest
from fastapi import Depends
from fastapi.testclient import TestClient

import services.collection_service as collection_module
from api.current_user import get_current_user
from api.dependencies import get_collection_service
from api.main import app
from database.connection import SessionLocal, get_db
from database.models import (
    Game,
    Play,
    Player,
    User,
    UserGame,
    UserWishlistGame,
)
from models.game import Game as DomainGame
from repositories.game_repository import GameRepository
from services.collection_service import CollectionService


class FakeBGG:
    def __init__(self):
        self.calls = []

    def get_game(self, bgg_id):
        self.calls.append(bgg_id)
        return f"<xml {bgg_id}>"


class World:
    def __init__(self, db):
        self.db = db
        self.tag = uuid.uuid4().hex[:10]
        self.users = []
        self.bgg = 1_900_000_000 + int(uuid.uuid4().int % 200_000_000)

    def user(self):
        user = User(email=f"own-{self.tag}-{len(self.users)}@example.com", tier="FREE")
        self.db.add(user)
        self.db.commit()
        self.users.append(user)
        return user

    def game(self, name="Skull King", expansion=False):
        self.bgg += 1
        game = Game(bgg_id=self.bgg, name=f"{name} {self.tag}", is_expansion=expansion)
        self.db.add(game)
        self.db.commit()
        return game

    def cleanup(self):
        self.db.rollback()
        ids = [user.id for user in self.users]
        self.db.query(Play).filter(Play.user_id.in_(ids)).delete(synchronize_session=False)
        self.db.query(Player).filter(Player.user_id.in_(ids)).delete(synchronize_session=False)
        self.db.query(UserGame).filter(UserGame.user_id.in_(ids)).delete(synchronize_session=False)
        self.db.query(UserWishlistGame).filter(UserWishlistGame.user_id.in_(ids)).delete(synchronize_session=False)
        self.db.query(User).filter(User.id.in_(ids)).delete(synchronize_session=False)
        self.db.query(Game).filter(Game.name.like(f"% {self.tag}")).delete(synchronize_session=False)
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
    bgg = FakeBGG()

    def override_db():
        db = SessionLocal()
        try:
            yield db
        finally:
            db.close()

    def override_collection(db=Depends(get_db)):
        return CollectionService(
            bgg_client=bgg,
            repository=GameRepository(db),
            user_id=current["user"].id,
        )

    app.dependency_overrides[get_db] = override_db
    app.dependency_overrides[get_current_user] = lambda: SimpleNamespace(
        id=current["user"].id, tier="FREE"
    )
    app.dependency_overrides[get_collection_service] = override_collection
    try:
        with TestClient(app) as client:
            yield SimpleNamespace(client=client, current=current, bgg=bgg)
    finally:
        app.dependency_overrides.clear()


def play_body(bgg_id, **overrides):
    return {
        "bgg_id": bgg_id,
        "played_at": "2026-12-19T20:00:00Z",
        "participants": [
            {"name": "Alex", "score": 60, "is_winner": True},
            {"name": "Sam", "score": 40},
        ],
        **overrides,
    }


def shelf_ids(client):
    return {game["bgg_id"] for game in client.get("/games").json()}


def history(client, bgg_id):
    response = client.get(f"/games/{bgg_id}/plays", params={"limit": 50})
    assert response.status_code == 200, response.text
    return response.json()


def log(client, bgg_id, **overrides):
    response = client.post("/plays", json=play_body(bgg_id, **overrides))
    assert response.status_code in (200, 201), response.text
    return response.json()["id"]


def test_ownership_table(world, api):
    """The brief's four rows, in order, for one account and one title."""
    client = api.client
    api.current["user"] = world.user()
    game = world.game()
    start = len(shelf_ids(client))

    # Log a friend's game twice: shelf unchanged, two plays, not in Tonight.
    first = log(client, game.bgg_id)
    log(client, game.bgg_id)
    assert len(shelf_ids(client)) == start
    assert game.bgg_id not in shelf_ids(client)
    assert history(client, game.bgg_id)["play_count"] == 2
    detail = client.get(f"/games/{game.bgg_id}")
    assert detail.status_code == 200 and detail.json()["owned"] is False

    # Buy it, then repeat Add: +1 once, same two plays, in Tonight.
    assert client.post(f"/collection/games/{game.bgg_id}").status_code == 200
    assert client.post(f"/collection/games/{game.bgg_id}").status_code == 200
    assert len(shelf_ids(client)) == start + 1
    assert game.bgg_id in shelf_ids(client)
    assert history(client, game.bgg_id)["play_count"] == 2

    # Remove it, correct a score from the first night and rematch: 3 plays.
    removed = client.delete(f"/collection/{game.bgg_id}")
    assert removed.status_code == 200
    assert removed.json()["play_count"] == 2
    assert removed.json()["source"] == "manual"
    edit = client.patch(f"/plays/{first}", json={"participants": [
        {"name": "Alex", "score": 55},
        {"name": "Sam", "score": 70, "is_winner": True},
    ]})
    assert edit.status_code == 200, edit.text
    log(client, game.bgg_id)
    assert len(shelf_ids(client)) == start
    assert history(client, game.bgg_id)["play_count"] == 3
    corrected = next(p for p in history(client, game.bgg_id)["recent_plays"] if p["id"] == first)
    assert {p["name"]: p["score"] for p in corrected["participants"]} == {"Alex": 55, "Sam": 70}

    # Add again, remove and Undo: +1, three plays, in Tonight.
    assert client.post(f"/collection/games/{game.bgg_id}").status_code == 200
    undo_source = client.delete(f"/collection/{game.bgg_id}").json()["source"]
    assert client.post(f"/collection/games/{game.bgg_id}", params={"source": undo_source}).status_code == 200
    assert len(shelf_ids(client)) == start + 1
    assert game.bgg_id in shelf_ids(client)
    assert history(client, game.bgg_id)["play_count"] == 3


def test_undo_restores_a_bgg_import_source(world, api):
    client = api.client
    user = api.current["user"] = world.user()
    game = world.game("Hot Streak")
    world.db.add(UserGame(user_id=user.id, game_id=game.id, source="bgg"))
    world.db.commit()

    removed = client.delete(f"/collection/{game.bgg_id}").json()
    assert removed == {"message": "Game removed from collection", "source": "bgg", "play_count": 0}
    assert client.post(f"/collection/games/{game.bgg_id}", params={"source": removed["source"]}).status_code == 200
    world.db.expire_all()
    assert world.db.query(UserGame).filter_by(user_id=user.id, game_id=game.id).one().source == "bgg"
    assert client.post(f"/collection/games/{game.bgg_id}", params={"source": "other"}).status_code == 422


def test_logging_a_wishlist_title_leaves_both_lists_alone(world, api):
    client = api.client
    user = api.current["user"] = world.user()
    game = world.game("Flip 7")
    world.db.add(UserWishlistGame(user_id=user.id, game_id=game.id))
    world.db.commit()

    log(client, game.bgg_id)
    assert game.bgg_id not in shelf_ids(client)
    wishlist = {item["bgg_id"] for item in client.get("/wishlist").json()}
    assert game.bgg_id in wishlist


def test_an_imported_play_stays_editable_after_removal(world, api):
    client = api.client
    user = api.current["user"] = world.user()
    game = world.game("Imported")
    world.db.add(UserGame(user_id=user.id, game_id=game.id))
    imported = Play(user_id=user.id, game_id=game.id, player_count=1, source="bgstats", source_play_id=f"bgs-{world.tag}")
    world.db.add(imported)
    world.db.commit()

    assert client.delete(f"/collection/{game.bgg_id}").json()["play_count"] == 1
    edit = client.patch(f"/plays/{imported.id}", json={"location": "Mia's"})
    assert edit.status_code == 200, edit.text
    world.db.expire_all()
    assert world.db.get(Play, imported.id).source_play_id == f"bgs-{world.tag}"


def test_a_failed_removal_changes_nothing(world, api):
    client = api.client
    api.current["user"] = world.user()
    game = world.game("Never owned")
    log(client, game.bgg_id)
    before = shelf_ids(client)

    assert client.delete(f"/collection/{game.bgg_id}").status_code == 404
    assert shelf_ids(client) == before
    assert history(client, game.bgg_id)["play_count"] == 1


def test_another_account_cannot_see_or_change_these_plays(world, api):
    client = api.client
    owner = world.user()
    other = world.user()
    game = world.game("Private")
    api.current["user"] = owner
    play_id = log(client, game.bgg_id)

    api.current["user"] = other
    assert client.get(f"/games/{game.bgg_id}").status_code == 404
    assert history(client, game.bgg_id)["play_count"] == 0
    assert client.patch(f"/plays/{play_id}", json={"location": "Elsewhere"}).status_code == 404
    assert client.delete(f"/plays/{play_id}").status_code == 404

    api.current["user"] = owner
    assert history(client, game.bgg_id)["play_count"] == 1


def test_a_play_queued_before_removal_saves_once_however_often_it_retries(world, api):
    client = api.client
    api.current["user"] = world.user()
    game = world.game("Queued")
    assert client.post(f"/collection/games/{game.bgg_id}").status_code == 200
    client_id = str(uuid.uuid4())

    # Queued while owned, the game is then removed before the device syncs.
    assert client.delete(f"/collection/{game.bgg_id}").status_code == 200
    first = client.post("/plays", json=play_body(game.bgg_id, client_id=client_id))
    second = client.post("/plays", json=play_body(game.bgg_id, client_id=client_id))
    third = client.post("/plays", json=play_body(game.bgg_id, client_id=client_id))
    assert first.status_code == 201, first.text
    assert second.status_code == 200 and third.status_code == 200
    assert second.json()["id"] == third.json()["id"] == first.json()["id"]
    assert history(client, game.bgg_id)["play_count"] == 1


def test_unknown_titles_are_refused(world, api):
    client = api.client
    api.current["user"] = world.user()
    response = client.post("/plays", json=play_body(world.bgg + 999_999))
    assert response.status_code == 404


def test_catalogue_resolution_never_touches_the_shelf(world, api, monkeypatch):
    client = api.client
    api.current["user"] = world.user()
    known = world.game("Known")

    # An existing catalogue row: no BoardGameGeek call.
    response = client.post(f"/catalogue/games/{known.bgg_id}")
    assert response.status_code == 200, response.text
    assert response.json()["owned"] is False and response.json()["wishlisted"] is False
    assert api.bgg.calls == []

    # A new title is fetched once and stored without membership.
    world.bgg += 1
    new_id = world.bgg
    monkeypatch.setattr(
        collection_module,
        "parse_game_metadata",
        lambda xml: DomainGame(bgg_id=new_id, name=f"Fresh {world.tag}", year_published=2024),
    )
    response = client.post(f"/catalogue/games/{new_id}")
    assert response.status_code == 200, response.text
    assert response.json()["name"] == f"Fresh {world.tag}"
    assert api.bgg.calls == [new_id]
    assert new_id not in shelf_ids(client)
    log(client, new_id)
    assert history(client, new_id)["play_count"] == 1


def test_expansions_are_not_resolved_for_logging(world, api):
    client = api.client
    api.current["user"] = world.user()
    expansion = world.game("Big Box Expansion", expansion=True)
    response = client.post(f"/catalogue/games/{expansion.bgg_id}")
    assert response.status_code == 400
    assert "Expansions" in response.json()["detail"]
