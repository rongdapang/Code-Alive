<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { BookOpen, Braces, ChevronDown, CodeXml, Download, FileUp, Focus, History, Layers3, ListFilter, LoaderCircle, Play, Save, Terminal, X } from 'lucide-vue-next'
import { codeFileExtensions, codeLanguages, download, exportJson, languageChoices, languageFromFile, readLocal, writeLocal } from '../domain'
import { faultHint } from '../visualization/state'
import { useAuth, useNotices } from '../stores'
import { useStudio } from '../composables/useStudio'
import VisualPanel from '../components/VisualPanel.vue'
import LessonPlayback from '../scenes/LessonPlayback.vue'
import SceneMapping from '../scenes/SceneMapping.vue'
import { sceneCatalog } from '../scenes/sceneCatalog'
import type { QueenMapping } from '../scenes/types'
import RunMonitor from '../components/RunMonitor.vue'
import type { SceneSchema } from '../composition/schema'
const CodeEditor = defineAsyncComponent(() => import('../components/CodeEditor.vue'))
const CompositionEditor = defineAsyncComponent(() => import('../composition/CompositionEditor.vue'))
const auth = useAuth(), notice = useNotices()
const { project, projectId, replayId, busy, running, stale, recording, savedRecord, saveState,
  savedError, loadError, catalogError, startError, examples, lineSelection, breakpoints, available, view,
  currentRun, error, flag, status, focusedLineEvents, activeEvent, sourceLine, playerProps, events, index, playing, speed, max,
  lesson, sceneConfig, inspectRaw, playbackMode,
  getExamples, switchPage, generate, lineClick, toggleBreak, fromExample, save, record, stopRun, play, pause, seek, next, controls } = useStudio()
