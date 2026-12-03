import type { SceneKind } from './types'

export const sceneCatalog: Record<SceneKind, { label: string; problem: string; actions: string[] }> = {
  queens: { label: '皇后棋盘', problem: '在每一行放一枚皇后，使任意两枚皇后都不能互相攻击。', actions: [] },
  sorting: { label: '排序队列', problem: '通过比较与移动，把有序位置逐步确定下来。', actions: ['ready','compare','swap','insert','pivot','partition','merge','settle','done'] },
  binary: { label: '二分查找', problem: '在有序序列中判断目标在哪一半，直到找到或排除所有位置。', actions: ['ready','compare','narrow','found','missing'] },
  puzzle: { label: '八数码九宫格', problem: '让数字向空格滑动，把初始九宫格变成目标布局。', actions: ['ready','expand','candidate','found','path','missing','limit'] },
  maze: { label: '迷宫搜索', problem: '从起点出发，绕开墙壁，找到一条能走到出口的路线。', actions: ['ready','visit','enqueue','backtrack','relax','found','missing'] },
  weighted: { label: '带权路线', problem: '比较边上的路程，更新并确认到各节点的最短距离。', actions: ['ready','visit','relax','found','missing','done','backtrack'] },
  hanoi: { label: '汉诺塔', problem: '用三根柱子移动圆盘，每次只搬一枚，大盘不能压在小盘上。', actions: ['ready','task','move','done'] },
  tour: { label: '城市巡回', problem: '每个城市访问一次后回到起点，寻找总路程更短的路线。', actions: ['ready','visit','tour','prune','best','backtrack','done'] },
  knapsack: { label: '背包与物品', problem: '每件物品最多放一次，在容量限制下获得尽可能高的价值。', actions: ['ready','update','choose','skip','done'] },
  stairs: { label: '爬楼梯', problem: '沿程序实际读取的位置，查看哪些走法被累加到当前台阶。', actions: [] },
  match: { label: '字符串匹配', problem: '把模式串对齐到文本下方，找出完整匹配的起点。', actions: ['ready','prefix','compare','match','mismatch','shift','found','missing'] },
  references: { label: '链表与树', problem: '沿真实引用识别节点之间的连接，观察引用和遍历位置的变化。', actions: ['ready','create','link','insert','remove','visit','rotate','done'] },
  automaton: { label: '有限自动机', problem: '每次读入一个字符，沿对应的箭头移动到下一状态。', actions: ['ready','transition','accept','reject'] },
}

export function isSceneKind(value: string): value is SceneKind {
  return Object.hasOwn(sceneCatalog, value)
}
