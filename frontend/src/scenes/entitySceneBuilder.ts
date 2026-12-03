import type { SemanticEvent } from './types'
import { list, matrix, nums, record, symbol } from './traceValues'

export function stateSummary(event?: SemanticEvent) {
  if (!event) return '尚无已记录的场景状态'
  const {frame} = event
  const {data} = frame
  if (frame.queen) return frame.queen.queens.filter(col=>col>=0).length+' 枚皇后'
  switch (frame.kind) {
    case 'binary': return '区间 '+String(data.left)+' 至 '+String(data.right)
    case 'sorting': return nums(data.values).join(' · ')
    case 'puzzle': return nums(data.board).map(n=>n || '空').join(' · ')
    case 'maze': return list(data.visited).length+' 个已访问格'
    case 'weighted': return list(data.confirmed).length+' 个已确认节点'
    case 'hanoi': return matrix(data.pegs).map(peg=>'['+peg.join(', ')+']').join(' → ')
    case 'tour': return '当前路线 '+list(data.path).join(' → ')
    case 'knapsack': return list(data.selected).length+' 件已回溯确认'
    case 'stairs': return '位置 '+String(data.level)+' 的记录值为 '+String(record(data.counts)?.[String(data.level)]??'待计算')
    case 'match': return '模式偏移 '+String(data.offset ?? 0)
    case 'automaton': return '状态 '+String(data.state)
    case 'references': return data.nodes+' 个观测节点'
  }
}

function entityValue(event: SemanticEvent, id: string) {
  const {frame} = event
  const [kind, primary, secondary] = id.split(':')
  const position = Number(primary)
  switch (kind) {
    case 'queen': return frame.queen?.queens[position] === Number(secondary) ? id : undefined
    case 'item': {
      const index = frame.items?.findIndex(item=>item.id===primary) ?? -1
      return index>=0 ? [index, frame.items?.[index].value] : undefined
    }
    case 'disk': {
      const pegs = matrix(frame.data.pegs)
      const peg = pegs.findIndex(group=>group.includes(position))
      return peg>=0 ? [peg,pegs[peg].indexOf(position)] : undefined
    }
    case 'tile': return nums(frame.data.board).indexOf(position)
    case 'node': {
      if (frame.kind === 'references') {
        const nodes = JSON.parse(String(frame.data.signature)) as [string,(string|null)[]][]
        const node = nodes.find(entry=>entry[0]===primary)
        return node ? [node[1], nodes.filter(entry=>entry[1].includes(primary)).map(entry=>entry[0]), frame.reference?.selected===primary] : undefined
      }
      return [symbol(frame.data.current??frame.data.state)===primary,
        list(frame.data.confirmed).some(value=>symbol(value)===primary),
        record(frame.data.distances)?.[primary], list(frame.data.path).some(value=>symbol(value)===primary)]
    }
    case 'cell': {
      const key='['+primary+','+secondary+']'
      return [JSON.stringify(frame.data.current)===key,...['visited','frontier','path'].map(field=>
        list(frame.data[field]).some(point=>JSON.stringify(point)===key))]
    }
    case 'bag': return matrix(frame.data.items)[position] ? [matrix(frame.data.items)[position], list(frame.data.selected).includes(position)] : undefined
    case 'stair': return position<=Number(frame.data.extent) && position>=0 ? record(frame.data.counts)?.[String(position)] ?? '待计算' : undefined
    case 'char': return primary==='text'
      ? [Array.from(symbol(frame.data.text))[Number(secondary)], frame.data.i===Number(secondary)]
      : [Array.from(symbol(frame.data.pattern))[Number(secondary)], frame.data.offset, frame.data.j===Number(secondary)]
  }
}

export function entityHistory(timeline: SemanticEvent[], end: number, id: string) {
  let created: SemanticEvent | undefined
  let updated: SemanticEvent | undefined
  let last: string | undefined
  for (const entry of timeline.slice(0,end+1)) {
    const value = entityValue(entry,id)
    if (value === undefined && !created) continue
    const current = value===undefined ? 'absent' : JSON.stringify(value)
    created ??= entry
    if (current!==last) updated=entry
    last=current
  }
  return { created, updated }
}
