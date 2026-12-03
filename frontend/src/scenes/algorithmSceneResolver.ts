import type { ExecutionTrace, TraceEvent } from '../execution/types'
import { readQueenStep } from '../visualization/queens'
import { idOf } from '../visualization/state'
import { extractSemanticEvents, recordedFrame } from './semanticEventExtractor'
import { isSceneKind } from './sceneCatalog'
import { checkedBoard, nums, unpack } from './traceValues'
import type { Lesson, SceneConfig } from './types'
import { analyzeScene } from '../composition/analyzeScene'
import { composeLesson } from '../composition/composeLesson'
import { staircaseEvents } from './staircaseTrace'

function guess(raw: TraceEvent[], analysis: ExecutionTrace['analysis']): Lesson['suggestion'] {
  if (!analysis?.loops || !analysis.comparisons) return
  const terminal = raw.at(-1)
  if (!terminal) return
  const numeric = Object.entries(terminal.state.globals).filter(([, value]) => {
    const id = idOf(value)
    const object = terminal.state.objects[id ?? '']
    return object?.type === 'list' && object.items?.length && !object.truncated
      && object.items.every(item => typeof item.value === 'number')
  })
  for (const [variable, value] of numeric) {
    const array = nums(unpack(terminal.state, value))
    const id = idOf(value)
    if (array.length >= 2 && array.every((n,i) => i === 0 || array[i-1] <= n)
      && analysis.subscriptWrites && raw.some(e => e.type === 'swap' && e.detail?.objectId === id)
      && raw.some(e => e.type === 'comparison' && e.detail?.objectId === id)) {
      return { kind:'sorting', variable, reason:'执行中观测到同一数列的比较和交换，最终数列按升序排列。' }
    }
    if (analysis.recursion && array.length >= 4 && array.length <= 16 && array.every(n => Number.isInteger(n) && n < array.length)
      && checkedBoard(array, array.length) && raw.some(e => e.type === 'function_call')) {
      return { kind:'queens', variable, dimension:array.length, reason:'递归程序产生了满足列和斜线约束的排列。请确认它表示皇后位置，并映射搜索变量。' }
    }
  }
}

export function resolveLesson(raw: TraceEvent[], config: SceneConfig & { series?: string }, analysis?: ExecutionTrace['analysis']): Lesson {
  if (config.view === 'custom') {
    const composition=composeLesson(raw,config.sceneSchema,'custom')
    return {composition,events:composition.events}
  }
  let preferred:Lesson|undefined
  if (config.view === 'linked' || config.view === 'tree') {
    const events = extractSemanticEvents(raw, 'references', { ...config, referenceVariant:config.view })
    preferred={kind:'references',origin:'configured',events}
  }
  if (isSceneKind(config.view)) {
    let events=extractSemanticEvents(raw,config.view,config)
    if (!events.length && config.view==='sorting' && config.preferred) {
      const observed=guess(raw,analysis)
      if (observed?.kind==='sorting') events=extractSemanticEvents(raw,'sorting',{...config,series:observed.variable})
    }
    preferred = {
      kind:config.view,
      origin:config.queenMapping?.positions || config.series ? 'confirmed' : 'configured',
      events,
    }
  }
  if (preferred && (preferred.events.length || !config.preferred || !raw.length)) return preferred
  if (!preferred && !config.preferred && config.view !== 'auto') return { events:[] }
  const actual=resolveFromEvidence(raw,config,analysis)
  return preferred?{...actual,notice:'当前运行未采集到建议场景所需的事件，已按本次轨迹选择视图。'}:actual
}

function resolveFromEvidence(raw:TraceEvent[],config:SceneConfig,analysis:ExecutionTrace['analysis']):Lesson {
  for (const event of raw) {
    if (!event?.state?.globals) continue
    const first = readQueenStep(event) ? 'queens' : recordedFrame(event)?.kind
    if (first && first!=='composition') return { kind:first, origin:'recorded', events:extractSemanticEvents(raw, first, config) }
  }
  if (raw.some(event=>event.type==='recurrence')) {
    const events=staircaseEvents(raw,/爬楼|台阶|楼梯|stairs/i.test(config.problem??'')?'memo':'infer')
    if (events.length) return {kind:'stairs',origin:'recorded',events}
  }
  const suggestion=guess(raw,analysis)
  const schema=config.recordedAuto??analyzeScene(raw,analysis,config.problem)
  if (!schema) return {events:[],suggestion}
  const composition=composeLesson(raw,schema,'auto')
  return {composition,events:composition.events,suggestion}
}

export function semanticPosition(events: Lesson['events'], rawIndex: number) {
  let low = 0
  let high = events.length
  while (low < high) {
    const middle = (low + high) >>> 1
    if (events[middle].anchor <= rawIndex) low = middle + 1
    else high = middle
  }
  return low - 1
}
