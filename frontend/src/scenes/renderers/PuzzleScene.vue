<script setup lang="ts">
import { computed } from 'vue'
import { matrix, nums } from '../traceValues'
import type { SceneProps } from '../types'
const props=defineProps<SceneProps>()
const emit=defineEmits<{entity:[string];seek:[number]}>()
const data=computed(()=>props.semantic.frame.data)
const board=computed(()=>nums(data.value.board))
const candidates=computed(()=>matrix(data.value.candidates))
const physicalStep=computed(()=>{
  const prior=props.timeline[props.semanticIndex-1]
  if (props.semantic.frame.action!=='path'||prior?.frame.action!=='path') return false
  const before=nums(prior.frame.data.board)
  const from=before.indexOf(0), to=board.value.indexOf(0)
  const distance=Math.abs(from%3-to%3)+Math.abs(Math.floor(from/3)-Math.floor(to/3))
  return distance===1&&before.every((tile,i)=>i===from?board.value[i]===before[to]:i===to?board.value[i]===0:board.value[i]===tile)
})
const pathStart=computed(()=>props.timeline.find(entry=>entry.frame.action==='path'))
</script>
<template>
  <section class="puzzle-layout" aria-label="八数码九宫格">
    <div>
      <div class="puzzle-board" :aria-label="semantic.frame.action==='path' ? '最终解路径' : '当前搜索盘面'">
        <button v-for="tile in board" :key="tile" class="tile" :class="{blank:tile===0,moving:animated&&!reduced&&physicalStep}"
          :style="{transform:'translate('+(board.indexOf(tile)%3*100)+'%,'+(Math.floor(board.indexOf(tile)/3)*100)+'%)'}"
          :aria-label="tile===0?'空格':'数字 '+tile" @click="emit('entity','tile:'+tile)">{{ tile || '' }}</button>
      </div>
      <p class="small muted">{{ semantic.frame.action==='path'?'正在回放最终解路径':'正在观察搜索过程' }}</p>
    </div>
    <div class="puzzle-side">
      <div class="row wrap-row"><div v-for="[key,label] in [['initial','初始'],['goal','目标']]" :key="key"><strong class="small">{{ label }}</strong>
        <div class="mini-board"><span v-for="(tile,i) in nums(data[key])" :key="i">{{ tile || '·' }}</span></div>
      </div></div>
      <p v-if="typeof data.g==='number'">g {{ data.g }} · h {{ data.h }} · f <strong>{{ data.f }}</strong></p>
      <p class="small muted" v-if="typeof data.g==='number'">g 已走步数 · h 曼哈顿距离 · f 两者之和</p>
      <div v-if="candidates.length" class="row wrap-row" aria-label="已记录候选">
        <div v-for="(candidate,i) in candidates" :key="i" class="mini-board"><span v-for="(tile,j) in candidate" :key="j">{{ tile || '·' }}</span></div>
      </div>
      <button v-if="pathStart&&semantic.frame.action!=='path'" class="button button-outline" @click="emit('seek',pathStart.anchor)">回放最终解路径</button>
    </div>
  </section>
</template>
<style scoped>
.puzzle-layout{display:grid;grid-template-columns:minmax(145px,238px) minmax(120px,1fr);gap:18px;align-items:center}
.puzzle-board{aspect-ratio:1;position:relative;background:#dce8f6;border:1px solid var(--strong-line);border-radius:12px;overflow:hidden}
.tile{position:absolute;inset:0 auto auto 0;width:33.333%;height:33.333%;border-radius:8px;border:3px solid #dce8f6;background:#fff;color:#183c5f;font:750 clamp(1rem,3.8vw,2rem) var(--mono)}
.tile.blank{background:transparent;pointer-events:none;z-index:0}.tile:not(.blank){z-index:1}.tile.moving{transition:transform .28s ease-out}
.puzzle-side{display:grid;gap:7px}.puzzle-side .button{min-height:32px;justify-self:start;padding:4px 9px;font-size:.8rem}
.mini-board{display:grid;grid-template-columns:repeat(3,18px);gap:2px}.mini-board span{background:var(--blue-bg);text-align:center;font: .68rem/1.4 var(--mono)}
@media(max-width:550px){.puzzle-layout{grid-template-columns:minmax(110px,1fr) minmax(90px,1fr);gap:10px}}
@media(prefers-reduced-motion:reduce){.tile.moving{transition:none}}
</style>
