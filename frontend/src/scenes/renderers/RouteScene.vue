<script setup lang="ts">
import { computed,useId } from 'vue'
import { list,matrix,record,symbol } from '../traceValues'
import type { SceneProps } from '../types'
const props=defineProps<SceneProps>()
const emit=defineEmits<{entity:[string]}>()
const arrow='route-'+useId().replaceAll(':','')
const data=computed(()=>props.semantic.frame.data)
const edges=computed(()=>matrix(data.value.edges).map(([a,b,value])=>({from:symbol(a),to:symbol(b),label:symbol(value)})))
const nodes=computed(()=>{
  const names=[...new Set(edges.value.flatMap(edge=>[edge.from,edge.to]))].sort()
  return names.map((id,index)=>{
    const angle=2*Math.PI*index/names.length-Math.PI/2
    return {id,x:170+107*Math.cos(angle),y:103+72*Math.sin(angle)}
  })
})
const positions=computed(()=>new Map(nodes.value.map(node=>[node.id,node])))
const path=computed(()=>list(data.value.path).map(item=>symbol(item)))
const directed=computed(()=>props.semantic.frame.kind!=='tour')
const confirmed=computed(()=>new Set(list(data.value.confirmed).map(item=>symbol(item))))
const distances=computed(()=>record(data.value.distances)??{})
const accepting=computed(()=>new Set(list(data.value.accepting).map(item=>symbol(item))))
const active=computed(()=>symbol(data.value.current??data.value.state))
const segments=computed(()=>edges.value.flatMap((edge,index)=>{
  const a=positions.value.get(edge.from),b=positions.value.get(edge.to)
  if (!a||!b)return []
  const marked=path.value.some((id,i)=>id===edge.from&&path.value[i+1]===edge.to
    ||!directed.value&&id===edge.to&&path.value[i+1]===edge.from)
  const changing=symbol(data.value.from)===edge.from&&symbol(data.value.to)===edge.to
    &&(props.semantic.frame.kind!=='automaton'||symbol(data.value.char)===edge.label)
  if(a.id===b.id) return [{...edge,key:index,d:'M '+(a.x-9)+' '+(a.y-16)+' c -33 -28 37 -35 21 -2',x:a.x-2,y:a.y-36,marked,changing}]
  const angle=Math.atan2(b.y-a.y,b.x-a.x),dx=Math.cos(angle),dy=Math.sin(angle)
  const offset=edges.value.filter(other=>other.from===edge.from&&other.to===edge.to).indexOf(edge)
  const bend=directed.value?9+offset*13:0
  const mx=(a.x+b.x)/2-dy*bend,my=(a.y+b.y)/2+dx*bend
  return [{...edge,key:index,d:'M '+(a.x+18*dx)+' '+(a.y+18*dy)+' Q '+mx+' '+my+' '+(b.x-20*dx)+' '+(b.y-20*dy),x:mx,y:my-4,marked,changing}]
}))
</script>
<template>
  <section class="route-scene" :aria-label="semantic.frame.kind==='automaton'?'状态转换图':semantic.frame.kind==='tour'?'城市路线图':'带权节点图'">
    <svg class="route-graph" viewBox="0 -19 340 236">
      <defs><marker :id="arrow" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0L10 5L0 10z" fill="#60768c" /></marker></defs>
      <g v-for="edge in segments" :key="edge.key"><path :d="edge.d" class="route-edge" :class="{ marked:edge.marked, changing:edge.changing }" :marker-end="directed?'url(#'+arrow+')':undefined" /><text :x="edge.x" :y="edge.y" class="edge-label">{{ edge.label }}</text></g>
      <g v-for="node in nodes" :key="node.id" role="button" tabindex="0" :aria-label="'节点 '+node.id"
        :class="{ current:active===node.id, confirmed:confirmed.has(node.id), accept:accepting.has(node.id) }"
        @click="emit('entity','node:'+node.id)" @keydown.enter="emit('entity','node:'+node.id)">
        <circle :cx="node.x" :cy="node.y" :r="accepting.has(node.id)?19:17" class="node-dot" />
        <circle v-if="accepting.has(node.id)" :cx="node.x" :cy="node.y" r="15" class="accept-ring" />
        <text :x="node.x" :y="node.y+4">{{ node.id }}</text>
        <text v-if="distances[node.id]!==undefined" :x="node.x" :y="node.y+29" class="distance">{{ distances[node.id] }}</text>
      </g>
    </svg>
    <div class="route-notes">
      <p v-if="path.length"><strong>路线</strong> {{ path.join(' → ') }}</p>
      <p v-if="typeof data.cost==='number'">当前路程 <strong>{{ data.cost }}</strong></p>
      <p v-if="typeof data.g==='number'">g {{ data.g }} · h {{ data.h }} · f {{ data.f }}</p>
      <p v-if="typeof data.best==='number'">已记录的最优路程 <strong>{{ data.best }}</strong></p>
      <p v-if="semantic.frame.action==='relax'"><strong>{{ data.from }} → {{ data.to }}</strong> · {{ data.old ?? '∞' }} → {{ data.cost }}</p>
      <div v-if="semantic.frame.kind==='automaton'" class="stream" aria-label="输入字符流">
        <span v-for="(char,i) in Array.from(symbol(data.input))" :key="i" :class="{active:i===data.index, processed:i<Number(data.index)}">{{ char }}</span>
      </div>
      <p class="small muted">{{ semantic.frame.kind==='automaton'?'双圈为接受状态 · 蓝线为当前输入使用的转移':'节点下方为程序记录的距离 · 蓝线为当前路线或考察边' }}</p>
    </div>
  </section>
</template>
<style scoped>
.route-scene{display:grid;grid-template-columns:minmax(0,394px) minmax(110px,1fr);gap:10px;align-items:center}
.route-graph{width:100%;height:auto;overflow:visible}
.route-edge{stroke:#8da2b8;stroke-width:1.3;fill:none}.route-edge.marked,.route-edge.changing{stroke:#0071e3;stroke-width:2.6}.route-edge.changing{stroke-dasharray:4 2}
.route-graph text{text-anchor:middle;fill:var(--text);font:650 12px var(--mono);pointer-events:none}
.route-graph .edge-label,.route-graph .distance{font-size:10px;paint-order:stroke;stroke:var(--subtle);stroke-width:4px}
.node-dot,.accept-ring{fill:var(--surface);stroke:#7591ab;stroke-width:1.5}.accept-ring{fill:none}
.confirmed .node-dot,.accept .node-dot{fill:#d6efdf}.current .node-dot{fill:#b3dbfe;stroke:#0071e3;stroke-width:2.3}
.route-graph g[role=button]{cursor:pointer}
.route-notes{display:grid;gap:5px;font-size:.83rem}.stream{display:flex;gap:4px;flex-wrap:wrap}.stream span{background:var(--surface);padding:2px 6px;border:1px solid var(--line);border-radius:4px}.stream .active{background:var(--blue-bg);border-color:var(--blue)}.stream .processed{opacity:.58}
@media(max-width:560px){.route-scene{grid-template-columns:1fr}}
</style>
