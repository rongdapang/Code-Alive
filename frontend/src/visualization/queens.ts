import type { TraceEvent, TraceValue } from '../execution/types'
import { idOf } from './state'

export const queenPhases = ['ready', 'try', 'column', 'diagonal', 'place', 'backtrack', 'solved', 'exhausted'] as const
type QueenPhase = typeof queenPhases[number]

export interface QueenStep {
  id: string
  size: number
  phase: QueenPhase | 'blocked' | 'checked' | 'update' | 'row'
  row: number
  col: number
  queens: number[]
}

function integer(value: TraceValue | undefined, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max
}

export function readQueenStep(event?: TraceEvent): QueenStep | undefined {
  if (!event) return
  const { globals, objects } = event.state
  const size = globals.size
  const id = idOf(globals.queen_step)
  if (!id || !integer(size, 1, 8)) return

  const marker = objects[id]
  if (marker?.type !== 'tuple' || marker.items?.length !== 4) return
  const [phase, row, col, positions] = marker.items.map(item => item.value)
  if (typeof phase !== 'string' || !queenPhases.includes(phase as QueenPhase)) return
  if (!integer(row, 0, size) || !integer(col, -1, size - 1)) return

  const board = objects[idOf(positions) ?? '']
  if (board?.type !== 'list' || !board.items || board.truncated) return
  const queens = board.items.map(item => item.value)
  if (queens.length > size || !queens.every(value => integer(value, 0, size - 1))) return

  if (phase === 'ready' || phase === 'exhausted') {
    if (row !== 0 || col !== -1 || queens.length !== 0) return
  } else if (phase === 'solved') {
    if (row !== size || col !== -1 || queens.length !== size) return
  } else {
    if (row >= size || col < 0) return
    if (phase === 'place' ? queens.length !== row + 1 || queens[row] !== col : queens.length !== row) return
  }
  return { id, size, phase: phase as QueenPhase, row, col, queens }
}

export function queenKeySteps(events: TraceEvent[]): number[] {
  const indexes: number[] = []
  let lastId: string | undefined
  events.forEach((event, index) => {
    const id = idOf(event.state.globals.queen_step)
    if (!id || id === lastId) return
    lastId = id
    if (readQueenStep(event)) indexes.push(index)
  })
  return indexes
}

export function conflictsFor(step: QueenStep): { row: number; col: number }[] {
  if (step.phase !== 'column' && step.phase !== 'diagonal') return []
  return step.queens.flatMap((col, row) => {
    const hits = step.phase === 'column' ? col === step.col : Math.abs(col - step.col) === step.row - row
    return hits ? [{ row, col }] : []
  })
}

export function queenSquare(row: number, col: number) {
  return String.fromCharCode(65 + col) + (row + 1)
}
