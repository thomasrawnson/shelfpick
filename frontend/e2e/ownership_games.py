"""E2E helper (SP-PLAY-OWNERSHIP-01): one catalogue game the local Free
account has never owned or played, reset before each ownership flow.

Run from backend/ with the backend Python. Same safety rules as
scripts/local_test_accounts.py: APP_ENV=development on an allowed loopback
PostgreSQL database, and only accounts carrying the local-test marker.
Prints the game's BoardGameGeek id.
"""

from config import settings
from database.connection import SessionLocal
from database.models import Game, Play, User, UserGame, UserWishlistGame
from scripts.local_test_accounts import (
    LOCAL_ACCOUNT_MARKER,
    LocalSetupSafetyError,
    validate_local_database_target,
)

BGG_ID = 9_100_007
NAME = "[Local Dev] Borrowed Seven"
EMAIL = "local-free@shelfpick.app"


def main() -> None:
    validate_local_database_target(settings.environment, settings.database_url)
    with SessionLocal() as db:
        user = db.query(User).filter(User.email == EMAIL).first()
        if user is None or user.bgg_username != LOCAL_ACCOUNT_MARKER:
            raise LocalSetupSafetyError(f"{EMAIL} is not a local test account; run setup first.")
        game = db.query(Game).filter(Game.bgg_id == BGG_ID).first()
        if game is None:
            game = Game(
                bgg_id=BGG_ID, name=NAME, year_published=2024,
                min_players=3, max_players=18, min_play_time=20,
                max_play_time=30, complexity=1.0, rating=7.5,
                best_player_counts=[6], recommended_player_counts=[3, 4, 5, 6],
                player_count_poll=[], min_age=8, min_age_checked=True,
                is_expansion=False, expansion_checked=True, designers=[],
                publishers=[], credits_checked=True, owned=False,
                image_url=None, thumbnail_url=None,
            )
            db.add(game)
            db.flush()
        # Only this account's rows for this one fixture game are reset.
        db.query(Play).filter(Play.user_id == user.id, Play.game_id == game.id).delete()
        db.query(UserGame).filter(UserGame.user_id == user.id, UserGame.game_id == game.id).delete()
        db.query(UserWishlistGame).filter(
            UserWishlistGame.user_id == user.id, UserWishlistGame.game_id == game.id,
        ).delete()
        db.commit()
    print(BGG_ID)


if __name__ == "__main__":
    main()
