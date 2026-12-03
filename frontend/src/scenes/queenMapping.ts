import type { TraceEvent } from '../execution/types'
import { checkedBoard, list, number, unpack, variable } from './traceValues'
import type { QueenMapping, SceneFrame } from './types'

export function mappedQueens(
  event: TraceEvent, options: QueenMapping, previous?: SceneFrame,
): SceneFrame | undefined {
  if (!options.positions) return
  const measuredSize = options.size ? variable(event, options.size) : options.dimension
  const size = typeof measuredSize === 'number' ? measuredSize : 0
  if (!Number.isInteger(size) || size < 1 || size > 16) return
  const raw = unpack(event.state, variable(event, options.positions))
  if (!Array.isArray(raw) || raw.length > size) return
  const empty = options.empty === 'none' ? null : options.empty === 'zero' ? 0 : -1
  const base = options.oneBased ? 1 : 0
  const queens = list(raw).map(col => col === empty ? -1 : number(col, NaN) - base)
  if (queens.some(col => !Number.isInteger(col) || col < -1 || col >= size)) return
  const row = number(unpack(event.state, variable(event, options.row)), base - 1) - base
  const col = number(unpack(event.state, variable(event, options.candidate)), base - 1) - base
  const candidate = Number.isInteger(row) && Number.isInteger(col) && row >= 0 && row < size && col >= 0 && col < size

  let phase: NonNullable<SceneFrame['queen']>['phase'] = 'ready'
  let targetRow = candidate ? row : -1
  let targetCol = candidate ? col : -1
  if (event.type === 'function_return' && options.check && event.scope === options.check && candidate) {
    if (event.detail?.value === false) {
      if ((queens[row] ?? -1) >= 0 && queens[row] !== col) phase = 'row'
      else if (queens.some((placed, i) => i !== row && placed === col)) phase = 'column'
      else if (queens.some((placed, i) => i !== row && placed >= 0 && Math.abs(placed - col) === Math.abs(i - row))) phase = 'diagonal'
      else phase = 'blocked'
    } else if (event.detail?.value === true) phase = 'checked'
  } else if (previous?.queen) {
    const before = previous.queen.queens
    const changed = Array.from({length:size}, (_, i) => i).filter(i => (queens[i] ?? -1) !== (before[i] ?? -1))
    if (changed.length === 1) {
      targetRow = changed[0]
      targetCol = queens[targetRow] ?? -1
      phase = targetCol >= 0 ? 'place' : 'backtrack'
      if (targetCol < 0) targetCol = before[targetRow]
    } else if (changed.length > 1) phase = 'update'
    else if (candidate && (row !== previous.queen.row || col !== previous.queen.col)) phase = 'try'
    else if (event.type === 'program_end' && checkedBoard(queens, size)) phase = 'solved'
    else return
  }
  return {
    kind: 'queens', action: phase, data: { mapped: true },
    queen: { id: 'mapped-' + event.step, size, phase, row: targetRow, col: targetCol, queens },
  }
}
