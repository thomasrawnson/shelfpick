"""Add notes to plays.

Revision ID: d3b7f1c9e5a2
Revises: c1e5a8d3f7b2

Existing plays keep null notes. The downgrade drops the column, so only
notes are lost.
"""

from alembic import op
import sqlalchemy as sa


revision = "d3b7f1c9e5a2"
down_revision = "c1e5a8d3f7b2"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("plays", sa.Column("notes", sa.String(2000), nullable=True))


def downgrade() -> None:
    op.drop_column("plays", "notes")
