from pydantic import BaseModel, ConfigDict, Field, field_validator

from repositories.place_repository import PLACE_NAME_MAX_LENGTH


class PlaceCreate(BaseModel):
    name: str = Field(min_length=1, max_length=PLACE_NAME_MAX_LENGTH)
    is_home: bool = False

    @field_validator("name")
    @classmethod
    def name_is_not_blank(cls, value: str) -> str:
        cleaned = " ".join(value.split())
        if not cleaned:
            raise ValueError("A place needs a name.")
        return cleaned


class PlaceUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    is_home: bool
