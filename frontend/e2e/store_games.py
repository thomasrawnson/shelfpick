"""Store screenshots with real covers: fetch BoardGameGeek details for nine well-known games.

Run from backend/ with the backend Python (needs BGG_API_TOKEN in backend/.env). Writes
frontend/e2e/.store-games.json, which is not committed. The spec reads it when STORE_COVERS=real.
The cover URLs are BGG-hosted, as in the app. Publisher box art is third-party content: use the
output only where you have decided that is acceptable.
"""

import json
from pathlib import Path

from bgg.client import BGGClient
from bgg.game_parser import parse_games_metadata

# Same order as the fictional fixture games in ui-fixtures.ts, so play counts and dates line up.
IDS = (13, 822, 9209, 266192, 230802, 178900, 283155, 167791, 199792)
OUT = Path(__file__).resolve().parent / ".store-games.json"


def main() -> None:
    by_id = {game.bgg_id: game for game in parse_games_metadata(BGGClient().get_games(list(IDS)))}
    missing = [bgg_id for bgg_id in IDS if bgg_id not in by_id or not by_id[bgg_id].thumbnail_url]
    if missing:
        raise SystemExit(f"No details or cover for BGG ids {missing}")
    games = []
    for index, bgg_id in enumerate(IDS):
        game = by_id[bgg_id]
        games.append({
            "id": index + 1, "bgg_id": game.bgg_id, "name": game.name, "year_published": game.year_published,
            "min_players": game.min_players, "max_players": game.max_players,
            "min_play_time": game.min_play_time, "max_play_time": game.max_play_time,
            "complexity": game.complexity, "rating": game.rating,
            "thumbnail_url": game.thumbnail_url, "image_url": game.image_url or game.thumbnail_url,
            "owned": True, "is_expansion": False, "mechanics": [], "categories": [],
        })
    OUT.write_text(json.dumps(games, indent=2))
    print("Wrote", OUT.name, [game["name"] for game in games])


if __name__ == "__main__":
    main()
