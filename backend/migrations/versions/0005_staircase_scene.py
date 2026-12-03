"""Refresh the stock climbing-stairs presentation."""

from alembic import op
import sqlalchemy as sa

revision = "0005"
down_revision = "0004"
branch_labels = None
depends_on = None

SOURCE = (
    "n = int(input())\n"
    "if n < 0:\n"
    '    raise ValueError("台阶数须非负")\n'
    "ways = [1] * (n + 1)\n"
    "for i in range(2, n + 1):\n"
    "    ways[i] = ways[i - 1] + ways[i - 2]\n"
    "print(ways[n])\n"
)

BEFORE = {
    "visualization_type": "array",
    "description": "以一维表记录每级台阶的到达方法数。",
    "scenario": "理解基本动态规划递推。",
    "explanation": "读取最后一级的方法数。",
}
AFTER = {
    "visualization_type": "stairs",
    "description": "每次走一级或跨两级，数一数到达楼梯顶端有多少种走法。",
    "scenario": "沿楼梯观察每一级的两条来路，用已经算好的走法计算下一级。",
    "explanation": "按最后一步来分组：从前一级走一级，或从前两级跨两级，两组的走法数相加。",
}


def replace_stock(before, after):
    table = sa.table("algorithm_examples", sa.column("id", sa.String), sa.column("source_code", sa.Text),
                     *(sa.column(key, sa.Text) for key in before))
    op.get_bind().execute(table.update().where(
        table.c.id == "climbing-stairs", table.c.source_code == SOURCE,
        *(table.c[key] == value for key, value in before.items()),
    ).values(**after))


def upgrade():
    replace_stock(BEFORE, AFTER)


def downgrade():
    replace_stock(AFTER, BEFORE)
