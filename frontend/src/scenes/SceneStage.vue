<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { actionLabel, explain } from './explanationEngine'
import { sceneCatalog } from './sceneCatalog'
import { sceneRendererRegistry } from './sceneRendererRegistry'
import { entityHistory, stateSummary } from './entitySceneBuilder'
import type { SceneProps } from './types'
import { queenSquare } from '../visualization/queens'
import type { TraceEvent } from '../execution/types'
const props = defineProps<SceneProps & { events: TraceEvent[] }>()
const emit = defineEmits<{ seek: [number]; inspect: [number] }>()
const selected = ref('')
const open = ref(false)
const current = computed(()=>props.semantic.frame)
const kind = computed(()=>current.value.kind==='composition'?'references':current.value.kind)
const title = computed(()=>kind.value==='stairs' && !current.value.data.physical
  ? {label:'数值递推',problem:'跟随代码实际读取和写入，观察新值由哪些旧值相加得到。'}
  : sceneCatalog[kind.value])
const renderer = computed(()=>sceneRendererRegistry[kind.value])
const provenance = computed(()=>selected.value ? entityHistory(props.timeline,props.semanticIndex,selected.value) : null)
const underlying = computed(()=>open.value ? props.events.slice(props.semantic.start,props.semantic.end+1).map((event,i)=>({event,index:props.semantic.start+i})) : [])
const next = computed(()=>props.timeline[props.semanticIndex+1])
const nextLabel = computed(()=>{
  const frame=next.value?.frame
  if(!frame) return ''
  const q=frame.queen
  return actionLabel(frame.action)+(q&&q.row>=0&&q.col>=0?' '+queenSquare(q.row,q.col):'')
})
watch(()=>props.timeline, ()=>{ selected.value='';open.value=false })
</script>

<template>
  <article class="scene-stage" :aria-label="title.label+'场景'">
    <header class="teaching-head">
      <div><h2>{{ title.label }}</h2><p>{{ title.problem }}</p></div>
      <span class="scene-status" :data-action="current.action">{{ actionLabel(current.action) }}</span>
    </header>
    <component :is="renderer" v-bind="{semantic,timeline,semanticIndex,raw,reduced,animated}" @seek="emit('seek',$event)" @entity="selected=$event" />
    <div class="teaching-note">
      <p v-if="current.kind!=='queens'">{{ explain(semantic) }}</p>
      <p class="small muted" v-if="next">接下来实际执行 · {{ nextLabel }}</p>
      <div class="row wrap-row" v-if="selected && provenance" aria-label="实体来源">
        <button v-if="provenance.created" class="button button-quiet" @click="emit('inspect',provenance.created.anchor)">首次观察 · 第 {{ provenance.created.line }} 行</button>
        <button v-if="provenance.updated" class="button button-quiet" @click="emit('inspect',provenance.updated.anchor)">近期变化 · 第 {{ provenance.updated.line }} 行</button>
        <button class="button button-quiet" @click="selected=''">取消选中</button>
      </div>
      <details @toggle="open=($event.currentTarget as HTMLDetailsElement).open">
        <summary>程序依据 · 第 {{ semantic.line || '—' }} 行 · {{ semantic.end-semantic.start+1 }} 个事件</summary>
        <div class="small reason-grid">
          <p><strong>之前</strong> {{ stateSummary(timeline[semanticIndex-1]) }}</p>
          <p><strong>当前</strong> {{ stateSummary(semantic) }}</p>
        </div>
        <ol v-if="open" class="raw-steps">
          <li v-for="{event,index} in underlying" :key="index">
            <button class="button button-quiet" @click="emit('inspect',index)">#{{ event.step }} · {{ event.line ? '第 '+event.line+' 行' : '程序事件' }} · {{ event.description }}</button>
          </li>
        </ol>
      </details>
    </div>
  </article>
</template>

<style scoped>
.scene-stage{width:100%;display:grid;gap:12px;min-width:0}
.teaching-head{display:flex;justify-content:space-between;align-items:start;gap:14px}
.teaching-head h2{font-size:1.15rem;margin:0 0 5px}
.teaching-head p{color:var(--muted);font-size:.83rem;margin:0}
.scene-status{flex:none;max-width:40%;border-radius:999px;padding:3px 9px;background:var(--blue-bg);color:var(--blue-ink);font-size:.75rem}
.scene-status[data-action=backtrack],.scene-status[data-action=prune]{color:var(--amber)}
.scene-status[data-action=column],.scene-status[data-action=diagonal]{color:var(--red)}
.teaching-note{display:grid;gap:5px;border-top:1px solid var(--line);padding-top:9px;font-size:.84rem}
.teaching-note summary{color:var(--blue-ink);width:fit-content}
.teaching-note p{margin:0}
.teaching-note .button{min-height:25px;padding:3px 7px;font-size:.76rem}
.reason-grid{display:grid;gap:4px;margin:8px 0}.raw-steps{padding:0;list-style:none;max-height:170px;overflow:auto;margin:5px 0}
.raw-steps .button{white-space:normal;text-align:left}
</style>
