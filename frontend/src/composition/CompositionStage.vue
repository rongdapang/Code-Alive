<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { TraceEvent } from '../execution/types'
import type { SemanticEvent } from '../scenes/types'
import type { CompositionLesson } from './composeLesson'
import { componentAction } from './composeLesson'
import { project } from './projectEntities'
import { actionLabel } from '../scenes/explanationEngine'
import { actionLabels, type SceneComponent } from './schema'
import EntityComponent from './EntityComponent.vue'
const props=defineProps<{lesson:CompositionLesson;semantic?:SemanticEvent;raw?:TraceEvent;events:TraceEvent[];animated?:boolean;reduced?:boolean;preview?:boolean}>()
const emit=defineEmits<{inspect:[number]}>()
const selection=ref<{component:string;id:string}>()
const forward=ref(false)
const open=ref(false)
watch(()=>props.events,()=>{selection.value=undefined;open.value=false;forward.value=false})
watch(()=>props.semantic,(now,prior)=>{forward.value=!!now&&!!prior&&props.lesson.events.indexOf(now)===props.lesson.events.indexOf(prior)+1})
const parts=computed(()=>{
  const raw=props.raw
  if (!raw) return []
  return props.lesson.schema?.components.map(part=>({part,projection:project(part,raw),action:componentAction(props.semantic,part)}))??[]
})
const evidence=computed(()=>{
  const semantic=props.semantic
  if (!semantic || !open.value) return []
  const start=Math.max(semantic.start,semantic.end-24)
  return props.events.slice(start,semantic.end+1).map((event,i)=>({event,index:start+i}))
})
const label=computed(()=>{
  const action=props.semantic?.frame.action
  return action ? actionLabels[action as keyof typeof actionLabels]??actionLabel(action) : ''
})
const selected=computed(()=>{
  const focus=selection.value
  if (!focus) return
  return parts.value.find(entry=>entry.part.id===focus.component)?.projection.entities.find(entity=>entity.id===focus.id)
})
const lifecycle=computed(()=>{
  const focus=selection.value
  const semantic=props.semantic
  const part=props.lesson.schema?.components.find(part=>part.id===focus?.component)
  if (!focus || !part || !semantic || !selected.value) return
  let first:SemanticEvent|undefined,last:SemanticEvent|undefined,signature:string|undefined
  for (const event of props.lesson.events) {
    if (event.anchor>semantic.anchor) break
    const entity=project(part,props.events[event.anchor]).entities.find(entity=>entity.id===focus.id)
    if (!entity) {signature=undefined;continue}
    first??=event
    const next=entity.signature+'@'+(entity.slot??'')
    if (signature!==next) {last=event;signature=next}
  }
  return {first,last}
})
function pick(part:SceneComponent,id:string) { selection.value=id?{component:part.id,id}:undefined }
</script>
<template>
  <article v-if="lesson.schema" class="composition-stage" aria-label="通用实体场景" :data-origin="lesson.origin">
    <header v-if="!preview" class="composition-heading">
      <div><h2>{{lesson.schema.title}}</h2><p v-if="lesson.schema.problem">{{lesson.schema.problem}}</p></div>
      <span class="small muted">{{lesson.origin==='auto'?'自动组合':'自定义演示'}}</span>
    </header>
    <div v-if="!raw" class="composition-empty">开始执行后，这里会显示实际采集到的实体。</div>
    <div v-else class="composition-canvas" :class="{columns:lesson.schema.arrangement==='columns'}" aria-label="组合画布">
      <EntityComponent v-for="{part,projection,action} in parts" :key="part.id" :part="part" :projection="projection" :action="action"
        :extent="lesson.extents?.[part.id]" :animate="animated&&!reduced&&!preview&&!action?.ambiguous" :forward="forward"
        :selected="selection?.component===part.id?selection.id:''" @update:selected="pick(part,$event)" />
    </div>
    <div v-if="!preview && semantic" class="composition-evidence">
      <p v-for="action in semantic.frame.composition" :key="action.component" class="explanation">{{action.explanation}}</p>
      <p v-if="!semantic.frame.composition?.length" class="explanation">画面显示本次执行最后采集到的状态。</p>
      <div v-if="selected" class="selected-entity small row wrap-row compact"><strong>{{selected.label}}</strong> {{selected.detail}}
        <button v-if="lifecycle?.first" class="button button-quiet" @click="emit('inspect',lifecycle.first.anchor)">首次观测 · 第 {{lifecycle.first.line}} 行</button>
        <button v-if="lifecycle?.last && lifecycle.last!==lifecycle.first" class="button button-quiet" @click="emit('inspect',lifecycle.last.anchor)">最近变化 · 第 {{lifecycle.last.line}} 行</button>
      </div>
      <details @toggle="open=($event.currentTarget as HTMLDetailsElement).open">
        <summary>程序依据 · 第 {{semantic.line || '—'}} 行 · {{label}}</summary>
        <div v-if="semantic.end-semantic.start>=25" class="small muted">此处显示最近 25 个相关步骤。完整轨迹可在逐行调试中查看。</div>
        <button v-for="{event,index} in evidence" :key="index" type="button" class="button button-quiet raw-link" @click="emit('inspect',index)">#{{event.step}} · 第 {{event.line||'—'}} 行 · {{event.description}}</button>
      </details>
    </div>
  </article>
</template>
<style scoped>
.composition-stage{display:grid;gap:12px;min-width:0;width:100%}.composition-heading{display:flex;justify-content:space-between;align-items:flex-start;gap:10px}.composition-heading h2{margin:0;font-size:1.18rem}.composition-heading p{color:var(--muted);margin:3px 0 0;overflow-wrap:anywhere;font-size:.88rem}
.composition-heading>span{white-space:nowrap}.composition-canvas{display:grid;gap:10px;align-items:start}.composition-canvas.columns{grid-template-columns:repeat(2,minmax(0,1fr))}
.composition-empty{padding:14px;color:var(--muted)}.composition-evidence{display:grid;gap:5px;padding-top:9px;border-top:1px solid var(--line);font-size:.85rem}.composition-evidence p{margin:0}.composition-evidence summary{color:var(--blue-ink)}.raw-link{display:block;min-height:28px;white-space:normal;text-align:left;font-size:.79rem}.selected-entity{color:var(--muted)}
@media(max-width:810px){.composition-canvas.columns{grid-template-columns:minmax(0,1fr)}}
</style>
