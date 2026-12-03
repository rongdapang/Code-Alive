<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { gsap } from 'gsap'
import type { TraceItem } from '../execution/types'
import { valueText } from '../visualization/state'
const props = defineProps<{ items: TraceItem[]; mode: string; active?: number[]; settled?: number[]; pivot?: number; action?: string; reduced?: boolean; selected?: string; animated?: boolean; compact?: boolean }>()
defineEmits<{ select: [TraceItem, number] }>()
const list = ref<HTMLElement>()
const bars = computed(() => props.mode === 'array' && props.items.length > 0 && props.items.every(item => typeof item.value === 'number'))
const range = computed(() => {
  const values = props.items.map(item => typeof item.value === 'number' ? item.value : 0)
  const scale = Math.max(...values.map(Math.abs),1)
  const high = Math.max(...values, 0)/scale, low = Math.min(...values, 0)/scale
  return { zero: high / (high - low || 1) * 100, span: high-low || 1, scale }
})
function barStyle(value: number) {
  const { zero, span, scale } = range.value
  const height = Math.abs(value/scale)/span*100
  return {top:(value>=0 ? zero-height : zero)+'%',height:Math.max(1,height)+'%'}
}
const nodes = () => Array.from(list.value?.querySelectorAll<HTMLElement>('[data-item]') ?? [])
let generation = 0
function stop() {
  generation++
  const elements = nodes()
  if (!elements.length) return
  gsap.killTweensOf(elements)
  gsap.set(elements, { clearProps: 'transform,opacity' })
}
watch(() => [props.items, props.mode], async () => {
  stop()
  if (props.reduced || props.animated === false || matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const old = new Map(nodes().map(node => [node.dataset.item, node.getBoundingClientRect()]))
  const version = generation
  await nextTick()
  if (version !== generation) return
  for (const node of nodes()) {
    const before = old.get(node.dataset.item)
    if (before) {
      const after = node.getBoundingClientRect()
      if (before.x !== after.x || before.y !== after.y) {
        const scale = node.offsetWidth ? after.width / node.offsetWidth : 1
        gsap.fromTo(node, { x: (before.x - after.x) / (scale || 1), y: (before.y - after.y) / (scale || 1) },
          { x: 0, y: 0, duration: .4, ease: 'power2.out', clearProps: 'transform' })
      }
    } else gsap.fromTo(node, { opacity: .2 }, { opacity: 1, duration: .3, clearProps: 'opacity' })
  }
}, { flush: 'pre' })
watch(() => [props.animated, props.reduced], stop)
onBeforeUnmount(stop)
</script>
<template>
  <div v-if="items.length" ref="list" class="entities" :class="{ bars, compact, vertical: mode==='stack' }">
    <button v-for="(item, index) in items" :key="item.id" class="entity" :class="{ active: active?.includes(index), settled: settled?.includes(index), selected: selected === item.id }"
      :data-item="item.id" :aria-pressed="selected===item.id" :title="'['+index+'] '+valueText(item.value)"
      :aria-label="'下标 '+index+'，值 '+valueText(item.value)+(active?.includes(index) ? '，'+(action || '当前访问') : '')"
      @click="$emit('select', item, index)">
      <span v-if="bars" class="bar-track">
        <span class="zero-mark" :style="{top:range.zero+'%'}"></span>
        <span class="bar-body" :style="barStyle(Number(item.value))"><span>{{ item.value }}</span></span>
      </span>
      <span v-else class="cell-value">{{ valueText(item.value) }}</span>
      <small>{{ pivot === index ? '♦ ' : '' }}{{ index }}<template v-if="mode==='stack' && index===items.length-1"> · 栈顶</template><template v-if="mode==='queue' && index===0"> · 队首</template><template v-if="mode==='queue' && index===items.length-1 && index>0"> · 队尾</template></small>
    </button>
  </div>
  <p v-else class="muted small">当前序列为空。</p>
</template>
<style scoped>
.entities{display:flex;flex-wrap:wrap;gap:8px;align-items:start}.entities.bars{flex-wrap:nowrap;justify-content:center;gap:9px;min-width:max-content}.entity{background:transparent;border:0;border-radius:8px;min-width:44px;max-width:150px;padding:0;display:grid;justify-items:center;gap:6px;font-family:var(--mono);color:var(--muted)}.bars .entity{width:clamp(28px,4vw,54px);min-width:28px}.bars.compact .entity{width:clamp(18px,2.8vw,34px);min-width:18px}.compact.bars{gap:7px}.bar-track{width:100%;height:150px;display:block;position:relative}.compact .bar-track{height:129px}.zero-mark{position:absolute;width:100%;left:0;border-top:1px solid var(--line)}.bar-body{position:absolute;left:0;width:100%;min-height:2px;background:#d9e8fc;color:#074a91;border-radius:5px 5px 3px 3px}.bar-body span{position:absolute;top:-1.35em;left:0;width:100%;font-weight:650;font-size:.76rem;color:var(--text)}.entity.active .bar-body{background:var(--blue)}.entity.active small{font-weight:800;color:var(--blue-ink)}.entity.selected .bar-body,.entity.selected .cell-value{outline:2px solid var(--blue);outline-offset:3px}.cell-value{min-width:44px;padding:8px;max-width:140px;max-height:85px;overflow:auto;overflow-wrap:anywhere;background:var(--subtle);border:1px solid var(--line);border-radius:9px;color:var(--text)}.active .cell-value{background:var(--blue-bg);border-color:var(--blue)}.vertical{flex-direction:column-reverse;align-items:stretch;min-width:100px}.vertical .entity{max-width:none;grid-template-columns:auto auto;align-items:center;justify-content:end}.vertical small{min-width:65px;text-align:left}.entity small{font-size:.7rem;white-space:nowrap}
.settled .cell-value{background:#e4f3e9;color:#195233;border-color:#a5cdb1}
</style>

