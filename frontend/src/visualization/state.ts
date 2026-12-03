import type { TraceEvent, TraceObject, TraceState, TraceValue } from '../execution/types'
export function idOf(value?: TraceValue) {
  return value != null && typeof value === 'object' && 'ref' in value ? value.ref : undefined
}
export function valueText(value?: TraceValue): string {
  if (value === undefined) return '—'
  if (value === null) return 'None'
  if (typeof value === 'string') return JSON.stringify(value)
  if (typeof value === 'boolean') return value ? 'True' : 'False'
  if (typeof value === 'number') return String(value)
  return 'ref' in value ? '↪ ' + value.ref : value.display
}
export function typeText(value: TraceValue, state: TraceState) {
  const id = idOf(value)
  return id ? (state.objects[id]?.type ?? 'object') :
    value === null ? 'NoneType' : typeof value === 'string' ? 'str' :
    typeof value === 'boolean' ? 'bool' : typeof value === 'number' ?
    Number.isInteger(value) ? 'number · 整数值' : 'number · 小数值' : (value as { type: string }).type
}
export function bindings(state?: TraceState) {
  if (!state) return []
  const local = state.frames.at(-1)
  const module = Object.entries(state.globals).map(([name, value]) => ({ key: 'global:' + name, name, value, scope: '全局' }))
  const rows = local && local.name !== '<module>' ?
    Object.entries(local.locals).map(([name, value]) => ({ key: local.id + ':' + name, name, value, scope: local.name })) : []
  return [...rows, ...module]
}
export function inferView(value: TraceValue | undefined, object?: TraceObject, state?: TraceState) {
  if (!object) return typeof value === 'string' ? 'string' : 'generic'
  if (object.type === 'deque') return 'queue'
  if (object.items?.length && object.type === 'list') {
    if (state && object.items.every(item => {
      const id = idOf(item.value)
      return id && ['list', 'tuple'].includes(state.objects[id]?.type)
    })) return 'matrix'
    if (object.items.every(item => typeof item.value === 'number')) return 'array'
    return 'cells'
  }
  if (object.attrs && ('left' in object.attrs || 'right' in object.attrs)) return 'tree'
  if (object.attrs && 'next' in object.attrs) return 'linked'
  return 'generic'
}
export function faultHint(type: string) {
  const hints: Record<string, string> = {
    SyntaxError: '检查括号、引号、冒号及相邻行的语法。',
    IndentationError: '检查该行和上方代码块的缩进层级。',
    IndexError: '检查下标与实际长度。正下标的有效范围为 0 到 len(序列) − 1。',
    EOFError: '补充测试输入。每次 input() 读取一行。',
    NameError: '检查变量拼写，并确保变量在使用前已经创建。',
    TypeError: '检查运算符、参数和数据类型。',
    KeyError: '确认键存在，或考虑使用字典的 get 方法。',
    ZeroDivisionError: '确认除数非零，或在计算前处理零值。',
    TimeoutError: '缩短测试输入或收紧循环的结束条件。',
  }
  return hints[type] || '先回看异常前一步，再根据提示检查这一行。'
}
export function observedCounts(events: TraceEvent[]) {
  return {
    lines: events.filter(event => event.type === 'line_before').length,
    comparisons: events.filter(event => event.type === 'comparison' && event.detail?.observed !== false).length,
    swaps: events.filter(event => event.type === 'swap' && event.detail?.observed !== false).length,
    calls: events.filter(event => event.type === 'function_call' && event.scope !== '<module>').length,
    updates: events.filter(event => event.type === 'list_update').length,
  }
}

