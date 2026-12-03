import type { TraceEvent } from '../execution/types'
import { idOf } from '../visualization/state'
import { readQueenStep } from '../visualization/queens'
import { mappedQueens } from './queenMapping'
import { isSceneKind, sceneCatalog } from './sceneCatalog'
import { staircaseEvents } from './staircaseTrace'
import { checkedBoard, coordinate, list, matrix, number, nums, record, unpack } from './traceValues'
import type { SceneData, SceneFrame, SceneKind, SemanticEvent, SceneConfig } from './types'

function valid(kind: SceneKind, data: SceneData, action: string) {
  switch (kind) {
    case 'sorting': case 'binary':
      return Array.isArray(data.values) && nums(data.values).length === data.values.length
    case 'puzzle':
      return [data.board, data.goal, data.initial].every(board => {
        const values = nums(board)
        return values.length === 9 && new Set(values).size === 9 && values.every(n => Number.isInteger(n) && n >= 0 && n <= 8)
      }) && number(data.g) >= 0 && number(data.h) >= 0 && number(data.f) === number(data.g)+number(data.h)
    case 'maze': {
      const grid = typeof data.map === 'string' ? data.map.split('\n') : []
      if (!grid.length || grid.length > 20 || !grid[0].length || grid[0].length>20 ||
          !grid.every(row => row.length === grid[0].length && /^[.#SG]+$/.test(row))) return false
      const start = coordinate(data.start), goal = coordinate(data.goal)
      if (!start || !goal || grid[start[0]]?.[start[1]]!=='S' || grid[goal[0]]?.[goal[1]]!=='G') return false
      const path = list(data.path).map(coordinate)
      if (path.some((point,i)=>{
        const prior = path[i-1]
        if (!point || !grid[point[0]]?.[point[1]] || grid[point[0]][point[1]]==='#') return true
        return prior && Math.abs(point[0]-prior[0])+Math.abs(point[1]-prior[1])!==1
      })) return false
      return action!=='found' || (path[0]?.join(',')===start.join(',') && path.at(-1)?.join(',')===goal.join(','))
    }
    case 'weighted': case 'tour':
      return matrix(data.edges).length > 0 && matrix(data.edges).every(edge =>
        edge.length === 3 && edge.slice(0,2).every(node => typeof node === 'string' || typeof node === 'number') && typeof edge[2] === 'number')
    case 'hanoi': {
      const pegs = matrix(data.pegs)
      const all = pegs.flat()
      return pegs.length === 3 && all.length>0&&all.length<=12&&new Set(all).size===all.length
        && pegs.every(peg => peg.length === nums(peg).length && nums(peg).every((disk,i)=>disk>0&&(i===0||number(peg[i-1])>disk)))
    }
    case 'knapsack':
      return Number.isInteger(number(data.capacity)) && number(data.capacity) >= 0 && matrix(data.items).length > 0
        && matrix(data.items).every(item => item.length === 2 && nums(item).length === 2) && matrix(data.table).length > 0
    case 'match':
      return typeof data.text === 'string' && typeof data.pattern === 'string'
    case 'automaton':
      return matrix(data.edges).length > 0 && matrix(data.edges).every(edge => edge.length === 3 && edge.every(value => typeof value === 'string'))
        && typeof data.input === 'string' && typeof data.state === 'string'
    default: return false
  }
}

export function recordedFrame(event: TraceEvent): SceneFrame | undefined {
  const ref = idOf(event.state.globals.scene_event)
  const marker = event.state.objects[ref ?? '']
  if (marker?.type !== 'tuple' || marker.items?.length !== 3) return
  const [kind, action, payload] = marker.items.map(item => item.value)
  if (typeof kind !== 'string' || !isSceneKind(kind) || typeof action !== 'string' || !sceneCatalog[kind].actions.includes(action)) return
  if (kind === 'references') {
    const parts = event.state.objects[idOf(payload) ?? '']?.items
    const read = (key:string) => parts?.find(item=>item.key===key)?.value
    const id = idOf(read('root'))
    const root = event.state.objects[id ?? '']
    const variant = read('variant')
    if (!id || !root?.attrs || (variant !== 'tree' && variant !== 'linked')) return
    const fields = variant==='tree' ? ['left','right'] : ['next','prev']
    if (!fields.some(key=>Object.hasOwn(root.attrs!,key))) return
    const nodes = Object.values(event.state.objects).filter(node=>node.attrs&&fields.some(key=>Object.hasOwn(node.attrs!,key)))
    const signature = JSON.stringify(nodes.map(node=>[node.id,fields.map(key=>idOf(node.attrs?.[key])??null)]))
    return { kind, action, data:{nodes:nodes.length,signature,why:String(read('why')??'')},
      reference:{id,variant,selected:idOf(read('focus'))} }
  }
  const data = record(unpack(event.state, payload))
  if (!data || !valid(kind, data, action)) return
  const payloadObject = event.state.objects[idOf(payload) ?? '']
  const values = payloadObject?.items?.find(item => item.key === 'values')?.value
  const items = event.state.objects[idOf(values) ?? '']?.items
  const ids = nums(data.ids)
  const stableItems = ids.length && ids.length === items?.length && new Set(ids).size === ids.length
    ? items.map((item,i)=>({...item,id:'source-'+ids[i]})) : items
  return { kind, action, data, items: stableItems }
}

function referenceFrame(event: TraceEvent, variant: 'tree' | 'linked', previous?: SceneFrame): SceneFrame | undefined {
  const refs = event.state.objects
  const fields = variant === 'tree' ? ['left','right'] : ['next','prev']
  const nodes = Object.values(refs).filter(obj => obj.attrs && fields.some(key => Object.hasOwn(obj.attrs!, key)))
  if (!nodes.length) return
  const ids = new Set(nodes.map(node => node.id))
  const incoming = new Set(nodes.flatMap(node => fields.map(key => idOf(node.attrs?.[key])).filter(Boolean)))
  const root = nodes.find(node => !incoming.has(node.id)) ?? nodes[0]
  const selected = idOf(event.state.frames.at(-1)?.locals.node) ?? idOf(event.state.globals.current)
  const signature = JSON.stringify(nodes.map(node => [node.id, fields.map(key => idOf(node.attrs?.[key]) ?? null)]))
  const old = previous?.data
  const changed = previous?.data.signature !== signature
  const visible = selected && ids.has(selected) ? selected : undefined
  if (!changed && visible === previous?.reference?.selected) return
  const action = !old ? 'ready' : changed
    ? nodes.length > number(old.nodes) ? 'create' : nodes.length < number(old.nodes) ? 'remove' : 'link'
    : 'visit'
  return { kind:'references', action, data:{nodes:nodes.length, signature}, reference:{id:root.id,variant,selected:visible} }
}

function observedSort(event: TraceEvent, series: string): SceneFrame | undefined {
  const id = idOf(event.state.globals[series])
  const array = event.state.objects[id ?? '']
  if (!array?.items?.length || array.type !== 'list' || !array.items.every(item => typeof item.value === 'number')) return
  if (event.detail?.objectId !== id || !['comparison','swap','list_update'].includes(event.type)) return
  return { kind:'sorting', action:event.type === 'comparison' ? 'compare' : event.type === 'swap' ? 'swap' : 'insert',
    data:{values:array.items.map(item => item.value as number), active:event.detail?.indices ?? [], verifiedMutation:event.type === 'list_update'}, items:array.items }
}

export function extractSemanticEvents(
  raw: TraceEvent[], kind: SceneKind, config: SceneConfig & { series?: string; referenceVariant?: 'tree' | 'linked' },
): SemanticEvent[] {
  if (kind==='stairs') return staircaseEvents(raw,'stairs')
  const result: SemanticEvent[] = []
  let lastObserved: string | undefined
  for (const [index, event] of raw.entries()) {
    if (!event?.state?.globals) continue
    const previous = result.at(-1)?.frame
    let frame: SceneFrame | undefined
    if (kind === 'queens' && config.queenMapping?.positions) {
      if (['line_after','function_return','program_end'].includes(event.type)) frame = mappedQueens(event, config.queenMapping, previous)
    } else if (kind === 'queens') {
      const marker = idOf(event.state.globals.queen_step)
      if (!marker || marker === lastObserved) continue
      lastObserved = marker
      const queen = readQueenStep(event)
      if (queen && (queen.phase !== 'solved' || checkedBoard(queen.queens, queen.size)))
        frame = {kind, action:queen.phase, data:{}, queen}
    } else if (kind === 'references' && config.referenceVariant) {
      if (['line_after','function_return'].includes(event.type)) frame = referenceFrame(event, config.referenceVariant, previous)
    } else if (kind === 'sorting' && config.series) {
      frame = observedSort(event, config.series)
    } else {
      const marker = idOf(event.state.globals.scene_event)
      if (!marker || marker === lastObserved) continue
      lastObserved = marker
      frame = recordedFrame(event)
    }
    if (!frame || frame.kind !== kind) continue
    if (frame.kind==='hanoi' && frame.action==='move') {
      const from = matrix(previous?.data.pegs)
      const to = matrix(frame.data.pegs)
      const disk = number(frame.data.disk)
      const origin = from.findIndex(peg=>peg.includes(disk))
      const target = to.findIndex(peg=>peg.includes(disk))
      if (origin<0 || target<0 || origin===target || from[origin].at(-1)!==disk || to[target].at(-1)!==disk ||
          to.some((peg,i)=>JSON.stringify(peg)!==JSON.stringify(i===origin?from[i].slice(0,-1):i===target?[...from[i],disk]:from[i]))) continue
    }
    const prior = result.at(-1)
    result.push({
      anchor:index, start:prior ? prior.anchor+1 : 0, end:index, rawStep:event.step,
      line: event.scope==='show' ? event.state.frames.at(-2)?.line ?? event.line : event.line, frame,
    })
  }
  return result
}
