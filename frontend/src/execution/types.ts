export type EventType =
  | 'program_start' | 'line_before' | 'line_after' | 'assignment'
  | 'variable_create' | 'variable_update' | 'list_update' | 'comparison'
  | 'swap' | 'access' | 'recurrence' | 'function_call' | 'function_return'
  | 'exception' | 'stdout' | 'input' | 'program_end'

export type TraceValue = null | boolean | number | string | { ref: string } | { type: string; display: string }

export interface TraceItem {
  id: string
  key?: TraceValue
  value: TraceValue
}

export interface TraceObject {
  id: string
  type: string
  items?: TraceItem[]
  attrs?: Record<string, TraceValue>
  truncated?: boolean
}

export interface TraceFrame {
  id: string
  name: string
  line: number
  locals: Record<string, TraceValue>
}

export interface TraceState {
  globals: Record<string, TraceValue>
  frames: TraceFrame[]
  objects: Record<string, TraceObject>
  stdout: string
}

export interface TraceDetail {
  name?: string
  message?: string
  objectId?: string
  indices?: number[]
  value?: TraceValue
  key?: TraceValue
  observed?: boolean
  operator?: string
  before?: TraceValue
  after?: TraceValue
  beforeStep?: number
  operandSteps?: number[]
  printOperand?: boolean
}

export interface TraceEvent {
  step: number
  line: number
  file: '<code-alive>'
  type: EventType
  scope: string
  frameId?: string
  state: TraceState
  detail?: TraceDetail
  description: string
}

export type ExecutionStatus = 'success' | 'error' | 'stopped' | 'timeout' | 'running'

export interface ExecutionError {
  hint?: string
  type: string
  message: string
  line: number
}

export interface SourceAnalysis {
  loops: boolean
  comparisons: boolean
  subscriptWrites: boolean
  recursion: boolean
  moduloCollections?: string[]
}

export interface ExecutionTrace {
  version: 1
  analysis?: SourceAnalysis
  events: TraceEvent[]
  stdout: string
  status: ExecutionStatus
  error?: ExecutionError
}

export interface ExecutionSession {
  promise: Promise<ExecutionTrace>
  stop: () => void
}

export interface ExecutionAdapter {
  language: string
  start: (source: string, input: string, onProgress?: (trace: ExecutionTrace) => void) => ExecutionSession
}

export interface ExecutionRequest {
  source: string
  input: string
  runtimeOrigin?: string
}

export type WorkerResponse =
  | { type: 'ready' }
  | { type: 'batch'; events: TraceEvent[] }
  | { type: 'done'; status: 'success' | 'error'; stdout: string; error?: ExecutionError; analysis?: SourceAnalysis }
  | { type: 'failure'; error: ExecutionError }
