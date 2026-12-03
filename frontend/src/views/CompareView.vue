<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import { GitCompareArrows, Pause, Play, Square } from 'lucide-vue-next'
import { useCollection } from '../composables/useCollection'
import { useAuth } from '../stores'
import { bubbleSource, type Algorithm } from '../domain'
import { startExecution } from '../execution/client'
import type { ExecutionSession } from '../execution/types'
import { usePlayback } from '../playback/usePlayback'
import { observedCounts } from '../visualization/state'
import VisualPanel from '../components/VisualPanel.vue'
import LessonPlayback from '../scenes/LessonPlayback.vue'
import { resolveLesson, semanticPosition } from '../scenes/algorithmSceneResolver'
import CodeSnippet from '../components/CodeSnippet.vue'
const auth=useAuth()
const seedIds=['bubble-sort','insertion-sort']
const { items,problem,refresh }=useCollection<Algorithm>(()=>'/algorithms?limit=100')
const input=ref(''), ready=ref(false), running=ref(false), synchronized=ref(false)
function pane(label:string, pos:number) {
  const { frame, events, index, max, speed, playing, trace, progress, load, seek, next, controls, play, pause, playbackMode }=usePlayback(
    auth.prefs.playback_speed,undefined,()=>lesson.value.events.map(event=>event.anchor),
  )
  const code=ref(pos===0?bubbleSource:''), candidate=ref(seedIds[pos]), mode=ref('auto'), custom=ref(false), preferred=ref(true)
  const description=ref('')
  const lesson=computed(()=>resolveLesson(events.value,{view:mode.value,preferred:preferred.value,problem:description.value},trace.value?.analysis))
  const sourceLine=computed(()=>playbackMode.value==='teaching'
    ? lesson.value.events[semanticPosition(lesson.value.events,index.value)]?.line??frame.value?.line : frame.value?.line)
  const counts=computed(()=>observedCounts(events.value))
  return {label,frame,events,index,max,speed,playing,trace,progress,load,seek,next,controls,play,pause,code,candidate,mode,custom,preferred,description,lesson,sourceLine,playbackMode,counts}
}
const panes=[pane('程序 A',0),pane('程序 B',1)]
let sessions:ExecutionSession[]=[]
let generation=0
function choose(item:typeof panes[number], selection:string) {
  item.candidate.value=selection
  item.custom.value=selection==='custom'
  item.preferred.value=!item.custom.value
  if(item.custom.value){item.mode.value='auto';return}
  const example=items.value.find(example=>example.id===selection)
  if(example){item.code.value=example.source_code; item.mode.value=example.visualization_type}
}
watch(items,()=>{
  if(ready.value || !items.value.length)return
  ready.value=true
  for(const pane of panes)choose(pane,pane.candidate.value)
  input.value=items.value.find(item=>item.id===seedIds[0])?.default_input ?? ''
})
const [a,b]=panes
function cancel() { sessions.forEach(session=>session.stop()) }
function invalidate() {
  if(!a.trace.value&&!b.trace.value&&!running.value)return
  generation++; cancel(); running.value=false
  synchronized.value=false; panes.forEach(item=>item.load(null))
}
watch([input,a.code,b.code],invalidate)
async function run() {
  if(running.value)return
  const id=++generation
  synchronized.value=false
  panes.forEach(item=>item.load(null))
  running.value=true
  sessions=panes.map(item=>startExecution(item.code.value,input.value))
  const results=await Promise.all(sessions.map(session=>session.promise))
  if(id!==generation)return
  sessions=[]
  panes.forEach((item,index)=>{
    const result=results[index], first=result.events.findIndex(event=>event.type==='line_before')
    item.playbackMode.value='teaching'
    item.load(result,result.error?Math.max(0,result.events.length-1):Math.max(0,first))
    const anchor=item.lesson.value.events[0]?.anchor
    if (!result.error && anchor!==undefined) item.seek(anchor)
  })
  running.value=false
}
function sync() {
  if(synchronized.value){synchronized.value=false;a.pause();b.pause();return}
  synchronized.value=true;b.pause()
  if(a.index.value>=a.max.value)a.seek(0)
  b.seek(a.progress.value*b.max.value)
  a.play()
}
watch(a.progress,value=>{if(synchronized.value)b.seek(value*b.max.value)})
watch(a.playing,value=>{if(!value&&synchronized.value)synchronized.value=false})
function independent(item:typeof a){
  if(synchronized.value){synchronized.value=false;a.pause();b.pause()}
  item.controls()
}
function jump(item:typeof a,position:number,step=false){
  if(synchronized.value){synchronized.value=false;a.pause();b.pause()}
  if (step) item.next(position<item.index.value?-1:1)
  else item.seek(position)
}
function changeMode(item:typeof a,mode:'teaching'|'debug') {
  jump(item,item.index.value)
  item.playbackMode.value=mode
}
const both=computed(()=>a.max.value>0&&b.max.value>0)
const labels={lines:'执行行事件',comparisons:'已观测比较',swaps:'已观测交换',calls:'函数调用',updates:'已观测容器变化'}
onUnmounted(()=>{generation++;cancel()})
</script>
<template>
  <div class="wrap page">
    <header class="page-head"><div><h1>算法对比</h1><p>给两个程序相同输入，在独立时间轴上观察结果与执行事件。</p></div><RouterLink class="button button-outline" to="/explore">返回算法探索</RouterLink></header>
    <section class="surface padded stack compare-input"><label class="field"><span>共享测试输入</span><textarea v-model="input" class="mono" rows="2" placeholder="每次 input() 读取一行"></textarea></label><div class="row wrap-row"><button class="button button-primary" :disabled="running" @click="run"><GitCompareArrows :size="17" /> {{ running?'正在执行…':'运行两个程序' }}</button><button v-if="running" class="button button-outline" @click="cancel"><Square :size="15" /> 停止运行</button><button v-else class="button button-outline" :disabled="!both" @click="sync"><Pause v-if="synchronized" :size="15" /><Play v-else :size="15" /> {{ synchronized?'同步暂停':'同步播放' }}</button><span class="small muted">同步播放按两条轨迹的相对进度对齐。</span></div><p v-if="problem" class="feedback warn">{{ problem }} <button class="button button-quiet" @click="refresh">重试列表</button></p></section>
    <div class="compare-columns">
      <section v-for="item in panes" :key="item.label" class="surface pane">
        <div class="row between padded"><h2>{{ item.label }}</h2><select :aria-label="item.label+' 算法'" :value="item.candidate.value" @change="choose(item,($event.target as HTMLSelectElement).value)"><option v-if="!items.length" value="">正在加载案例</option><option v-for="example in items" :key="example.id" :value="example.id">{{ example.name }}</option><option value="custom">自定义 Python 程序</option></select></div>
        <template v-if="item.custom.value">
          <input v-model="item.description.value" class="input compare-description" :aria-label="item.label+' 问题描述'" placeholder="这段代码在解决什么问题（选填）" maxlength="500" />
          <textarea v-model="item.code.value" class="mono custom-code" :aria-label="item.label+' 代码'" rows="7" spellcheck="false"></textarea>
        </template>
        <div v-else class="preview-source"><CodeSnippet :source="item.code.value" :line="item.sourceLine.value" /></div>
        <VisualPanel class="compare-viz" :event="item.frame.value" :cursor="item.index.value" :events="item.events.value" :view="item.mode.value"
          :lesson="item.lesson.value" :debug="item.playbackMode.value==='debug'" :running="running" :reduced="auth.prefs.reduced_motion" :animated="item.playing.value || synchronized"
          compact @view="item.preferred.value=false;item.mode.value=$event" @seek="jump(item,$event)" @inspect="changeMode(item,'debug');jump(item,$event)" />
        <LessonPlayback :timeline="item.lesson.value.events" :mode="item.playbackMode.value" :index="item.index.value" :max="item.max.value"
          :speed="item.speed.value" :line="item.sourceLine.value" :playing="item.playing.value || synchronized"
          compact @mode="changeMode(item,$event)" @seek="(position,step)=>jump(item,position,step)" @toggle="independent(item)" />
        <p v-if="item.trace.value?.error" class="feedback error" role="alert">{{ item.trace.value.error.message }}</p>
        <div v-if="item.trace.value" class="padded stack compact"><strong>当前步骤输出</strong><pre class="output">{{ item.frame.value?.state.stdout || '此步骤尚无输出。' }}</pre><strong>最终输出</strong><pre class="output">{{ item.trace.value.stdout || '无输出' }}</pre></div>
      </section>
    </div>
    <section v-if="a.trace.value || b.trace.value" class="surface padded stack metrics"><h2 class="section-title">执行事件统计</h2><p class="small muted">统计只包含所选输入下采集到的事件。比较和交换只计入已识别的操作，执行行事件数属于这次运行的轨迹计数。</p><table class="data-table"><thead><tr><th>指标</th><th>程序 A</th><th>程序 B</th></tr></thead><tbody><tr v-for="(name,key) in labels" :key="key"><td>{{ name }}</td><td>{{ a.trace.value ? a.counts.value[key] : '—' }}</td><td>{{ b.trace.value ? b.counts.value[key] : '—' }}</td></tr></tbody></table></section>
  </div>
</template>
<style scoped>
.compare-input{margin-bottom:16px}.compare-columns{display:grid;grid-template-columns:1fr 1fr;gap:16px}.pane{min-width:0;overflow:hidden}.pane h2{font-size:1.2rem}.pane select{max-width:62%}.preview-source{height:170px;overflow:auto;background:var(--subtle);border-block:1px solid var(--line)}.custom-code{height:170px;border-radius:0}.compare-viz{height:auto;border-bottom:1px solid var(--line)}.output{background:var(--subtle);padding:8px 11px;border-radius:9px;max-height:130px;overflow:auto}.metrics{margin-top:16px}.metrics h2{margin:0}@media(max-width:720px){.compare-columns{grid-template-columns:1fr}}
.compare-description{display:block;width:calc(100% - 24px);margin:0 12px 8px}
</style>

