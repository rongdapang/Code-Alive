<script setup lang="ts">
import { computed } from 'vue'
import PlaybackBar from '../components/PlaybackBar.vue'
import { actionLabel } from './explanationEngine'
import { semanticPosition } from './algorithmSceneResolver'
import type { SemanticEvent } from './types'
const props=defineProps<{timeline:SemanticEvent[];mode:'teaching'|'debug';index:number;max:number;speed:number;line?:number;playing:boolean;running?:boolean;compact?:boolean;fullscreen?:boolean}>()
const emit=defineEmits<{ mode:['teaching'|'debug']; seek:[number,boolean?]; speed:[number]; toggle:[]; restart:[]; stop:[];fullscreen:[] }>()
const teaching=computed(()=>props.mode==='teaching'&&props.timeline.length>0)
const ordinal=computed(()=>Math.max(0,semanticPosition(props.timeline,props.index)))
const offset=computed(()=>teaching.value?ordinal.value:props.index)
const maximum=computed(()=>teaching.value?props.timeline.length-1:props.max)
const marks=computed(()=>{
  const known=['solved','found','done','exhausted','backtrack','prune','row','column','diagonal','blocked','missing','best','transfer','unlink','split','merge']
  const candidates=props.timeline.flatMap((event,i)=>known.includes(event.frame.action)?[{event,i}]:[])
  return candidates.length<=30?candidates:candidates.filter((_,i)=>i%Math.ceil(candidates.length/28)===0||i===candidates.length-1)
})
const previousBacktrack=computed(()=>[...props.timeline].reverse().find(event=>event.anchor<props.index&&event.frame.action==='backtrack'))
const nextConflict=computed(()=>props.timeline.find(event=>event.anchor>props.index&&['row','column','diagonal','blocked','mismatch'].includes(event.frame.action)))
const result=computed(()=>[...props.timeline].reverse().find(event=>['solved','found','done','exhausted','missing','accept','reject'].includes(event.frame.action)))
function seek(position:number, animate?:boolean) {
  if (!teaching.value) { emit('seek',position,animate);return }
  const event=props.timeline[Math.max(0,Math.min(position,props.timeline.length-1))]
  if (event) emit('seek',event.anchor,animate)
}
</script>

<template>
  <div class="lesson-playback">
    <div v-if="timeline.length" class="lesson-nav row wrap-row">
      <div class="tab-list" aria-label="时间轴模式">
        <button :aria-pressed="mode==='teaching'" @click="emit('mode','teaching')">教学演示</button>
        <button :aria-pressed="mode==='debug'" @click="emit('mode','debug')">逐行调试</button>
      </div>
      <span class="small muted">{{ teaching ? '算法事件' : '原始代码事件' }}</span>
      <div v-if="teaching" class="row wrap-row compact jumps">
        <button v-if="previousBacktrack" class="button button-quiet" @click="emit('seek',previousBacktrack.anchor)">上一次回溯</button>
        <button v-if="nextConflict" class="button button-quiet" @click="emit('seek',nextConflict.anchor)">下一次冲突</button>
        <button v-if="result && result.anchor!==index" class="button button-quiet" @click="emit('seek',result.anchor)">跳到结果</button>
      </div>
    </div>
    <div v-if="teaching && maximum>0" class="event-marks" aria-label="算法关键事件">
      <button v-for="{event,i} in marks" :key="event.anchor" type="button" :class="{current:i===ordinal}"
        :style="{left:i/maximum*100+'%'}" :title="actionLabel(event.frame.action)+' · 第 '+event.line+' 行'" :aria-label="'跳转到 '+actionLabel(event.frame.action)+' · 第 '+(i+1)+' 步'" @click="emit('seek',event.anchor)" />
    </div>
    <PlaybackBar :index="offset" :max="maximum" :speed="speed" :line="line" :playing="playing" :running="running" :compact="compact" :fullscreen="fullscreen"
      @seek="seek" @speed="emit('speed',$event)" @toggle="emit('toggle')" @restart="emit('restart')" @stop="emit('stop')" @fullscreen="emit('fullscreen')" />
  </div>
</template>
<style scoped>
.lesson-playback{background:var(--surface)}
.lesson-nav{padding:5px 15px 2px;gap:8px}
.lesson-nav .tab-list button{padding:4px 8px}
.lesson-nav .jumps{margin-left:auto}
.jumps .button{min-height:26px;font-size:.75rem;padding:3px 6px}
.event-marks{height:11px;position:relative;margin:0 18px}
.event-marks button{position:absolute;top:2px;transform:translateX(-50%);border:0;width:5px;height:6px;border-radius:3px;background:#6793c8;padding:0}
.event-marks button.current{height:10px;top:0;background:var(--blue)}
.event-marks button:hover{width:9px;outline:1px solid var(--text)}
</style>
