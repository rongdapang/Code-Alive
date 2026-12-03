<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import { Flag, Footprints, RotateCcw } from 'lucide-vue-next'
import { list, number, record } from '../traceValues'
import type { SceneProps } from '../types'

const props=defineProps<SceneProps>()
const emit=defineEmits<{entity:[string]}>()
const counts=computed(()=>record(props.semantic.frame.data.counts)??{})
const level=computed(()=>number(props.semantic.frame.data.level,0))
const extent=computed(()=>number(props.semantic.frame.data.extent,0))
const goal=computed(()=>props.semantic.frame.data.goal)
const physical=computed(()=>props.semantic.frame.data.physical===true)
const action=computed(()=>props.semantic.frame.action)
const format=new Intl.NumberFormat('zh-CN')
const compact=new Intl.NumberFormat('zh-CN',{notation:'compact',maximumFractionDigits:1})
const label=(step:number)=>physical.value?(step===0?'起点':'第 '+step+' 级'):'位置 '+step
const tally=(step:number)=>format.format(Number(counts.value[String(step)]))
const known=(step:number)=>Object.hasOwn(counts.value,String(step))
const stride=(jump:number)=>physical.value?(jump===1?'走 1 级':'跨 '+jump+' 级'):'跨度 '+jump
const sources=computed(()=>list(props.semantic.frame.data.sources).flatMap(entry=>{
  const source=record(entry)
  if (typeof source?.key==='number'&&typeof source.value==='number') return [{step:source.key,value:source.value,jump:level.value-source.key}]
  return []
}))
const strides=computed(()=>[...new Set(sources.value.map(source=>source.jump))].sort((a,b)=>a-b))
const tone=(jump:number)=>'hop-'+(strides.value.indexOf(jump)%6)
const columns=6
const visible=computed(()=>{
  const start=Math.max(0,Math.min(level.value-3,extent.value-columns+1))
  const marked=[...new Set([level.value,...sources.value.map(source=>source.step)])].slice(0,columns)
  for (let i=0;i<columns&&start+i<=extent.value&&marked.length<columns;i++) if(!marked.includes(start+i)) marked.push(start+i)
  return marked.sort((a,b)=>a-b).map((step,i)=>({step,x:(i+.5)*100/marked.length,height:28+i*9}))
})
const paths=computed(()=>{
  const to=visible.value.find(item=>item.step===level.value)
  if (!to) return []
  return strides.value.flatMap((jump,i)=>{
    const from=visible.value.find(item=>item.step===level.value-jump)
    if (!from) return []
    const x1=from.x, x2=to.x-Math.min(i,4)*2
    const y1=100-from.height-4, y2=100-to.height-4
    const cx=(x1+x2)/2, cy=y2-10-Math.min(i,4)*5
    const d='M '+x1+' '+y1+' Q '+cx+' '+cy+' '+x2+' '+y2
    return [{jump,from:from.step,d,x1,x2,y1,y2,cx,cy:(y1+y2+2*cy)/4}]
  })
})
const animation=ref(0)
const activeAnimation=ref(false)
function replay() {
  if (props.reduced || !paths.value.length) return
  animation.value++
  activeAnimation.value=true
}
watch(()=>props.semanticIndex,(next,previous)=>{
  activeAnimation.value=false
  if (next===previous+1 && action.value==='count-step' && props.animated!==false) replay()
})
watch(()=>props.reduced,value=>{if(value) activeAnimation.value=false})
const arrows='stair-arrow-'+useId()
</script>

<template>
  <section class="staircase" :aria-label="physical?'台阶与走法':'递推位置与依赖'">
    <div v-if="strides.length" class="stairs-header">
      <div class="stairs-key" :aria-label="physical?'最后一步的走法':'实际读取的来源跨度'">
        <span v-for="jump in strides" :key="jump" class="hop-key hop" :class="tone(jump)"><Footprints v-if="physical" :size="15" aria-hidden="true" /> {{stride(jump)}}</span>
      </div>
      <button v-if="paths.length && !reduced" type="button" class="button button-quiet replay-hops" @click="replay"><RotateCcw :size="14" /> 重看走法</button>
    </div>
    <div class="stair-plot" :style="{'--columns':visible.length}">
      <div class="steps">
        <button v-for="step in visible" :key="step.step" class="tread" type="button" :style="{height:step.height+'%'}"
          :data-step="step.step"
          :class="[{active:step.step===level,goal:step.step===goal,waiting:!known(step.step),origin:paths.some(path=>path.from===step.step)},
            tone(level-step.step)]"
          :aria-label="label(step.step)+(physical&&step.step===goal?'，终点':'')+'，'+(known(step.step)?tally(step.step)+(physical?' 种走法':''):'待计算')"
          @click="emit('entity','stair:'+step.step)">
          <span class="step-label"><Flag v-if="step.step===goal" :size="12" aria-hidden="true" />{{physical&&step.step===0?'地面':label(step.step)}}</span>
          <strong v-if="known(step.step)" class="step-count">{{compact.format(Number(counts[String(step.step)]))}}<small v-if="physical"> 种</small></strong>
          <span v-else class="waiting-label">待算</span>
        </button>
      </div>
      <svg v-if="paths.length" class="hop-lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <marker v-for="path in paths" :id="arrows+path.jump" :key="path.jump" class="hop" :class="tone(path.jump)" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M 0 0 L 8 4 L 0 8 z" fill="currentColor" /></marker>
        </defs>
        <path v-for="path in paths" :key="path.jump" :d="path.d" class="hop route" :class="tone(path.jump)" :data-jump="path.jump" :marker-end="'url(#'+arrows+path.jump+')'" />
      </svg>
      <div v-if="activeAnimation && !reduced" :key="animation" class="feet" aria-hidden="true">
        <span v-for="(path,i) in paths" :key="path.jump" class="foot hop" :class="tone(path.jump)"
          :style="{'--from-x':path.x1+'%','--from-y':path.y1+'%','--mid-x':path.cx+'%','--mid-y':path.cy+'%','--to-x':path.x2+'%','--to-y':path.y2+'%','--delay':i*.08+'s'}">
          <Footprints v-if="physical" :size="19" /><strong v-else>{{format.format(sources.find(source=>source.jump===path.jump)!.value)}}</strong>
        </span>
      </div>
    </div>
    <p v-if="extent>=columns" class="visible-range muted small">显示当前计算附近的{{physical?'台阶':'位置'}} · 最远到 {{label(extent)}}</p>
    <div v-if="sources.length" class="stair-equation" :aria-label="physical?'这一级的方法数来自哪里':'这次写入的数值来自哪里'">
      <template v-for="(source,i) in sources" :key="i">
        <span v-if="i" aria-hidden="true">+</span>
        <span class="equation-part hop" :class="tone(source.jump)"><small>{{physical?'从'+label(source.step)+stride(source.jump):label(source.step)}}</small><strong>{{format.format(source.value)}}</strong></span>
      </template>
      <span aria-hidden="true">=</span>
      <span class="equation-part total"><small>{{label(level)}}合计</small><strong>{{tally(level)}}<span v-if="physical"> 种</span></strong></span>
    </div>
    <p v-if="action==='done'" class="stair-result" role="status"><Flag :size="16" aria-hidden="true" /> {{physical?'到达终点共有':'实际输出'}} <strong>{{tally(level)}}</strong> {{physical?'种走法':''}}</p>
  </section>
