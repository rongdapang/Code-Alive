import { computed, onScopeDispose, ref, shallowRef, watch, type Ref } from 'vue'
import type { ExecutionTrace, TraceEvent } from '../execution/types'
export function usePlayback(
  initialSpeed = 1,
  breakpoints?: Ref<Set<number>>,
  selectSteps?: (events: TraceEvent[]) => number[] | undefined,
) {
  const trace = shallowRef<ExecutionTrace | null>(null)
  const index = ref(0)
  const playing = ref(false)
  const playbackMode = ref<'teaching'|'debug'>('teaching')
  const speed = ref(initialSpeed)
  const events = computed(() => trace.value?.events ?? [])
  const keySteps = computed(() => selectSteps?.(events.value) ?? [])
  const frame = computed(() => events.value[index.value])
  const max = computed(() => Math.max(events.value.length - 1, 0))
  const progress = computed(() => max.value ? index.value / max.value : 0)
  let timer: ReturnType<typeof setTimeout> | undefined
  function pause() { playing.value = false; clearTimeout(timer) }
  function position(value: number) { index.value = Math.max(0, Math.min(Math.round(value), max.value)) }
  function seek(value: number) { pause(); position(value) }
  function stepTarget(delta: number) {
    const steps = playbackMode.value === 'teaching' ? keySteps.value : []
    if (!steps.length) return index.value + delta
    if (delta > 0) return steps.find(step => step > index.value) ?? max.value
    for (let i = steps.length - 1; i >= 0; i--) {
      if (steps[i] < index.value) return steps[i]
    }
    return 0
  }
  function next(delta = 1) { seek(stepTarget(delta)) }
  function tick() {
    clearTimeout(timer)
    if (!playing.value) return
    timer = setTimeout(() => {
      const next = stepTarget(1)
      const breakpoint = breakpoints?.value.size
        ? events.value.slice(index.value + 1, next + 1).findIndex(event =>
          event.type === 'line_before' && breakpoints.value.has(event.line))
        : -1
      position(breakpoint >= 0 ? index.value + breakpoint + 1 : next)
      if (breakpoint >= 0 || index.value >= max.value) pause()
      else tick()
    }, 490 / speed.value)
  }
  function play(restart = false) {
    if (max.value === 0) return
    if (restart || index.value >= max.value) position(0)
    playing.value = true
    tick()
  }
  function controls() { playing.value ? pause() : play() }
  function load(value: ExecutionTrace | null, cursor = 0) {
    pause()
    trace.value = value
    position(cursor)
  }
  watch(speed, tick)
  watch(playbackMode, pause, {flush:'sync'})
  onScopeDispose(pause)
  return { trace, events, index, frame, max, progress, playing, speed, seek, next, play, pause, controls, load, playbackMode }
}

