<script setup lang="ts">
import { computed, useId } from 'vue'
import { diagram } from '../visualization/layout'
import type { TraceObject, TraceState } from '../execution/types'
const props = defineProps<{ mode: string; object: TraceObject; state: TraceState; attributes: string[]; directed: boolean; active?: string; selected?: string; animated?: boolean }>()
const emit = defineEmits<{ select: [string, string] }>()
const marker = 'arrow-' + useId().replaceAll(':','')
const figure = computed(() => diagram(props.mode, props.object, props.state, props.attributes, props.directed))
const paths = computed(() => {
  const shape = figure.value
  if (!shape) return []
  const map = new Map(shape.nodes.map(node => [node.id, node]))
  return shape.edges.flatMap(edge => {
    const a = map.get(edge.from), b = map.get(edge.to)
    if (!a || !b) return []
    if (a.id === b.id) return [{ ...edge, path: `M ${a.x-16} ${a.y-13} C ${a.x-46} ${a.y-48}, ${a.x+43} ${a.y-48}, ${a.x+15} ${a.y-14}`, x: a.x, y: a.y-33 }]
    const angle = Math.atan2(b.y-a.y,b.x-a.x)
    return [{ ...edge, path: `M ${a.x+Math.cos(angle)*26} ${a.y+Math.sin(angle)*21} L ${b.x-Math.cos(angle)*29} ${b.y-Math.sin(angle)*23}`, x: (a.x+b.x)/2, y: (a.y+b.y)/2-4 }]
  })
})
</script>
<template>
  <svg v-if="figure && figure.nodes.length" class="reference-svg" :viewBox="'0 0 '+figure.width+' '+figure.height" :width="figure.width" :height="figure.height" aria-label="当前状态的节点与引用图">
    <defs><marker :id="marker" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L10 5L0 10z" class="arrowhead"/></marker></defs>
    <g v-for="(edge, i) in paths" :key="i"><path :d="edge.path" class="edge" :marker-end="edge.directed ? 'url(#'+marker+')' : undefined" /><text v-if="edge.label" :x="edge.x" :y="edge.y" class="edge-label" text-anchor="middle">{{ edge.label }}</text></g>
    <g v-for="node in figure.nodes" :key="node.id" :transform="'translate('+node.x+' '+node.y+')'" :style="{transform:'translate('+node.x+'px,'+node.y+'px)'}" role="button" tabindex="0" :aria-label="'节点 '+node.label" :aria-pressed="selected===node.id" :class="{ chosen: selected===node.id, active: active===node.id, moving:animated }" @click="emit('select',node.id,node.label)" @keydown.enter.prevent="emit('select',node.id,node.label)" @keydown.space.prevent="emit('select',node.id,node.label)">
      <title>{{ node.label }} {{ node.note }}</title><rect x="-29" y="-20" width="58" height="40" rx="12" class="graph-node"/><text y="4" text-anchor="middle" class="node-label">{{ node.label.slice(0,8) }}</text><text v-if="node.note" y="34" text-anchor="middle" class="node-note">{{ node.note }}</text>
    </g>
  </svg>
  <p v-else class="feedback">当前对象缺少该视图所需的节点或引用属性。可调整引用配置，或切回通用对象。</p>
</template>
<style scoped>
.reference-svg{display:block;overflow:visible;flex-shrink:0}.edge{stroke:var(--muted);stroke-opacity:.62;stroke-width:1.35;fill:none}.arrowhead{fill:var(--muted)}.edge-label{font:10px var(--mono);fill:var(--muted);paint-order:stroke;stroke:var(--surface);stroke-width:4}.graph-node{fill:var(--subtle);stroke:var(--strong-line);stroke-width:1.5}.reference-svg g[role=button]{cursor:pointer}.reference-svg g[role=button]:is(:hover,:focus-visible,.chosen,.active) .graph-node{fill:var(--blue-bg);stroke:var(--blue)}.node-label{fill:var(--text);font:600 12px var(--mono)}.node-note{fill:var(--muted);font:10px var(--mono)}
.reference-svg g.moving{transition:transform .24s ease-out}@media(prefers-reduced-motion:reduce){.reference-svg g.moving{transition:none}}
</style>

