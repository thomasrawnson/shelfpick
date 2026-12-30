"""Add the difficulty level to solo plays.

Revision ID: c1e5a8d3f7b2
Revises: b9d4f1a6c3e7

Existing plays keep a null level. The downgrade drops the column, so only
difficulty levels are lost.
"""

from alembic import op
import sqlalchemy as sa


revision = "c1e5a8d3f7b2"
down_revision = "b9d4f1a6c3e7"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "plays", sa.Column("solo_difficulty", sa.String(40), nullable=True)
    )


def downgrade() -> None:
    op.drop_column("plays", "solo_difficulty")
