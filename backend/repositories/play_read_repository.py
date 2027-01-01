from collections import Counter
from statistics import median

from sqlalchemy import and_, func
from sqlalchemy.orm import selectinload

from database.models import (
    Game as DatabaseGame,
)
from database.models import (
    Play as DatabasePlay,
)
from database.models import (
    PlayParticipant,
    Player,
    User,
    UserGame,
)
from models.game_play_stats import GamePlayStats
from services.play_results import resolve_outcome


def _participant_outcome(
    participant: PlayParticipant,
    play: DatabasePlay,
    game: DatabaseGame,
) -> str:
    return resolve_outcome(
        participant,
        play,
        is_cooperative_game=any(
            mechanic.name.strip().casefold() == "cooperative game"
            for mechanic in game.mechanics
        ),
    )


def serialize_play(
    play: DatabasePlay,
    game: DatabaseGame,
) -> dict:
    return {
        "id": play.id,
        "bgg_id": game.bgg_id,
        "played_at": play.played_at,
        "player_count": play.player_count,
        "duration_minutes": play.duration_minutes,
        "location": play.location,
        "source": play.source,
        "outcome_type": play.outcome_type,
        "coop_result": play.coop_result,
        "solo_opponent_score": play.solo_opponent_score,
        "solo_difficulty": play.solo_difficulty,
        "notes": play.notes,
        "scoresheet_id": play.scoresheet_id,
        "scoresheet_version": play.scoresheet_version,
        "result_overridden": play.result_overridden,
        "participants": [
            {
                "id": participant.id,
                "player_id": participant.player_id,
                "name": participant.name,
                "score": participant.score,
                "is_winner": participant.is_winner,
                "team": participant.team,
                "rank": participant.rank,
                "role": participant.role,
                "score_breakdown": participant.score_breakdown,
                "outcome": _participant_outcome(participant, play, game),
            }
            for participant in play.participants
        ],
    }


# Common levels read from easiest to hardest; a game's own names follow.
_LEVEL_ORDER = {"easy": 0, "normal": 1, "medium": 1, "hard": 2}


def summarize_solo_levels(rows) -> list[dict]:
    """Wins and losses per difficulty from (level, coop_result), newest first.

    Levels match ignoring case and are shown as last written. Plays without a
    level come last, under null. A play without a result counts as a play only.
    """
    levels: dict[str | None, dict] = {}
    for level, result in rows:
        entry = levels.setdefault(
            level.casefold() if level else None,
            {"difficulty": level or None, "plays": 0, "wins": 0, "losses": 0},
        )
        entry["plays"] += 1
        if result == "won":
            entry["wins"] += 1
        elif result == "lost":
            entry["losses"] += 1
    return [
        levels[key]
        for key in sorted(
            levels,
            key=lambda key: (
                key is None,
                _LEVEL_ORDER.get(key, len(_LEVEL_ORDER)),
                key or "",
            ),
        )
    ]


