import type { TraceEvent, TraceState, TraceValue } from '../execution/types'
import { idOf } from '../visualization/state'
import type { SceneData, SceneValue } from './types'

export function variable(event: TraceEvent, name: string): TraceValue | undefined {
  if (!name) return
  for (let i = event.state.frames.length - 1; i >= 0; i--) {
    const scope = event.state.frames[i].locals
    if (Object.hasOwn(scope, name)) return scope[name]
  }
  if (Object.hasOwn(event.state.globals, name)) return event.state.globals[name]
}

export function unpack(state: TraceState, value: TraceValue | undefined, seen = new Set<string>()): SceneValue | undefined {
  if (value === undefined) return
  if (value === null || typeof value !== 'object') return value
  const id = idOf(value)
  if (!id || seen.has(id) || seen.size >= 7) return
  const object = state.objects[id]
  if (!object?.items || object.truncated) return
  const branch = new Set(seen).add(id)
  if (object.type === 'dict') {
    const result: SceneData = Object.create(null)
    for (const entry of object.items) {
      const key = entry.key
      const child = unpack(state, entry.value, branch)
      if ((typeof key !== 'string' && typeof key !== 'number') || child === undefined) return
      result[String(key)] = child
    }
    return result
  }
  if (!['list', 'tuple', 'set', 'frozenset', 'deque'].includes(object.type)) return
  const parts = object.items.map(item => unpack(state, item.value, branch))
  return parts.every(item => item !== undefined) ? parts as SceneValue[] : undefined
}

export function record(value: SceneValue | undefined): SceneData | undefined {
  return value != null && typeof value === 'object' && !Array.isArray(value) ? value : undefined
}

export function number(value: SceneValue | undefined, fallback = -1) {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

export function symbol(value: SceneValue | undefined, fallback = '') {
  return typeof value === 'string' ? value : typeof value === 'number' ? String(value) : fallback
}

export function list(value: SceneValue | undefined): SceneValue[] {
  return Array.isArray(value) ? value : []
}

export function nums(value: SceneValue | undefined): number[] {
  return Array.isArray(value) && value.every(item => typeof item === 'number' && Number.isFinite(item)) ? value as number[] : []
}

export function matrix(value: SceneValue | undefined): SceneValue[][] {
  return Array.isArray(value) && value.every(row => Array.isArray(row)) ? value as SceneValue[][] : []
}

export function coordinate(value: SceneValue | undefined): [number, number] | undefined {
  const point = nums(value)
  if (point.length === 2 && point.every(Number.isInteger)) return [point[0], point[1]]
}

export function checkedBoard(queens: number[], size: number) {
  return queens.length === size && queens.every(col => col >= 0) &&
    new Set(queens).size === size &&
    new Set(queens.map((col, row) => row - col)).size === size &&
    new Set(queens.map((col, row) => row + col)).size === size
}
