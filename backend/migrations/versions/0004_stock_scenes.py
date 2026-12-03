"""Install semantic scene annotations in the original stock lessons."""

import json
from pathlib import Path

from alembic import op
import sqlalchemy as sa

revision = "0004"
down_revision = "0003"
branch_labels = None
depends_on = None

ASSET = Path(__file__).resolve().parent.parent / "data" / "0004.json"


def replace_stock(before, after):
    for lesson in json.loads(ASSET.read_text(encoding="utf-8")):
        previous, updated = lesson[before], lesson[after]
        table = sa.table(
            "algorithm_examples",
            sa.column("id", sa.String),
            *(sa.column(key, sa.Text) for key in previous),
        )
        op.get_bind().execute(
            table.update()
            .where(table.c.id == lesson["id"], *(table.c[key] == value for key, value in previous.items()))
            .values(**updated)
        )


def upgrade():
    replace_stock("previous", "updated")


def downgrade():
    replace_stock("updated", "previous")
