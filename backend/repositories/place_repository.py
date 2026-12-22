from datetime import datetime

from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from database.models import Place, Play


PLACE_NAME_MAX_LENGTH = 200


def clean_place_name(value: str) -> str:
    """Trim a place name and collapse its inner whitespace."""
    return " ".join(value.split())[:PLACE_NAME_MAX_LENGTH]


def normalize_place_name(value: str) -> str:
    """The key a place and a play location are matched on."""
    return clean_place_name(value).casefold()[:PLACE_NAME_MAX_LENGTH]


class PlaceRepository:
    """Saved places of one account. Never changes a play's location."""

    def __init__(self, db: Session, user_id: int):
        self.db = db
        self.user_id = user_id

    def _by_normalized_name(self, normalized_name: str) -> Place | None:
        return (
            self.db.query(Place)
            .filter(
                Place.user_id == self.user_id,
                Place.normalized_name == normalized_name,
            )
            .first()
        )

    def get(self, place_id: int) -> Place | None:
        return (
            self.db.query(Place)
            .filter(Place.id == place_id, Place.user_id == self.user_id)
            .first()
        )

    def ensure(self, name: str | None) -> tuple[Place | None, bool]:
        """Find or add the place called ``name``; flushes, does not commit.

        Returns the place (None for a blank name) and whether it was added.
        """
        cleaned = clean_place_name(name or "")
        if not cleaned:
            return None, False
        normalized = normalize_place_name(cleaned)
        place = self._by_normalized_name(normalized)
        if place is not None:
            return place, False
        place = Place(
            user_id=self.user_id,
            name=cleaned,
            normalized_name=normalized,
            is_home=False,
        )
        try:
            with self.db.begin_nested():
                self.db.add(place)
        except IntegrityError:
            # Another request saved the same place first.
            existing = self._by_normalized_name(normalized)
            if existing is None:
                raise
            return existing, False
        return place, True

    def set_home(self, place: Place, is_home: bool) -> None:
        if is_home:
            (
                self.db.query(Place)
                .filter(
                    Place.user_id == self.user_id,
                    Place.is_home.is_(True),
                    Place.id != place.id,
                )
                .update({Place.is_home: False}, synchronize_session="fetch")
            )
            self.db.flush()
        place.is_home = is_home
        self.db.flush()

    def delete(self, place: Place) -> None:
        self.db.delete(place)

    def commit(self) -> None:
        self.db.commit()

    def rollback(self) -> None:
        self.db.rollback()

    def _usage(self) -> dict[str, tuple[int, datetime | None]]:
        """Play count and latest play by normalized location."""
        rows = (
            self.db.query(
                Play.location,
                func.count(Play.id),
                func.max(Play.played_at),
            )
            .filter(
                Play.user_id == self.user_id,
                Play.location.is_not(None),
            )
            .group_by(Play.location)
            .all()
        )
        usage: dict[str, tuple[int, datetime | None]] = {}
        for location, count, last_played_at in rows:
            key = normalize_place_name(location)
            if not key:
                continue
            previous_count, previous_last = usage.get(key, (0, None))
            usage[key] = (
                previous_count + count,
                max(
                    (value for value in (previous_last, last_played_at) if value is not None),
                    default=None,
                ),
            )
        return usage

    @staticmethod
    def _serialize(place: Place, usage: tuple[int, datetime | None]) -> dict:
        play_count, last_used_at = usage
        return {
            "id": place.id,
            "name": place.name,
            "is_home": place.is_home,
            "play_count": play_count,
            "last_used_at": last_used_at,
        }

    def serialize(self, place: Place) -> dict:
        return self._serialize(
            place, self._usage().get(place.normalized_name, (0, None))
        )

    def list(self) -> list[dict]:
        usage = self._usage()
        places = [
            self._serialize(place, usage.get(place.normalized_name, (0, None)))
            for place in self.db.query(Place).filter(Place.user_id == self.user_id)
        ]
        # Home first, then most recently used (never used last), then name.
        places.sort(
            key=lambda item: (
                not item["is_home"],
                item["last_used_at"] is None,
                -item["last_used_at"].timestamp() if item["last_used_at"] else 0,
                item["name"].casefold(),
                item["id"],
            )
        )
        return places
