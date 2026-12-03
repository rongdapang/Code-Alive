"""Refresh the stock eight-queens example with the board lesson."""

from alembic import op
import sqlalchemy as sa

revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None

PREVIOUS = {'description': '用位掩码表示列和对角线占用，回溯寻找首个可行摆法。',
 'scenario': '理解约束传播与剪枝。',
 'time_complexity': '上界 O(n!) 次候选扩展（n=8）',
 'space_complexity': 'O(n) 栈帧',
 'steps': ['位掩码确定当前行可以放置的位置。', '每次只递归到一处候选列。', '找到首个完整解即返回；失败则撤销。'],
 'explanation': '找到首个完整解即返回；失败则撤销。',
 'visualization_type': 'call',
 'source_code': 'n = int(input())\n'
                'if n < 1 or n > 8:\n'
                '    raise ValueError("本示例棋盘边长须在 1 至 8")\n'
                'full = (1 << n) - 1\n'
                'path = []\n'
                'def solve(columns, left, right):\n'
                '    if columns == full:\n'
                '        return True\n'
                '    available = full & ~(columns | left | right)\n'
                '    while available:\n'
                '        bit = available & -available\n'
                '        available ^= bit\n'
                '        path.append(bit.bit_length() - 1)\n'
                '        if solve(columns | bit, (left | bit) << 1, (right | '
                'bit) >> 1):\n'
                '            return True\n'
                '        path.pop()\n'
                '    return False\n'
                'print(path if solve(0, 0, 0) else None)\n'}

UPDATED = {'description': '在棋盘上逐行试放皇后，观察同列、同斜线的冲突，以及走不通时怎样撤回。',
 'scenario': '用棋盘讲解递归回溯和约束剪枝。默认演示 8×8，输入 4 可以更快走完整个过程。',
 'time_complexity': '候选检查的保守上界 O(n² · n!)',
 'space_complexity': 'O(n²)（递归各层保留局部摆法和约束集）',
 'steps': ['从第 1 行开始，由中心附近向两侧尝试列。',
           '同列或同斜线会互相攻击。跳过当前格，继续尝试本行的下一列。',
           '位置安全则放下皇后，递归处理下一行。',
           '如果后续行无处可放，撤回上一枚皇后，回到分叉继续试。所有行都放满时找到一个解。'],
 'explanation': '每行只放一枚皇后，因此只需排除同列和同斜线。棋盘取自程序实际记录的 '
                'queen_step。自动播放和单步按钮会浏览原理步骤，拖动时间轴能检查任一底层执行事件。',
 'visualization_type': 'queens',
 'source_code': 'size = int(input())\n'
                'if not 1 <= size <= 8:\n'
                '    raise ValueError("棋盘边长须在 1 至 8")\n'
                '\n'
                '# 从中心附近开始尝试。每一行仍会检查所有候选列。\n'
                'order = sorted(range(size), key=lambda col: abs(2 * col - '
                'size + 1))\n'
                'queen_step = ("ready", 0, -1, [])\n'
                '\n'
                'def search(queens, falling, rising):\n'
                '    global queen_step\n'
                '    row = len(queens)\n'
                '    if row == size:\n'
                '        queen_step = ("solved", row, -1, queens)\n'
                '        return queens\n'
                '\n'
                '    for col in order:\n'
                '        queen_step = ("try", row, col, queens)\n'
                '        if col in queens:\n'
                '            queen_step = ("column", row, col, queens)\n'
                '            continue\n'
                '        # 同一条斜线上的格子，行减列或行加列相同。\n'
                '        if row - col in falling or row + col in rising:\n'
                '            queen_step = ("diagonal", row, col, queens)\n'
                '            continue\n'
                '\n'
                '        placed = queens + [col]\n'
                '        queen_step = ("place", row, col, placed)\n'
                '        solution = search(placed, falling | {row - col}, '
                'rising | {row + col})\n'
                '        if solution is not None:\n'
                '            return solution\n'
                '        queen_step = ("backtrack", row, col, queens)\n'
                '\n'
                '    return None\n'
                '\n'
                'solution = search([], set(), set())\n'
                'if solution is None:\n'
                '    queen_step = ("exhausted", 0, -1, [])\n'
                'print(solution)\n'}

def replace_lesson(previous, updated):
    algorithms = sa.table(
        "algorithm_examples",
        sa.column("id", sa.String),
        *(sa.column(key, sa.JSON if key == "steps" else sa.Text) for key in previous),
    )
    statement = algorithms.update().where(
        algorithms.c.id == "eight-queens",
        *(algorithms.c[key] == value for key, value in previous.items()),
    ).values(**updated)
    op.get_bind().execute(statement)


def upgrade() -> None:
    replace_lesson(PREVIOUS, UPDATED)


def downgrade() -> None:
    replace_lesson(UPDATED, PREVIOUS)
