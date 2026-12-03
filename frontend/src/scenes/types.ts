import type { TraceEvent, TraceItem } from '../execution/types'
import type { QueenStep } from '../visualization/queens'
import type { ComposedAction, CompositionLesson } from '../composition/composeLesson'

export type SceneKind = 'queens' | 'sorting' | 'binary' | 'puzzle' | 'maze' | 'weighted' | 'hanoi' | 'tour' | 'knapsack' | 'stairs' | 'match' | 'references' | 'automaton'
export type SceneValue = null | boolean | number | string | SceneValue[] | { [key: string]: SceneValue }
export type SceneData = { [key: string]: SceneValue }

export interface QueenMapping {
  positions: string
  size: string
  dimension: number
  row: string
  candidate: string
  check: string
  empty: 'negative' | 'none' | 'zero'
  oneBased: boolean
}

export interface SceneConfig {
  view: string
  preferred?: boolean
  queenMapping?: QueenMapping
  sceneSchema?: unknown
  recordedAuto?: unknown
  problem?: string
}

export interface SceneFrame {
  kind: SceneKind | 'composition'
  action: string
  data: SceneData
  queen?: QueenStep
  items?: TraceItem[]
  composition?: ComposedAction[]
  reference?: { id: string; variant: 'tree' | 'linked'; selected?: string }
}

export interface SemanticEvent {
  anchor: number
  start: number
  end: number
  rawStep: number
  line: number
  frame: SceneFrame
}

export interface Lesson {
  kind?: SceneKind
  origin?: 'configured' | 'recorded' | 'confirmed'
  notice?: string
  suggestion?: { kind: SceneKind; reason: string; variable?: string; dimension?: number }
  composition?: CompositionLesson
  events: SemanticEvent[]
}

export interface SceneProps {
  semantic: SemanticEvent
  timeline: SemanticEvent[]
  semanticIndex: number
  raw?: TraceEvent
  reduced?: boolean
  animated?: boolean
}
