import { hierarchy, tree } from 'd3'
import type { TraceObject, TraceState, TraceValue } from '../execution/types'
import { idOf, valueText } from './state'
interface Node { id: string; label: string; note?: string; x: number; y: number }
interface Edge { from: string; to: string; label?: string; directed?: boolean }
interface Diagram { nodes: Node[]; edges: Edge[]; width: number; height: number }
const isNull = (value: TraceValue) => value === null
export function diagram(mode: string, root: TraceObject, state: TraceState, attributes: string[], directed: boolean): Diagram | null {
  const nodes: Node[] = [], edges: Edge[] = []
  const objects = state.objects
  const labelOf = (object: TraceObject) => valueText(object.attrs?.value ?? object.attrs?.val ?? object.attrs?.data ?? object.attrs?.key ?? { type: object.type, display: object.type })
  if (mode === 'tree' || mode === 'linked') {
    if (!root.attrs || !attributes.some(key => key in root.attrs!)) return null
    type Branch = { object: TraceObject; children: Branch[] }
    const visited = new Set<string>()
    function visit(object: TraceObject): Branch {
      visited.add(object.id)
      const children: Branch[] = []
      for (const key of attributes) {
        const target = idOf(object.attrs?.[key])
        if (!target || !objects[target] || visited.size >= 32) continue
        edges.push({ from: object.id, to: target, label: key, directed: true })
        if (!visited.has(target)) children.push(visit(objects[target]))
      }
      return { object, children }
    }
    const branch = hierarchy(visit(root))
    if (mode === 'linked') {
      const descendants = branch.descendants()
      descendants.forEach(({ data }, i) => nodes.push({ id: data.object.id, label: labelOf(data.object), x: 68 + (i % 6) * 104, y: 62 + Math.floor(i / 6) * 100 }))
      return { nodes, edges, width: Math.max(240, Math.min(6, descendants.length) * 104 + 40), height: Math.max(155, Math.ceil(descendants.length / 6) * 100 + 34) }
    }
    const height = Math.max(184, branch.height * 76 + 110)
    const width = Math.max(320, branch.leaves().length * 99 + 90)
    for (const point of tree<Branch>().size([width - 104, height - 105])(branch).descendants()) {
      nodes.push({ id: point.data.object.id, label: labelOf(point.data.object), x: 52 + point.x, y: 52 + point.y })
    }
    return { nodes, edges, width, height }
  }
  if (mode === 'graph') {
    if (root.type !== 'dict' || !root.items) return null
    const seenNodes = new Set<string>()
    const seenEdges = new Set<string>()
    for (const item of root.items) {
      const source = valueText(item.key)
      const ref = idOf(item.value)
      const neighbors = ref && objects[ref]?.items
      if (!neighbors) return null
      seenNodes.add(source)
      for (const neighbor of neighbors) {
        let target = neighbor.key ?? neighbor.value
        let weight = neighbor.key === undefined ? undefined : valueText(neighbor.value)
        const pair = idOf(neighbor.value)
        const tuple = pair ? objects[pair] : undefined
        if (neighbor.key === undefined && tuple?.type === 'tuple' && tuple.items?.length === 2) {
          target = tuple.items[0].value
          weight = valueText(tuple.items[1].value)
        }
        if (idOf(target) || isNull(target)) continue
        const key = valueText(target)
        seenNodes.add(key)
        const signature = JSON.stringify(directed ? [source, key] : [source, key].sort())
        if (!seenEdges.has(signature)) edges.push({ from: source, to: key, label: weight, directed })
        seenEdges.add(signature)
      }
    }
    const size = Math.min(34, seenNodes.size)
    const width = size > 13 ? 625 : 390
    const height = size > 13 ? 475 : 310
    Array.from(seenNodes).slice(0, size).forEach((key, i) => {
      const angle = (i / size - .25) * 2 * Math.PI
      nodes.push({ id: key, label: key, x: width / 2 + (width / 2 - 63) * Math.cos(angle), y: height / 2 + (height / 2 - 52) * Math.sin(angle) })
    })
    return { nodes, edges, width, height }
  }
  const queue = [root.id]
  const queued = new Set(queue)
  for (let i = 0; i < queue.length && i < 24; i++) {
    const object = objects[queue[i]]
    if (!object) continue
    const refs: [string, TraceValue][] = [
      ...Object.entries(object.attrs ?? {}),
      ...(object.items ?? []).map((item, index): [string, TraceValue] => [item.key === undefined ? String(index) : valueText(item.key), item.value]),
    ]
    nodes.push({ id: object.id, label: object.type, note: object.id, x: 76 + (i % 4) * 136, y: 55 + Math.floor(i / 4) * 90 })
    for (const [label, value] of refs) {
      const target = idOf(value)
      if (!target || !objects[target]) continue
      edges.push({ from: object.id, to: target, label, directed: true })
      if (!queued.has(target) && queue.length < 24) { queued.add(target); queue.push(target) }
    }
  }
  return { nodes, edges, width: Math.max(250, Math.min(4, nodes.length) * 136 + 24), height: Math.max(120, Math.ceil(nodes.length / 4) * 90 + 22) }
}

