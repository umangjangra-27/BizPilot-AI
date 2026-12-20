"""Optional acceleration on hosts with pgvector. Raw array remains the single copy."""

from pathlib import Path

import sqlalchemy as sa
from alembic import op

revision = "0002_vector"
down_revision = "0001_core"


def upgrade():
    op.execute(sa.schema.DDL(Path(__file__).with_name("0002_vector.sql").read_text(encoding="utf-8")))


def downgrade():
    raise RuntimeError("Forward-only revision")
