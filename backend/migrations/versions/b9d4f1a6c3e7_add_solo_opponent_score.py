"""Add the automa's score to solo plays.

Revision ID: b9d4f1a6c3e7
Revises: a7c3e9f2b5d8

Existing plays keep a null score. The downgrade drops the column, so only
automa scores are lost.
"""

from alembic import op
import sqlalchemy as sa


revision = "b9d4f1a6c3e7"
down_revision = "a7c3e9f2b5d8"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "plays", sa.Column("solo_opponent_score", sa.Float(), nullable=True)
    )


def downgrade() -> None:
    op.drop_column("plays", "solo_opponent_score")