</template>

<style scoped>
.staircase{--single:#0872c7;--double:#7853ac;display:grid;gap:8px;min-width:0}
.stairs-header,.stairs-key,.hop-key,.stair-result{display:flex;align-items:center;gap:8px}.stairs-header{justify-content:space-between;flex-wrap:wrap}
.stairs-key{gap:12px;flex-wrap:wrap}.hop-key,.replay-hops{font-size:.73rem}.replay-hops{min-height:28px;padding:4px 7px}
.stair-plot{height:clamp(160px,28vw,202px);position:relative;background:linear-gradient(180deg,var(--surface),var(--subtle));border:1px solid var(--line);border-radius:12px;overflow:hidden}
.steps{position:absolute;inset:0;display:grid;grid-template-columns:repeat(var(--columns),minmax(0,1fr));align-items:end}
.tread{display:flex;flex-direction:column;align-items:center;justify-content:flex-start;gap:3px;min-width:0;background:var(--subtle);color:var(--text);border:0;border-top:3px solid var(--strong-line);border-right:1px solid var(--line);padding:4px 1px}
.tread:last-child{border-right:0}.tread:focus-visible{outline:2px solid var(--blue);outline-offset:-3px}.tread.active{background:var(--blue-bg);border-top-color:var(--blue);color:var(--blue-ink)}
.tread.origin{border-top-color:var(--path)}.tread.waiting{color:var(--muted)}
.step-label{display:flex;align-items:center;justify-content:center;gap:2px;font-size:clamp(.59rem,1.4vw,.75rem);line-height:1.2;white-space:nowrap}
.step-count{font-size:clamp(.75rem,2vw,1.05rem);line-height:1.12}.step-count small,.waiting-label{font-size:.62rem;font-weight:400}
.hop-lines,.feet{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible}
.hop{color:var(--path)}.hop-0{--path:var(--single)}.hop-1{--path:var(--double)}.hop-2{--path:#1d856a}.hop-3{--path:#ac6321}.hop-4{--path:#bd4669}.hop-5{--path:#477089}
.route{fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;vector-effect:non-scaling-stroke}.route:not(.hop-0){stroke-dasharray:4 3}
.foot{position:absolute;left:var(--from-x);top:var(--from-y);transform:translate(-50%,-50%);display:grid;place-items:center;background:var(--surface);border-radius:50%;padding:3px;animation:hop .39s ease both}
.foot{animation-delay:var(--delay)}
@keyframes hop{0%{opacity:.25}12%{opacity:1}50%{left:var(--mid-x);top:var(--mid-y);opacity:1}85%{opacity:1}100%{left:var(--to-x);top:var(--to-y);opacity:0}}
.visible-range{margin:0}
.stair-equation{display:flex;flex-wrap:wrap;gap:5px;align-items:center;text-align:center}
.equation-part{display:grid;flex:1 1 76px;gap:3px;min-width:0;padding:7px 3px;border:1px solid var(--line);border-radius:9px;background:var(--surface)}
.equation-part small,.equation-part strong span{font-size:.69rem}.equation-part strong{font-size:clamp(.73rem,2vw,1.06rem);overflow-wrap:anywhere}
.equation-part.total{background:var(--blue-bg);color:var(--blue-ink);border-color:transparent}.stair-result{margin:0;color:var(--blue-ink);font-size:.86rem}
@media(max-width:480px){.step-count small{display:none}.stair-plot{min-height:166px}.tread{padding-top:3px}}
@media(prefers-reduced-motion:reduce){.foot{display:none}}
</style>
