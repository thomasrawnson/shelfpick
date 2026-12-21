from repositories.place_repository import PlaceRepository


class PlaceService:
    """Saved places for the signed-in account (SP-PLAYERS-PLACES-01)."""

    def __init__(self, repository: PlaceRepository):
        self.repository = repository

    def list_places(self) -> list[dict]:
        return self.repository.list()

    def save_place(self, name: str, is_home: bool) -> tuple[dict, bool]:
        """Add a place, or return the one with the same name.

        Returns the place and whether it was created. ``is_home`` true makes
        it the home place; false never clears an existing home.
        """
        try:
            place, created = self.repository.ensure(name)
            if place is None:
                raise ValueError("A place needs a name.")
            if is_home and not place.is_home:
                self.repository.set_home(place, True)
            self.repository.commit()
        except Exception:
            self.repository.rollback()
            raise
        return self.repository.serialize(place), created

    def set_home(self, place_id: int, is_home: bool) -> dict | None:
        place = self.repository.get(place_id)
        if place is None:
            return None
        try:
            self.repository.set_home(place, is_home)
            self.repository.commit()
        except Exception:
            self.repository.rollback()
            raise
        return self.repository.serialize(place)

    def delete_place(self, place_id: int) -> bool:
        place = self.repository.get(place_id)
        if place is None:
            return False
        self.repository.delete(place)
        self.repository.commit()
        return True
