"""E2E helper (SP-PLAY-OWNERSHIP-01 C): the three new built-in scoresheets.

Flip 7 and Hot Streak are on the local Free account's shelf; Skull King is
in the catalogue but not owned, so it is logged as a borrowed game. Only that
account's plays and memberships for these three games are reset, and the
built-in sheets are seeded from scoresheets/templates.

Run from backend/ with the backend Python. Same safety rules as
scripts/local_test_accounts.py: APP_ENV=development on an allowed loopback
PostgreSQL database, and only accounts carrying the local-test marker.
Prints a JSON object of BoardGameGeek id to game name.
"""

import json

from config import settings
from database.connection import SessionLocal
from database.models import Game, Play, User, UserGame, UserWishlistGame
from repositories.scoresheet_repository import ScoresheetRepository
from scripts.local_test_accounts import (
    LOCAL_ACCOUNT_MARKER,
    LocalSetupSafetyError,
    validate_local_database_target,
)
from services.scoresheet_service import seed_builtin_scoresheets

EMAIL = "local-free@shelfpick.app"
# bgg_id, name if the catalogue lacks it, players, owned
GAMES = (
    (420087, "[Local Dev] Flip 7", 3, 18, True),
    (446497, "[Local Dev] Hot Streak", 2, 9, True),
    (150145, "[Local Dev] Skull King", 2, 8, False),
)


def main() -> None:
    validate_local_database_target(settings.environment, settings.database_url)
    names = {}
    with SessionLocal() as db:
        user = db.query(User).filter(User.email == EMAIL).first()
        if user is None or user.bgg_username != LOCAL_ACCOUNT_MARKER:
            raise LocalSetupSafetyError(f"{EMAIL} is not a local test account; run setup first.")
        for bgg_id, name, low, high, owned in GAMES:
            game = db.query(Game).filter(Game.bgg_id == bgg_id).first()
            if game is None:
                game = Game(
                    bgg_id=bgg_id, name=name, year_published=2024,
                    min_players=low, max_players=high, min_play_time=20,
                    max_play_time=45, complexity=1.2, rating=7.5,
                    best_player_counts=[4], recommended_player_counts=[3, 4, 5],
                    player_count_poll=[], min_age=8, min_age_checked=True,
                    is_expansion=False, expansion_checked=True, designers=[],
                    publishers=[], credits_checked=True, owned=False,
                    image_url=None, thumbnail_url=None,
                )
                db.add(game)
                db.flush()
            names[bgg_id] = game.name
            db.query(Play).filter(Play.user_id == user.id, Play.game_id == game.id).delete()
            db.query(UserGame).filter(UserGame.user_id == user.id, UserGame.game_id == game.id).delete()
            db.query(UserWishlistGame).filter(
                UserWishlistGame.user_id == user.id, UserWishlistGame.game_id == game.id,
            ).delete()
            if owned:
                db.add(UserGame(user_id=user.id, game_id=game.id, source="local-dev"))
        db.commit()
        seed_builtin_scoresheets(ScoresheetRepository(db))
    print(json.dumps(names))


if __name__ == "__main__":
    main()
