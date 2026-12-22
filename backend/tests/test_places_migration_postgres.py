"""Upgrade, downgrade and upgrade of the places migration on a disposable PostgreSQL database."""

import os
import subprocess
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest
from sqlalchemy import MetaData, Table, create_engine, inspect, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from database.models import Game

DATABASE_URL = os.getenv("PLACES_MIGRATION_TEST_DATABASE_URL")
pytestmark = pytest.mark.skipif(
    not DATABASE_URL,
    reason="requires an isolated PostgreSQL PLACES_MIGRATION_TEST_DATABASE_URL",
)

BACKEND = Path(__file__).resolve().parents[1]
PREVIOUS = "e5b8c2f1a7d4"
NEW = "a7c3e9f2b5d8"
START = datetime(2026, 11, 1, 20, tzinfo=timezone.utc)


def alembic(*args):
    env = {
        **os.environ, "DATABASE_URL": DATABASE_URL, "APP_ENV": "test",
        "JWT_SECRET": os.environ.get("JWT_SECRET", "migration-test-secret"),
    }
    subprocess.run(
        [sys.executable, "-m", "alembic", *args],
        cwd=BACKEND, env=env, check=True, capture_output=True,
    )


def tables(engine):
    return set(inspect(engine).get_table_names())


def saved_places(engine):
    with engine.connect() as connection:
        return connection.execute(text(
            "SELECT user_id, name, normalized_name, is_home FROM places ORDER BY user_id, name"
        )).all()


def test_upgrade_backfills_places_and_downgrade_keeps_plays():
    assert "test" in DATABASE_URL.casefold() or "migrat" in DATABASE_URL.casefold()
    engine = create_engine(DATABASE_URL)
    with engine.begin() as connection:
        connection.execute(text("DROP SCHEMA public CASCADE"))
        connection.execute(text("CREATE SCHEMA public"))

    alembic("upgrade", PREVIOUS)
    assert "places" not in tables(engine)
    meta = MetaData()
    with engine.begin() as connection:
        users = Table("users", meta, autoload_with=connection)
        plays = Table("plays", meta, autoload_with=connection)
        one, two, three = [
            connection.execute(users.insert().values(email=f"{name}@example.com").returning(users.c.id)).scalar_one()
            for name in ("one", "two", "three")
        ]
        orm = Session(bind=connection)
        game = Game(bgg_id=266192, name="Fixture", owned=True)
        orm.add(game)
        orm.flush()
        # Listed out of date order: the earliest play's spelling wins.
        locations = [
            (one, 3, "the club"),
            (one, 1, "The  Club "),
            (one, 2, "THE CLUB"),
            (one, 4, "Park"),
            (one, 5, "   "),
            (one, 6, None),
            (two, 1, "the club"),
            (three, 1, None),
        ]
        for user_id, day, location in locations:
            connection.execute(plays.insert().values(
                user_id=user_id, game_id=game.id, player_count=2,
                played_at=START + timedelta(days=day), location=location,
            ))
        before = connection.execute(text("SELECT id, location FROM plays ORDER BY id")).all()

    alembic("upgrade", NEW)
    assert "places" in tables(engine)
    assert saved_places(engine) == [
        (one, "Park", "park", False),
        (one, "The Club", "the club", False),
        (two, "the club", "the club", False),
    ]
    with engine.begin() as connection:
        assert connection.execute(text("SELECT id, location FROM plays ORDER BY id")).all() == before

    # One name per account, one home per account.
    with pytest.raises(IntegrityError), engine.begin() as connection:
        connection.execute(text(
            "INSERT INTO places (user_id, name, normalized_name) VALUES (:u, 'park', 'park')"
        ), {"u": one})
    with engine.begin() as connection:
        connection.execute(text("UPDATE places SET is_home = true WHERE user_id = :u AND name = 'Park'"), {"u": one})
        connection.execute(text("UPDATE places SET is_home = true WHERE user_id = :u"), {"u": two})
    with pytest.raises(IntegrityError), engine.begin() as connection:
        connection.execute(text("UPDATE places SET is_home = true WHERE user_id = :u"), {"u": one})

    # Deleting an account removes its places.
    with engine.begin() as connection:
        connection.execute(text("DELETE FROM plays WHERE user_id = :u"), {"u": two})
        connection.execute(text("DELETE FROM users WHERE id = :u"), {"u": two})
        assert connection.execute(text("SELECT count(*) FROM places WHERE user_id = :u"), {"u": two}).scalar_one() == 0

    alembic("downgrade", PREVIOUS)
    assert "places" not in tables(engine)
    with engine.begin() as connection:
        assert connection.execute(text("SELECT count(*) FROM plays")).scalar_one() == 7

    alembic("upgrade", NEW)
    alembic("check")
    assert [row[:2] for row in saved_places(engine)] == [(one, "Park"), (one, "The Club")]
