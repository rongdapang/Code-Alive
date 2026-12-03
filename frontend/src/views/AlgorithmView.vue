<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { CodeXml, Play, Star } from 'lucide-vue-next'
import { api, errorText } from '../services'
import { difficultyNames, type Algorithm } from '../domain'
import { isExecutionAvailable, startExecution } from '../execution/client'
import type { ExecutionSession } from '../execution/types'
import { usePlayback } from '../playback/usePlayback'
import { resolveLesson, semanticPosition } from '../scenes/algorithmSceneResolver'
import { useAuth, useNotices } from '../stores'
import CodeSnippet from '../components/CodeSnippet.vue'
import VisualPanel from '../components/VisualPanel.vue'
import LessonPlayback from '../scenes/LessonPlayback.vue'
import EmptyState from '../components/EmptyState.vue'
const route=useRoute(), router=useRouter(), auth=useAuth(), notice=useNotices()
const item=ref<Algorithm>(), fetching=ref(true), problem=ref(''), running=ref(false), favoritePending=ref(false)
const mode=ref('auto'), preferred=ref(true)
const { frame,events,index,max,speed,playing,seek,next,controls,load,trace,playbackMode } = usePlayback(
  auth.prefs.playback_speed, undefined, () => lesson.value.events.map(entry=>entry.anchor),
)
const lesson = computed(()=>resolveLesson(events.value,{view:mode.value,preferred:preferred.value},trace.value?.analysis))
const sourceLine = computed(()=>playbackMode.value==='teaching'
  ? lesson.value.events[semanticPosition(lesson.value.events,index.value)]?.line ?? frame.value?.line
  : frame.value?.line)
function inspect(position:number) { playbackMode.value='debug';seek(position) }
function seekPreview(position: number, step = false) {
  if (step) next(position < index.value ? -1 : 1)
  else seek(position)
}
const studio=computed(()=>({path:'/studio',query:{example:item.value?.id}}))
let session: ExecutionSession | undefined
async function get() {
  fetching.value=true;problem.value=''
  try {
    item.value = await api<Algorithm>('/algorithms/'+encodeURIComponent(String(route.params.id)))
    mode.value = item.value.visualization_type
    if (isExecutionAvailable()) void preview()
  }
  catch(error){problem.value=errorText(error)}
  finally{fetching.value=false}
}
async function favorite() {
  if(!item.value||favoritePending.value)return
  if(!auth.user){await router.push({path:'/login',query:{next:route.fullPath}});return}
  const previous=item.value
  favoritePending.value=true
  try{await api('/algorithms/'+previous.id+'/favorite',previous.is_favorite?'DELETE':'POST'); item.value={...previous,is_favorite:!previous.is_favorite}}
  catch(error){notice.show(errorText(error),'error')}
  finally{favoritePending.value=false}
}
async function preview() {
  if (!item.value || running.value) return
  running.value=true; playbackMode.value='teaching'; load(null)
  const run=startExecution(item.value.source_code,item.value.default_input)
  session=run
  const result=await run.promise
  if(session!==run)return
  running.value=false
  const previewLesson = resolveLesson(result.events,{view:mode.value,preferred:preferred.value},result.analysis)
  const firstConflict = previewLesson.events.find(entry=>entry.frame.action==='column')
  const first = firstConflict?.anchor ?? previewLesson.events[0]?.anchor
    ?? result.events.findIndex(event=>Object.keys(event.state.objects).length>0 || event.state.frames.length>1)
  load(result,result.error?Math.max(0,result.events.length-1):Math.max(0,first))
}
void get()
onUnmounted(()=>{session?.stop();session=undefined})
</script>
<template>
  <div class="wrap page">
    <RouterLink class="small" to="/explore">返回算法探索</RouterLink>
    <EmptyState v-if="!item" :loading="fetching" :problem="problem" message="未找到算法。" @retry="get" />
    <template v-else>
      <header class="page-head algorithm-head"><div><div class="badge badge-blue">{{ difficultyNames[item.difficulty] }} · Python</div><h1>{{ item.name }}</h1><p>{{ item.description }}</p></div><div class="row compact"><button class="icon-button" :aria-label="item.is_favorite?'取消收藏':'收藏算法'" :title="item.is_favorite?'取消收藏':'收藏算法'" :aria-pressed="item.is_favorite" :disabled="favoritePending" @click="favorite"><Star :size="20" :fill="item.is_favorite?'currentColor':'none'" /></button><RouterLink class="button button-primary" :to="studio"><CodeXml :size="17" /> 开始实验</RouterLink></div></header>
      <div class="algorithm-columns">
        <section class="padded surface stack"><div><h2 class="section-title">适用场景</h2><p>{{ item.scenario }}</p></div><div class="complexities"><div><span>时间复杂度</span><strong>{{ item.time_complexity }}</strong></div><div><span>空间复杂度</span><strong>{{ item.space_complexity }}</strong></div></div><div><h2 class="section-title">算法步骤</h2><ol><li v-for="step in item.steps" :key="step">{{ step }}</li></ol><p class="muted">{{ item.explanation }}</p></div><div><h2 class="section-title">测试输入</h2><pre class="console">{{ item.default_input || '此示例无需输入。' }}</pre></div></section>
        <section class="surface details-preview" :class="{ 'board-preview': !!lesson.kind }"><div class="row between padded"><h2 class="section-title">{{ item.visualization_type === 'queens' ? '棋盘演示' : '场景预览' }}</h2><button class="button button-outline" :disabled="running" @click="preview"><Play :size="16" /> {{ running?'正在执行…':'运行预览' }}</button></div><div class="snippet-frame"><CodeSnippet :source="item.source_code" :line="sourceLine" :auto-scroll="!!lesson.events.length" /></div>
          <template v-if="trace||running"><VisualPanel class="preview-panel" :event="frame" :events="events" :cursor="index" :view="mode" :debug="playbackMode==='debug'" :lesson="lesson" :running="running" :reduced="auth.prefs.reduced_motion" compact @view="preferred=false;mode=$event" @seek="seek" @inspect="inspect" /><LessonPlayback :timeline="lesson.events" :mode="playbackMode" @mode="playbackMode=$event" :index="index" :max="max" :speed="speed" :line="sourceLine" :playing="playing" :running="running" compact @seek="seekPreview" @toggle="controls" @stop="session?.stop()" /><p v-if="trace?.error" class="feedback error" role="alert">{{ trace.error.message }}</p></template>
        </section>
      </div>
    </template>
  </div>
</template>
<style scoped>
.algorithm-head{margin-top:17px}.algorithm-head h1{margin-top:9px}.algorithm-columns{display:grid;grid-template-columns:.81fr 1.12fr;gap:16px;align-items:start}.algorithm-columns section{min-width:0}.complexities{display:grid;grid-template-columns:1fr 1fr;gap:8px}.complexities>div,.console{padding:11px;border-radius:10px;background:var(--subtle)}.complexities span,.complexities strong{display:block}.complexities span{font-size:.81rem;color:var(--muted)}.complexities strong{font-family:var(--mono);font-size:.87rem;overflow-wrap:anywhere}.section-title{font-size:1.12rem}.details-preview{overflow:hidden}.board-preview{display:flex;flex-direction:column}.board-preview .snippet-frame{order:1}.details-preview .section-title{margin:0}.snippet-frame{background:var(--subtle);border-block:1px solid var(--line);max-height:320px;overflow:auto}.preview-panel{height:auto;border-bottom:1px solid var(--line)}ol{margin:0 0 12px;padding-left:22px}li{margin-bottom:4px}@media(max-width:820px){.algorithm-columns{grid-template-columns:1fr}}
</style>