const canExecute = computed(() => project.value.language === 'python')
const sourceAccept = [...codeFileExtensions, '.txt', 'text/plain'].join(',')
const shell = ref<HTMLElement>(), board = ref<HTMLElement>(), inputField = ref<HTMLTextAreaElement>()
const sourceFile = ref<HTMLInputElement>(), sourceEditor = ref<{ focus?: () => void }>()
const split = ref(33), mobile = ref('代码'), inputOpen = ref(false), monitorOpen = ref(false), focus = ref(false)
const motion = ref(false), tour = ref(-1)
const customOpen=ref(false)
const problem=computed({
  get:()=>sceneConfig.value.problem??'',
  set:(value:string)=>{project.value.visualization_config={...project.value.visualization_config,problem:value}},
})
watch(busy, value=>{if(value) customOpen.value=false})
function openCustom() { pause();customOpen.value=!customOpen.value }
function applyComposition(schema:SceneSchema) {
  project.value.visualization_config={...project.value.visualization_config,view:'custom',preferred:false,sceneSchema:{...schema,problem:problem.value||schema.problem}}
  playbackMode.value='teaching'
  const first=lesson.value.events[0]?.anchor
  if (first!==undefined && index.value<first) seek(first)
  mobile.value='动画'
  customOpen.value=false
}
async function saveComposition(schema:SceneSchema) { applyComposition(schema);await save() }
watch(focus, enabled => { if (enabled) { mobile.value='动画'; playbackMode.value='teaching' } })
function updateMapping(queenMapping:QueenMapping) { project.value.visualization_config={...project.value.visualization_config,queenMapping} }
function confirmScene() {
  const possible=lesson.value.suggestion
  if (!possible) return
  project.value.visualization_config={...project.value.visualization_config,view:possible.kind,preferred:false,
    ...(possible.kind==='sorting'?{series:possible.variable}:{queenMapping:{positions:possible.variable,size:'',dimension:possible.dimension??8,row:'',candidate:'',check:'',empty:'negative',oneBased:false}})}
  playbackMode.value='teaching'
}
const tourMessages = [
  '在源代码区选择语言，或用“选择示例”载入一份可运行的 Python 代码。',
  '打开“测试输入”。程序每调用一次 input()，会读取这里的一行。',
  '选择“生成演示”，由浏览器运行程序并采集执行轨迹。',
  '使用底部时间轴播放、暂停、回退，或跳到任意事件。',
  '打开状态监视器查看变量、调用栈和控制台。',
  '选择“保存项目”。登录后即可在“我的项目”重新打开。',
]
const showIntro = ref(auth.prefs.show_tips && !readLocal('ca-tour-dismissed',false))
const presets=ref(readLocal<Record<string,string>>('ca-test-inputs',{}))
const dark = ref(document.documentElement.dataset.theme==='dark')
const themed = new MutationObserver(() => { dark.value = document.documentElement.dataset.theme==='dark' })
let motionTimer: ReturnType<typeof setTimeout> | undefined
function stepTo(position: number, animate = false) {
  clearTimeout(motionTimer)
  if (animate) next(position < index.value ? -1 : 1)
  else seek(position)
  motion.value=animate
  if (animate) motionTimer=setTimeout(()=>{motion.value=false},420)
}
const step = (delta: number) => stepTo(index.value+delta,true)
watch(playing, value => { if (!value) { clearTimeout(motionTimer); motion.value=false } }, {flush:'sync'})
async function run() {
  if (project.value.source_code.trim() && matchMedia('(max-width:760px)').matches) mobile.value='动画'
  const result = await generate()
  if (startError.value) sourceEditor.value?.focus?.()
  if (result?.error?.type==='EOFError') { inputOpen.value=true; await nextTick(); inputField.value?.focus() }
}
async function importSource(event: Event) {
  const input = event.target as HTMLInputElement, file = input.files?.[0]
  input.value = ''
  if (!file) return
  if (file.size>65536) { notice.show('代码文件不得超过 64 KB。','error'); return }
  const target = project.value
  try {
    const text = await file.text()
    if (project.value !== target) return
    target.source_code = text
    target.language = languageFromFile(file.name) ?? target.language
  } catch { notice.show('无法读取文件，请重新选择。','error') }
}
function saveInput() {
  const label = window.prompt('给这组测试输入命名')
  if (!label?.trim()) return
  presets.value={...presets.value,[label.trim().slice(0,48)]:project.value.test_input}
  writeLocal('ca-test-inputs',presets.value)
  notice.show('已保存常用输入')
}
function loadInput(event: Event) { const select=event.target as HTMLSelectElement; if(select.value) project.value.test_input=presets.value[select.value]; select.value='' }
function beginTour() { tour.value=0; showIntro.value=false; mobile.value='代码' }
function finishTour() { tour.value=-1; showIntro.value=false; writeLocal('ca-tour-dismissed',true) }
function advanceTour() {
  if (tour.value>=tourMessages.length-1) { finishTour(); return }
  tour.value++
  if (tour.value===1) inputOpen.value=true
  if (tour.value===4) { monitorOpen.value=true; mobile.value='状态' }
}
function keys(event: KeyboardEvent) {
  if (event.key==='Escape') { focus.value=false; return }
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase()==='s') { event.preventDefault(); void save(); return }
  if ((event.target as HTMLElement | null)?.closest('input,select,textarea,button,a,[role=button],[contenteditable],.monaco-editor')) return
  if (!currentRun.value) return
  const actions: Record<string,()=>void> = { ' ':controls,ArrowLeft:()=>step(-1),ArrowRight:()=>step(1),Home:()=>stepTo(0),End:()=>stepTo(max.value) }
  if (actions[event.key]) { event.preventDefault(); actions[event.key]() }
}
async function fullscreen() {
  try { if (document.fullscreenElement) await document.exitFullscreen(); else await shell.value?.requestFullscreen() }
  catch { focus.value=!focus.value; notice.show('已切换专注视图') }
}
let drag: number | null = null
function startResize(event: PointerEvent) {
  if (event.button!==0) return
  drag=event.pointerId
  ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
}
function moveResize(event: PointerEvent) {
  const rect=board.value?.getBoundingClientRect()
  if (drag===event.pointerId && rect) split.value=Math.max(26,Math.min(68,(event.clientX-rect.left)/rect.width*100))
}
onMounted(()=>{window.addEventListener('keydown',keys); themed.observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']})})
onUnmounted(()=>{clearTimeout(motionTimer);window.removeEventListener('keydown',keys);themed.disconnect()})
</script>
<template>
  <div ref="shell" class="studio" :class="{focused:focus,'editing-scene':customOpen && !focus}" aria-label="代码实验室">
    <div class="studio-toolbar">
      <div class="row compact project-title"><span class="project-icon"><CodeXml :size="19" /></span><div><div class="row compact"><input v-model="project.name" maxlength="100" class="title-input" aria-label="项目名称" :readonly="!!replayId" /><span class="badge" :class="{ 'status-good':flag==='已保存','status-bad':flag==='保存失败' }" role="status">{{ replayId ? '历史快照' : flag }}</span></div><p class="small muted">代码实验室 <span v-if="replayId"> · 只读回放</span></p></div></div>
      <div class="toolbar wrap-row">
        <select :disabled="busy" aria-label="选择示例" value="" @change="fromExample(($event.target as HTMLSelectElement).value);($event.target as HTMLSelectElement).value=''"><option value="">选择示例</option><option value="demo">冒泡排序 · 快速示例</option><option v-for="example in examples" :key="example.id" :value="example.id">{{ example.name }}</option></select>
        <button class="button button-outline" :aria-expanded="inputOpen" @click="inputOpen=!inputOpen"><ListFilter :size="16" /> 测试输入</button>
        <button v-if="!replayId && !focus" class="button button-outline" :aria-expanded="customOpen" :disabled="busy || !!loadError" @click="openCustom"><Layers3 :size="16" /> 自定义演示</button>
        <button v-if="!replayId" class="button button-primary" :disabled="running || busy || !available || !canExecute || !!loadError" @click="run"><LoaderCircle v-if="running" :size="17" class="spin" /><Play v-else :size="16" fill="currentColor" /> {{ running ? '正在生成' : '生成演示' }}</button>
        <button v-if="!replayId" class="button button-outline" :disabled="busy || saveState==='saving' || !!loadError" @click="save()"><Save :size="16" /> 保存项目</button>
        <details class="drop"><summary class="icon-button" aria-label="更多选项" title="更多选项"><ChevronDown :size="19" /></summary><div class="popup" @click="($event.currentTarget as HTMLElement).closest('details')?.removeAttribute('open')">
          <button v-if="!replayId" @click="sourceFile?.click()"><FileUp :size="16" /> 导入源代码文件</button>
          <button @click="download((project.name||'experiment')+codeLanguages[project.language].extension,project.source_code)"><Download :size="16" /> 下载源代码</button>
          <button :disabled="!currentRun" @click="exportJson('execution-trace',currentRun)"><Download :size="16" /> 导出轨迹 JSON</button>
          <button v-if="!replayId" :disabled="!currentRun || running || recording || !!savedRecord || !currentRun.events.length" @click="record"><History :size="16" /> {{ savedRecord ? '记录已保存' : '保存演示记录' }}</button>
          <RouterLink v-if="replayId" to="/history"><History :size="16" /> 返回演示记录</RouterLink>
          <RouterLink to="/settings">调整编辑器字体</RouterLink><button @click="beginTour"><BookOpen :size="16" /> 新手引导</button>
        </div></details>
        <button class="icon-button focus-toggle" title="专注模式" aria-label="专注模式" :aria-pressed="focus" @click="focus=!focus"><Focus :size="18" /></button>
      </div>
      <input ref="sourceFile" type="file" :accept="sourceAccept" hidden @change="importSource" />
    </div>
    <p v-if="catalogError && !focus" class="feedback warn toolbar-notice">{{ catalogError }} <button class="button button-quiet" @click="getExamples">重试加载案例</button></p>
    <p v-if="!available" class="feedback warn toolbar-notice">请从支持隔离执行的 HTTPS 入口或本机地址运行 Python。</p>
    <p v-if="savedError" class="feedback error toolbar-notice" role="alert">{{ savedError }} <button v-if="saveState==='failed'" class="button button-quiet" @click="save()">重新保存</button></p>
    <div v-if="loadError" class="feedback error toolbar-notice" role="alert">{{ loadError }} <button class="button button-quiet" @click="switchPage">重试</button> <RouterLink to="/studio?new=1">新建实验</RouterLink></div>
    <div v-if="showIntro && !focus && !replayId" class="intro-strip row wrap-row compact"><BookOpen :size="16" class="blue" /><span class="small">第一次来到实验室？</span><button class="button button-quiet" @click="beginTour">开始引导</button><button class="icon-button" aria-label="跳过引导" title="跳过引导" @click="finishTour"><X :size="15" /></button></div>
    <div v-if="tour>=0" class="tour feedback row wrap-row" role="status"><strong>新手引导 {{ tour+1 }}/{{ tourMessages.length }}</strong><span class="grow">{{ tourMessages[tour] }}</span><button class="button button-outline" @click="advanceTour">{{ tour===tourMessages.length-1?'完成':'下一项' }}</button><button class="button button-quiet" @click="finishTour">结束引导</button></div>
    <section v-if="inputOpen && !focus" class="input-panel surface"><label class="field"><span>测试输入</span><textarea ref="inputField" v-model="project.test_input" :readonly="!!replayId" class="mono" rows="3" aria-label="测试输入内容" placeholder="每次 input() 读取这里的一行"></textarea></label><div v-if="!replayId" class="row wrap-row compact"><button class="button button-quiet" @click="project.test_input=''">清空输入</button><button class="button button-outline" @click="saveInput">保存常用输入</button><select aria-label="加载常用输入" @change="loadInput"><option value="">常用输入</option><option v-for="(_value,key) in presets" :key="key">{{ key }}</option></select></div></section>
    <p v-if="!canExecute && !busy" class="feedback toolbar-notice" role="status">
      {{ codeLanguages[project.language].label }} 支持编辑和保存。演示生成支持 Python。
    </p>
    <div v-if="canExecute && (error || startError || stale)" class="feedback error execution-alert" role="alert"><strong v-if="error">{{ error.line ? '第 '+error.line+' 行 · ' : '' }}{{ error.type }}</strong> {{ error?.message || startError || '代码、输入或语言已修改。请重新生成演示。' }} <span v-if="error">{{ error.hint }} {{ faultHint(error.type) }}</span><button v-if="error?.line" class="button button-quiet" @click="lineClick(error.line);mobile='代码'">定位错误行</button></div>
    <div v-else-if="auth.prefs.show_explanation && activeEvent && (!lesson.events.length || playbackMode==='debug')" class="narration row compact"><Braces :size="16" class="blue" /><p>{{ activeEvent.description }}</p><details v-if="activeEvent.detail" class="drop"><summary class="small">事件详情</summary><pre class="popup">{{ JSON.stringify(activeEvent.detail,null,2) }}</pre></details></div>
    <div v-if="!stale && lesson.suggestion && !focus" class="feedback row wrap-row compact">
      <span>{{ lesson.suggestion.reason }}</span>
      <button class="button button-outline" @click="confirmScene">确认使用{{ sceneCatalog[lesson.suggestion.kind].label }}</button>
    </div>
    <div v-if="!stale && !focus && !replayId && events.length && (view==='queens'||view==='sorting')" class="surface scene-mapping">
      <SceneMapping :events="events" :view="view" :queen-mapping="sceneConfig.queenMapping" :series="sceneConfig.series"
        @map="updateMapping" @series="project.visualization_config={...project.visualization_config,series:$event}" />
    </div>
    <CompositionEditor v-if="customOpen && !focus && !replayId" :events="stale||running?[]:events" :cursor="index" :config="sceneConfig.sceneSchema"
      :recommended="lesson.composition?.origin==='auto'?lesson.composition.schema:undefined" :source="project.source_code" :description="problem"
      :project-id="projectId" :authenticated="!!auth.user" :saving="saveState==='saving'" @close="customOpen=false" @apply="applyComposition" @save="saveComposition" />
    <div class="mobile-tabs tab-list" aria-label="实验室面板"><button v-for="tab in ['代码','动画','状态']" :key="tab" :aria-pressed="mobile===tab" @click="mobile=tab">{{ tab }}</button></div>
    <div ref="board" class="workspace surface" :class="'mobile-'+mobile" :style="{ '--editor-split':split+'%' }">
      <div class="editor-panel">
        <header class="editor-header row between wrap-row">
          <div class="row compact">
            <CodeXml :size="17" class="blue" />
            <strong>源代码</strong>
            <select v-model="project.language" class="editor-language" aria-label="编程语言" :disabled="busy || !!replayId || !!loadError">
              <option v-for="language in languageChoices" :key="language" :value="language">{{ codeLanguages[language].label }}</option>
            </select>
          </div>
          <span v-if="canExecute" class="small muted desktop-gutter">点击行号回看 · 左侧栏设断点</span>
        </header>
        <label class="field problem-field"><span>这段代码在解决什么问题 <span class="muted">（选填）</span></span><input v-model="problem" class="input" maxlength="500" :readonly="!!replayId" placeholder="例如，依次调度一组任务" /></label>
        <div v-if="busy" class="empty" role="status">正在加载实验…</div>
        <CodeEditor v-else ref="sourceEditor" :language="project.language" :source="project.source_code" :line="sourceLine" :error-line="error?.line" :error-message="error?.message" :font="auth.prefs.editor_font_size" :auto-scroll="auth.prefs.auto_scroll" :dark="dark" :breakpoints="breakpoints" :read-only="!!replayId || !!loadError" @source="project.source_code=$event" @line="lineClick" @breakpoint="toggleBreak" />
        <div v-if="lineSelection" class="line-events row wrap-row compact"><span class="small">第 {{ lineSelection }} 行</span><select v-if="focusedLineEvents.length" aria-label="此行的执行事件" :value="index" @change="stepTo(Number(($event.target as HTMLSelectElement).value))"><option v-for="{event,position} in focusedLineEvents" :key="event.step" :value="position">事件 {{ event.step }} · {{ event.type }}</option></select><span v-else class="small muted">本次轨迹未执行此行</span><button class="icon-button" title="关闭行记录" aria-label="关闭行记录" @click="lineSelection=0"><X :size="15" /></button></div>
      </div>
      <div class="splitter" role="separator" tabindex="0" aria-label="调整代码区宽度" aria-orientation="vertical" :aria-valuenow="Math.round(split)" aria-valuemin="26" aria-valuemax="68" @pointerdown="startResize" @pointermove="moveResize" @pointerup="drag=null" @lostpointercapture="drag=null" @keydown.left.stop.prevent="split=Math.max(26,split-3)" @keydown.right.stop.prevent="split=Math.min(68,split+3)"></div>
      <div class="animation-panel"><VisualPanel :event="activeEvent" :events="stale ? [] : events" :cursor="index" :view="view" :debug="playbackMode==='debug' && !focus" :lesson="stale ? {events:[]} : lesson" :running="running" :reduced="auth.prefs.reduced_motion" :animated="playing || motion" @view="project.visualization_config={...project.visualization_config,view:$event,preferred:false}" @seek="stepTo" @inspect="inspectRaw" @example="fromExample('demo')" @fullscreen="fullscreen" /></div>
      <div class="mobile-monitor"><RunMonitor :event="activeEvent" :events="events" :index="index" @seek="stepTo" /></div>
    </div>
    <div v-if="!focus" class="monitor-wrap surface"><button class="monitor-toggle row between" :aria-expanded="monitorOpen" @click="monitorOpen=!monitorOpen"><span class="row compact"><Terminal :size="17" /> 状态监视器</span><ChevronDown :size="16" /></button><RunMonitor v-if="monitorOpen" :event="activeEvent" :events="events" :index="index" @seek="stepTo" /></div>
    <div class="studio-player surface"><div class="player-head row between"><strong>执行时间轴</strong><div class="row compact"><button v-if="currentRun && !running && !replayId && !focus && currentRun.events.length" class="button button-quiet record-button" :disabled="recording || !!savedRecord" @click="record"><History :size="14" /> {{ savedRecord ? '记录已保存' : '保存演示记录' }}</button><span class="badge" :class="{ 'badge-blue':running, 'status-good':currentRun?.status==='success','status-bad':!!error }" role="status">{{ status }}</span></div></div>
      <LessonPlayback v-bind="playerProps" :timeline="stale?[]:lesson.events" :mode="playbackMode" fullscreen
        @mode="playbackMode=$event" @seek="stepTo" @restart="play(true)" @toggle="controls" @speed="speed=$event" @stop="stopRun" @fullscreen="fullscreen" />
    </div>
  </div>
</template>
<style scoped>
.problem-field{padding:7px 12px 9px;border-bottom:1px solid var(--line);font-size:.78rem;gap:4px}.problem-field input{width:100%;min-height:32px;font-size:.82rem}
.editing-scene .studio-player{position:static}
</style>
<style scoped src="../styles/studio.css"></style>