class PlayReadRepository:
    def get_discover_profile(self) -> dict[str, int | str | None]:
        if self.user_id is None:
            return {
                "typical_player_count": None,
                "typical_play_time": None,
                "player_count_source": None,
                "play_time_source": None,
            }

        user = self.db.get(User, self.user_id)

        rows = (
            self.db.query(
                DatabasePlay.player_count,
                DatabasePlay.duration_minutes,
            )
            .filter(DatabasePlay.user_id == self.user_id)
            .all()
        )

        player_counts = Counter(
            row.player_count
            for row in rows
            if row.player_count > 0
        )
        durations = [
            row.duration_minutes
            for row in rows
            if row.duration_minutes is not None
            and row.duration_minutes > 0
        ]

        typical_player_count = None
        if player_counts:
            typical_player_count = min(
                player_counts,
                key=lambda count: (-player_counts[count], count),
            )

        return {
            "typical_player_count": (
                user.preferred_player_count if user and user.preferred_player_count is not None
                else typical_player_count
            ),
            "typical_play_time": (
                user.preferred_play_time if user and user.preferred_play_time is not None
                else (round(median(durations)) if durations else None)
            ),
            "player_count_source": (
                "preference"
                if user and user.preferred_player_count is not None
                else ("history" if typical_player_count is not None else None)
            ),
            "play_time_source": (
                "preference"
                if user and user.preferred_play_time is not None
                else ("history" if durations else None)
            ),
        }

    def get_game_play_stats(
        self,
    ) -> dict[int, GamePlayStats]:
        if self.user_id is None:
            return {}

        rows = (
            self.db.query(
                DatabaseGame.bgg_id,
                func.count(
                    DatabasePlay.id
                ).label("play_count"),
                func.max(
                    DatabasePlay.played_at
                ).label("last_played_at"),
            )
            .join(
                UserGame,
                UserGame.game_id
                == DatabaseGame.id,
            )
            .outerjoin(
                DatabasePlay,
                (
                    DatabasePlay.game_id
                    == DatabaseGame.id
                )
                & (
                    DatabasePlay.user_id
                    == self.user_id
                ),
            )
            .filter(
                UserGame.user_id
                == self.user_id
            )
            .group_by(
                DatabaseGame.id,
                DatabaseGame.bgg_id,
            )
            .all()
        )

        return {
            row.bgg_id: GamePlayStats(
                bgg_id=row.bgg_id,
                play_count=row.play_count,
                last_played_at=(
                    row.last_played_at
                ),
            )
            for row in rows
        }

    def get_for_game(
        self,
        bgg_id: int,
        limit: int = 10,
    ):
        if self.user_id is None:
            return []

        rows = (
            self.db.query(
                DatabasePlay,
                DatabaseGame.bgg_id,
            )
            .join(
                DatabaseGame,
                DatabaseGame.id
                == DatabasePlay.game_id,
            )
            .join(
                UserGame,
                UserGame.game_id
                == DatabaseGame.id,
            )
            .filter(
                DatabasePlay.user_id
                == self.user_id,
                UserGame.user_id
                == self.user_id,
                DatabaseGame.bgg_id
                == bgg_id,
            )
            .order_by(
                DatabasePlay.played_at.desc(),
                # Same-day plays (logged at noon) keep newest-logged first.
                DatabasePlay.id.desc(),
            )
            .limit(limit)
            .all()
        )

        return [
            {
                "id": play.id,
                "bgg_id": game_bgg_id,
                "player_count": (
                    play.player_count
                ),
                "played_at": (
                    play.played_at
                ),
                "duration_minutes": (
                    play.duration_minutes
                ),
                "source": play.source,
            }
            for play, game_bgg_id in rows
        ]

    def list_plays(
        self,
        limit: int,
        offset: int,
    ) -> dict:
        """Newest-first plays on the account, with the full count.

        Counting rule (SP-UI-02): a play counts once if it is on a game in the
        account, whatever the game's current ownership or expansion status.
        This matches Stats' total. Each play carries a small game summary so
        plays on games that left the shelf can still be listed.
        """
        if self.user_id is None:
            return {"total": 0, "plays": []}

        base = (
            self.db.query(DatabasePlay, DatabaseGame, UserGame.user_id)
            .join(DatabaseGame, DatabaseGame.id == DatabasePlay.game_id)
            .outerjoin(
                UserGame,
                and_(
                    UserGame.game_id == DatabaseGame.id,
                    UserGame.user_id == self.user_id,
                ),
            )
            .filter(DatabasePlay.user_id == self.user_id)
        )
        total = base.count()
        rows = (
            base.order_by(
                DatabasePlay.played_at.desc(),
                DatabasePlay.id.desc(),
            )
            .options(selectinload(DatabaseGame.mechanics))
            .offset(offset)
            .limit(limit)
            .all()
        )
        return {
            "total": total,
            "plays": [
                {
                    **serialize_play(play, game),
                    "game": {
                        "bgg_id": game.bgg_id,
                        "name": game.name,
                        "thumbnail_url": game.thumbnail_url,
                        "image_url": game.image_url,
                        "is_expansion": bool(game.is_expansion),
                        "on_shelf": membership_id is not None,
                    },
                }
                for play, game, membership_id in rows
            ],
        }

    def get_game_history(
        self,
        bgg_id: int,
        limit: int = 10,
    ):
        if self.user_id is None:
            return None

        # Plays outlive ownership, so history needs only the catalogue row;
        # every query below is limited to the caller's own plays.
        database_game = (
            self.db.query(DatabaseGame)
            .filter(DatabaseGame.bgg_id == bgg_id)
            .first()
        )

        if database_game is None:
            return None

        plays = (
            self.db.query(DatabasePlay)
            .filter(
                DatabasePlay.user_id
                == self.user_id,
                DatabasePlay.game_id
                == database_game.id,
            )
            .order_by(
                DatabasePlay.played_at.desc(),
                # Same-day plays (logged at noon) keep newest-logged first.
                DatabasePlay.id.desc(),
            )
            .limit(limit)
            .all()
        )

        summary = (
            self.db.query(
                func.count(
                    DatabasePlay.id
                ).label("play_count"),
                func.max(
                    DatabasePlay.played_at
                ).label("last_played_at"),
                func.avg(
                    DatabasePlay.player_count
                ).label("average_players"),
                func.avg(
                    DatabasePlay.duration_minutes
                ).label("average_duration"),
            )
            .filter(
                DatabasePlay.user_id
                == self.user_id,
                DatabasePlay.game_id
                == database_game.id,
            )
            .one()
        )

        solo_rows = (
            self.db.query(
                DatabasePlay.solo_difficulty,
                DatabasePlay.coop_result,
            )
            .filter(
                DatabasePlay.user_id == self.user_id,
                DatabasePlay.game_id == database_game.id,
                DatabasePlay.outcome_type == "solo",
            )
            .order_by(DatabasePlay.played_at.desc(), DatabasePlay.id.desc())
            .all()
        )

        return {
            "bgg_id": bgg_id,
            "solo_levels": summarize_solo_levels(solo_rows),
            "play_count": (
                summary.play_count or 0
            ),
            "last_played_at": (
                summary.last_played_at
            ),
            "average_players": (
                float(summary.average_players)
                if summary.average_players
                is not None
                else None
            ),
            "average_duration_minutes": (
                round(
                    float(
                        summary.average_duration
                    )
                )
                if summary.average_duration
                is not None
                else None
            ),
            "recent_plays": [
                serialize_play(play, database_game)
                for play in plays
            ],
        }

    def get_collection_stats(
        self,
    ):
        if self.user_id is None:
            return []

        rows = (
            self.db.query(
                DatabaseGame.bgg_id,
                func.count(
                    DatabasePlay.id
                ).label(
                    "play_count"
                ),
                func.max(
                    DatabasePlay.played_at
                ).label(
                    "last_played_at"
                ),
            )
            .join(
                UserGame,
                UserGame.game_id
                == DatabaseGame.id,
            )
            .outerjoin(
                DatabasePlay,
                (
                    DatabasePlay.game_id
                    == DatabaseGame.id
                )
                & (
                    DatabasePlay.user_id
                    == self.user_id
                ),
            )
            .filter(
                UserGame.user_id
                == self.user_id
            )
            .group_by(
                DatabaseGame.id,
                DatabaseGame.bgg_id,
            )
            .all()
        )

        return [
            {
                "bgg_id": row.bgg_id,
                "play_count": (
                    row.play_count or 0
                ),
                "last_played_at": (
                    row.last_played_at
                ),
            }
            for row in rows
        ]
    def get_group_game_play_stats(
        self,
        player_ids: list[int],
    ) -> dict[int, GamePlayStats]:
        if (
            self.user_id is None
            or not player_ids
        ):
            return {}

        unique_player_ids = list(
            dict.fromkeys(
                player_ids
            )
        )

        participant_count = (
            self.db.query(
                func.count(PlayParticipant.id)
            )
            .filter(
                PlayParticipant.play_id == DatabasePlay.id
            )
            .correlate(DatabasePlay)
            .scalar_subquery()
        )

        rows = (
            self.db.query(
                DatabaseGame.bgg_id,
                func.count(
                    func.distinct(
                        DatabasePlay.id
                    )
                ).label(
                    "play_count"
                ),
                func.max(
                    DatabasePlay.played_at
                ).label(
                    "last_played_at"
                ),
            )
            .join(
                DatabasePlay,
                DatabasePlay.game_id
                == DatabaseGame.id,
            )
            .join(
                PlayParticipant,
                PlayParticipant.play_id
                == DatabasePlay.id,
            )
            .filter(
                DatabasePlay.user_id
                == self.user_id,
                participant_count
                == len(unique_player_ids),
                PlayParticipant.player_id.in_(
                    unique_player_ids
                ),
            )
            .group_by(
                DatabaseGame.id,
                DatabaseGame.bgg_id,
                DatabasePlay.id,
            )
            .having(
                func.count(
                    func.distinct(
                        PlayParticipant.player_id
                    )
                )
                == len(
                    unique_player_ids
                )
            )
            .subquery()
        )

        grouped = (
            self.db.query(
                rows.c.bgg_id,
                func.count().label(
                    "play_count"
                ),
                func.max(
                    rows.c.last_played_at
                ).label(
                    "last_played_at"
                ),
            )
            .group_by(
                rows.c.bgg_id
            )
            .all()
        )

        return {
            row.bgg_id: GamePlayStats(
                bgg_id=row.bgg_id,
                play_count=row.play_count,
                last_played_at=(
                    row.last_played_at
                ),
            )
            for row in grouped
        }
    
    def get_players(
        self,
    ) -> list[dict]:
        if self.user_id is None:
            return []

        last_played_at = func.max(
            DatabasePlay.played_at
        )
        rows = (
            self.db.query(Player)
            .outerjoin(
                PlayParticipant,
                PlayParticipant.player_id
                == Player.id,
            )
            .outerjoin(
                DatabasePlay,
                and_(
                    DatabasePlay.id
                    == PlayParticipant.play_id,
                    DatabasePlay.user_id
                    == self.user_id,
                ),
            )
            .filter(
                Player.user_id
                == self.user_id
            )
            .group_by(Player.id)
            .order_by(
                last_played_at.desc().nulls_last(),
                func.lower(Player.name),
                Player.id,
            )
            .all()
        )

        return [
            {
                "id": player.id,
                "name": player.name,
                "avatar_key": player.avatar_key,
            }
            for player in rows
        ]

    def get_player_stats(
        self,
        player_id: int,
    ):
        if self.user_id is None:
            return None

        player = (
            self.db.query(Player)
            .filter(
                Player.id == player_id,
                Player.user_id == self.user_id,
            )
            .first()
        )

        if player is None:
            return None

        participant_rows = (
            self.db.query(
                PlayParticipant,
                DatabasePlay,
                DatabaseGame,
            )
            .join(
                DatabasePlay,
                DatabasePlay.id
                == PlayParticipant.play_id,
            )
            .join(
                DatabaseGame,
                DatabaseGame.id
                == DatabasePlay.game_id,
            )
            .filter(
                DatabasePlay.user_id
                == self.user_id,
                PlayParticipant.player_id
                == player_id,
            )
            .order_by(
                DatabasePlay.played_at.desc(),
                DatabasePlay.id.desc(),
            )
            .all()
        )

        total_plays = len(
            participant_rows
        )

        unique_game_ids = {
            game.id
            for _participant,
            _play,
            game
            in participant_rows
        }

        outcomes = [
            _participant_outcome(
                participant,
                play,
                game,
            )
            for participant, play, game
            in participant_rows
        ]

        wins = outcomes.count("win")
        losses = outcomes.count("loss")
        draws = outcomes.count("draw")
        unknown_results = outcomes.count(
            "unknown"
        )
        decided_plays = (
            wins
            + losses
            + draws
        )

        win_rate = (
            round(
                wins
                / decided_plays
                * 100,
                1,
            )
            if decided_plays
            else None
        )

        # Every game this player has played, with outcomes counted by the
        # same rule as the totals above, so the per-game rows add up to them.
        games_by_id: dict[int, dict] = {}
        for (_participant, play, game), outcome in zip(
            participant_rows, outcomes
        ):
            entry = games_by_id.setdefault(
                game.id,
                {
                    "bgg_id": game.bgg_id,
                    "name": game.name,
                    "thumbnail_url": game.thumbnail_url,
                    "play_count": 0,
                    "wins": 0,
                    "losses": 0,
                    "draws": 0,
                    "unknown_results": 0,
                    "decided_plays": 0,
                    "win_rate": None,
                    "last_played_at": None,
                },
            )
            entry["play_count"] += 1
            if outcome == "win":
                entry["wins"] += 1
            elif outcome == "loss":
                entry["losses"] += 1
            elif outcome == "draw":
                entry["draws"] += 1
            else:
                entry["unknown_results"] += 1
            if (
                entry["last_played_at"] is None
                or play.played_at > entry["last_played_at"]
            ):
                entry["last_played_at"] = play.played_at

        for entry in games_by_id.values():
            entry["decided_plays"] = (
                entry["wins"] + entry["losses"] + entry["draws"]
            )
            entry["win_rate"] = (
                round(entry["wins"] / entry["decided_plays"] * 100, 1)
                if entry["decided_plays"]
                else None
            )

        games = sorted(
            games_by_id.values(),
            key=lambda item: (item["name"].casefold(), item["bgg_id"]),
        )
        games.sort(key=lambda item: item["last_played_at"], reverse=True)
        games.sort(key=lambda item: item["play_count"], reverse=True)

        # Kept for app builds up to 1.3.4 (38), whose player page reads this
        # list and fails without it. Owner-approved 2026-12-22; remove once
        # those builds are no longer in use.
        most_played_games = [
            {
                "bgg_id": item["bgg_id"],
                "name": item["name"],
                "play_count": item["play_count"],
                "last_played_at": item["last_played_at"],
            }
            for item in sorted(
                games_by_id.values(),
                key=lambda item: (-item["play_count"], item["name"].casefold(), item["bgg_id"]),
            )[:5]
        ]

        recent_games = [
            {
                "play_id":
                    play.id,
                "bgg_id":
                    game.bgg_id,
                "name":
                    game.name,
                "played_at":
                    play.played_at,
                "is_winner":
                    participant.is_winner,
                "outcome":
                    _participant_outcome(
                        participant,
                        play,
                        game,
                    ),
                "score":
                    participant.score,
            }
            for (
                participant,
                play,
                game,
            ) in participant_rows[:10]
        ]

        partner_rows = (
            self.db.query(
                Player.id,
                Player.name,
                func.count(
                    func.distinct(
                        DatabasePlay.id
                    )
                ).label(
                    "play_count"
                ),
            )
            .join(
                PlayParticipant,
                PlayParticipant.player_id
                == Player.id,
            )
            .join(
                DatabasePlay,
                DatabasePlay.id
                == PlayParticipant.play_id,
            )
            .filter(
                DatabasePlay.user_id
                == self.user_id,
                Player.user_id
                == self.user_id,
                Player.id
                != player_id,
                DatabasePlay.id.in_(
                    self.db.query(
                        PlayParticipant.play_id
                    )
                    .filter(
                        PlayParticipant.player_id
                        == player_id
                    )
                ),
            )
            .group_by(
                Player.id,
                Player.name,
            )
            .order_by(
                func.count(
                    func.distinct(
                        DatabasePlay.id
                    )
                ).desc(),
                Player.name,
            )
            .limit(5)
            .all()
        )

        common_partners = [
            {
                "id":
                    row.id,
                "name":
                    row.name,
                "play_count":
                    row.play_count,
            }
            for row
            in partner_rows
        ]

        return {
            "player": {
                "id":
                    player.id,
                "name":
                    player.name,
                "avatar_key":
                    player.avatar_key,
            },
            "total_plays":
                total_plays,
            "unique_games":
                len(
                    unique_game_ids
                ),
            "wins":
                wins,
            "losses":
                losses,
            "draws":
                draws,
            "unknown_results":
                unknown_results,
            "decided_plays":
                decided_plays,
            "win_rate":
                win_rate,
            "games":
                games,
            "most_played_games":
                most_played_games,
            "recent_games":
                recent_games,
            "common_partners":
                common_partners,
        }
