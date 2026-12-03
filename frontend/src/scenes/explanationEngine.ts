import type { SemanticEvent } from './types'

const actionNames: Record<string,string> = {
  ready:'初始化', try:'尝试落点', row:'同行冲突', column:'同列冲突', diagonal:'斜线冲突', blocked:'拒绝候选',
  checked:'检测通过', place:'落子', backtrack:'回溯', solved:'找到一个解', exhausted:'搜索完毕',
  compare:'比较', swap:'交换', insert:'插入或写入', pivot:'选定枢轴', partition:'完成分区', merge:'合并',
  settle:'确定有序位置', done:'结束', narrow:'缩小区间', found:'找到结果', missing:'搜索结束',
  expand:'展开状态', candidate:'发现候选', path:'沿解移动', visit:'访问', enqueue:'加入待访问区',
  relax:'放松边或更新代价', task:'递归搬运任务', move:'移动圆盘', tour:'回到起点', prune:'剪枝',
  best:'更新当前最优解', update:'更新状态', choose:'确认选择', skip:'确认跳过', prefix:'构建前缀表',
  match:'字符匹配', mismatch:'字符不同', shift:'右移模式串', create:'创建可见节点',
  rotate:'旋转子树', link:'更新引用', remove:'节点离开已观测范围', transition:'状态转移', accept:'接受', reject:'拒绝', limit:'达到演示上限',
  select:'选中', unlink:'断开连接', split:'拆分', transfer:'资源一增一减',
  snapshot:'最后快照',
  'count-step':'计算这一级',
}
export function actionLabel(action: string) { return actionNames[action] ?? '已观测事件' }

export function explain(event: SemanticEvent) {
  const {data,kind,action} = event.frame
  if (typeof data.why==='string' && data.why) return data.why
  if (kind==='sorting' && data.verifiedMutation) return '这一步记录了序列的真实写入。'
  if (kind==='references') {
    if (action==='visit') return '正在跟踪的引用现在指向这个节点。'
    if (action==='link') return '观察到节点引用发生变化。连线指向本步快照中的实际目标。'
    return '节点来自当前执行快照，连线来自真实对象引用。'
  }
  if (kind==='queens') return '棋盘对应当前记录的搜寻位置和皇后摆法。'
  if (kind==='stairs') {
    if (action==='ready') return '此时表中已经写入这些初始值，后续会沿实际读取和写入继续计算。'
    if (action==='count-step') return data.physical
      ? '每条箭头对应程序实际读取的来源。本级把这些来源记录的方法数相加。'
      : '每条箭头对应实际读取的值，连线汇入程序写入的位置。'
    return data.physical?'程序已经输出终点的方法数。':'这是代码实际打印的递推结果。'
  }
  return '当前场景来自程序记录的 '+actionLabel(action)+'。'
}
