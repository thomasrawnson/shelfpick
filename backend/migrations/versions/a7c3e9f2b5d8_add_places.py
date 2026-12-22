"""Add saved places and fill them from each account's play locations.

Revision ID: a7c3e9f2b5d8
Revises: e5b8c2f1a7d4

``places`` holds the places a person can pick when logging a play
(SP-PLAYERS-PLACES-01). A place belongs to one account and is matched to
plays by ``normalized_name`` (trimmed, inner whitespace collapsed,
casefolded); plays keep their own ``location`` text and are never changed.

The upgrade adds one place per account for each distinct non-blank play
location, named as it was first written (earliest play first). No home place
is set. The downgrade drops the table; play locations are untouched, so only
saved places and the home choice are lost.
"""

from alembic import op
import sqlalchemy as sa


revision = "a7c3e9f2b5d8"
down_revision = "e5b8c2f1a7d4"
branch_labels = None
depends_on = None

NAME_LENGTH = 200


# A frozen copy of repositories.place_repository's rules, so this migration
# keeps its meaning if the application code changes later.
def _clean(value: str) -> str:
    return " ".join(value.split())[:NAME_LENGTH]


def _normalize(value: str) -> str:
    return _clean(value).casefold()[:NAME_LENGTH]


def upgrade() -> None:
    places = op.create_table(
        "places",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("name", sa.String(length=NAME_LENGTH), nullable=False),
        sa.Column("normalized_name", sa.String(length=NAME_LENGTH), nullable=False),
        sa.Column("is_home", sa.Boolean(), server_default="false", nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "user_id", "normalized_name", name="uq_places_user_normalized_name"
        ),
    )
    op.create_index(op.f("ix_places_user_id"), "places", ["user_id"], unique=False)
    op.create_index(
        "uq_places_user_home",
        "places",
        ["user_id"],
        unique=True,
        postgresql_where=sa.text("is_home"),
        sqlite_where=sa.text("is_home"),
    )

    connection = op.get_bind()
    rows = connection.execute(
        sa.text(
            "SELECT user_id, location FROM plays "
            "WHERE location IS NOT NULL AND btrim(location) <> '' "
            "ORDER BY user_id, played_at, id"
        )
    )
    seen: set[tuple[int, str]] = set()
    backfill = []
    for user_id, location in rows:
        name = _clean(location)
        if not name:
            continue
        key = (user_id, _normalize(name))
        if key in seen:
            continue
        seen.add(key)
        backfill.append(
            {"user_id": user_id, "name": name, "normalized_name": key[1]}
        )
    if backfill:
        op.bulk_insert(places, backfill)


def downgrade() -> None:
    op.drop_index("uq_places_user_home", table_name="places")
    op.drop_index(op.f("ix_places_user_id"), table_name="places")
    op.drop_table("places")
