<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Box, Braces, Focus, Maximize, Minus, Plus, RotateCcw } from 'lucide-vue-next'
import type { TraceEvent, TraceItem, TraceObject, TraceValue } from '../execution/types'
import { bindings, idOf, inferView, typeText, valueText } from '../visualization/state'
import { viewOptions } from '../domain'
import EntityList from './EntityList.vue'
import SceneStage from '../scenes/SceneStage.vue'
import CompositionStage from '../composition/CompositionStage.vue'
import { resolveLesson, semanticPosition } from '../scenes/algorithmSceneResolver'
import type { Lesson } from '../scenes/types'
import ReferenceGraph from './ReferenceGraph.vue'
const props = defineProps<{ event?: TraceEvent; events: TraceEvent[]; cursor: number; view: string; running?: boolean; reduced?: boolean; animated?: boolean; compact?: boolean; preview?: boolean; lesson?: Lesson; debug?: boolean }>()
const emit = defineEmits<{ view: [string]; seek: [number]; inspect: [number]; example: []; fullscreen: [] }>()
const lesson = computed(()=>props.lesson ?? resolveLesson(props.events,{view:props.view}))
const semanticIndex = computed(()=>semanticPosition(lesson.value.events,props.cursor))
const semantic = computed(()=>props.debug ? undefined : lesson.value.events[semanticIndex.value])
const composition = computed(()=>!props.debug && lesson.value.composition?.events.length ? lesson.value.composition : undefined)
const state = computed(() => props.event?.state)
const variables = computed(() => bindings(state.value))
const variableKey = ref('')
const select = ref<{ id: string; label: string; objectId?: string; item?: string; key?: string }>()
const selected = computed(() => {
  const explicit = variables.value.find(row => row.key === variableKey.value)
  if (explicit) return explicit
  const candidates = variables.value.map(row => ({ row, object: state.value?.objects[idOf(row.value) ?? ''] }))
  const requested = props.view
  const matches = candidates.filter(({ object }) => {
    if (!object) return false
    if (requested === 'graph') return object.type === 'dict' && !!object.items?.length && object.items.every(item => !!state.value?.objects[idOf(item.value) ?? '']?.items)
    if (requested === 'tree' || requested === 'linked') {
      const keys = requested === 'tree' ? ['left','right'] : ['next']
      return !!object.attrs && keys.some(key => key in object.attrs!)
    }
    if (requested === 'matrix') return inferView(undefined, object, state.value) === 'matrix'
    if (requested === 'queue' && candidates.some(entry => entry.object?.type === 'deque')) return object.type === 'deque'
    return ['array','cells','stack','queue'].includes(requested) && !!object.items?.length && ['list','tuple','deque'].includes(object.type)
  })
  if (matches.length && ['tree','linked'].includes(requested)) {
    const children = new Set(Object.values(state.value?.objects ?? {}).flatMap(object =>
      (requested === 'tree' ? ['left','right'] : ['next']).map(key => idOf(object.attrs?.[key]))))
    const root = matches.find(({ object }) => object && !children.has(object.id))
    if (root) return root.row
  }
  return matches[0]?.row ?? candidates.find(entry => entry.object?.items?.length)?.row
    ?? candidates.find(entry => entry.object)?.row ?? variables.value[0]
})
const object = computed(() => state.value?.objects[idOf(selected.value?.value) ?? ''])
const mode = computed(() => props.debug && lesson.value.kind || props.view==='custom' && !props.debug ? 'generic'
  : props.view==='auto' || props.view==='custom' || lesson.value.notice ? inferView(selected.value?.value, object.value, state.value) : props.view)
const zoom = ref(1), pan = ref({ x: 0, y: 0 })
const canvas = ref<HTMLElement>(), content = ref<HTMLElement>()
const gridCanvas = ref<HTMLCanvasElement>()
const links = ref(''), directed = ref(true)
const attributes = computed(() => links.value.trim() ? links.value.split(',').map(part => part.trim()).filter(Boolean) : mode.value === 'tree' ? ['left', 'right'] : ['next', 'prev'])
const activeIndex = computed(() => props.event?.detail?.objectId === object.value?.id ? props.event?.detail?.indices : undefined)
const activeDescription = computed(() => props.event?.type === 'swap' ? '交换' : props.event?.type === 'comparison' ? '比较' : props.event?.type === 'access' ? '访问' : '变化')
const stringItems = computed<TraceItem[]>(() => typeof selected.value?.value === 'string' ? Array.from(selected.value.value.slice(0,100), (value, index) => ({ id: 'char-'+index, value })) : [])
const matrix = computed(() => (object.value?.items ?? []).map(item => state.value?.objects[idOf(item.value) ?? '']))
const isMatrix = computed(() => matrix.value.length > 0 && matrix.value.every(row => !!row?.items))
const historyInfo = computed(() => {
  const focus = select.value
  if (!focus) return
  const lookup = (event: TraceEvent) => {
    if (focus.objectId) {
      const current = event.state.objects[focus.objectId]
      if (!current) return undefined
      if (focus.item) { const index = current.items?.findIndex(item => item.id === focus.item) ?? -1; return index < 0 ? undefined : [index, current.items?.[index]] }
      if (focus.key) return current.attrs?.[focus.key]
      return { type: current.type, items: current.items, attrs: current.attrs }
    }
    return bindings(event.state).find(row => row.key === focus.id)?.value
  }
  let created = -1, modified = -1, previous = ''
  for (let i=0;i<=props.cursor;i++) {
    const event = props.events[i]
    if (!event) continue
    const value = lookup(event)
    if (value === undefined) { previous = ''; continue }
    const serialized = JSON.stringify(value)
    if (created === -1) created = i
    if (serialized !== previous) modified = i
    previous = serialized
  }
  return { created, modified }
})
watch(() => props.events, (_events, before) => { if (!before.length || !props.events.length) { select.value = undefined; variableKey.value = '';reset() } })
watch(composition, () => reset())
watch(variableKey, () => { select.value = undefined; links.value = '' })
function pick(item: TraceItem, slot: number, parent = object.value) {
  select.value = { id: item.id, label: (selected.value?.name ?? '') + '[' + (item.key === undefined ? slot : valueText(item.key)) + '] = ' + valueText(item.value), objectId: parent?.id, item: item.id }
}
function pickNode(id: string, label: string) {
  select.value = { id, label, objectId: state.value?.objects[id] ? id : object.value?.id }
}
function resize(delta: number) { zoom.value = Math.max(.35, Math.min(2.5, Math.round((zoom.value+delta)*100)/100)) }
function reset() { zoom.value = 1; pan.value = { x:0, y:0 } }
function fit() {
  reset()
  if (canvas.value && content.value) zoom.value = Math.min(1, Math.max(.35, (canvas.value.clientWidth-54)/content.value.scrollWidth))
}
let drag: { pointer: number; x: number; y: number } | null = null
function panStart(event: PointerEvent) {
  if (props.compact || semantic.value || composition.value || !event.isPrimary || event.button !== 0 || (event.target as Element).closest('button,[role=button],select,input,summary,a,textarea,label')) return
  drag = { pointer: event.pointerId, x: event.clientX-pan.value.x, y: event.clientY-pan.value.y }
  ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
}
function panMove(event: PointerEvent) {
  if (drag?.pointer === event.pointerId) pan.value = { x: event.clientX-drag.x, y: event.clientY-drag.y }
}
function paintGrid(element: unknown) {
  if (!(element instanceof HTMLCanvasElement) || gridCanvas.value === element) return
  gridCanvas.value = element
  const context = element.getContext('2d')
  if (!context) return
  context.clearRect(0,0,24,24)
  context.fillStyle = '#7792ad45'
  context.beginPath(); context.arc(2,2,0.8,0,2*Math.PI); context.fill()
  const image = element.toDataURL()
  element.parentElement?.style.setProperty('--dots', 'url("'+image+'")')
}

</script>
<template>
  <section class="visual-panel" aria-label="数据实体可视化">
    <div v-if="!preview" class="visual-head row between wrap-row">
      <div class="row compact"><Braces :size="17" class="blue" /><strong>{{ (lesson.kind && !debug) || composition ? '问题场景' : '数据实体' }}</strong><span v-if="event && !semantic && !composition" class="badge">{{ event.scope === '<module>' ? '全局作用域' : event.scope }}</span></div>
      <div class="row compact">
        <select aria-label="可视化视图" :value="lesson.notice?'auto':view" @change="emit('view',($event.target as HTMLSelectElement).value)"><option v-for="[key,label] in viewOptions" :key="key" :value="key">{{ label }}</option></select>
        <button v-if="!compact" class="icon-button" title="全屏展示" aria-label="全屏展示" @click="emit('fullscreen')"><Maximize :size="16" /></button>
      </div>
    </div>
    <p v-if="event && lesson.notice && !debug" class="lesson-notice small muted">{{lesson.notice}}</p>
    <div v-if="event && !preview && !semantic && !composition" class="entity-tools row wrap-row compact">
      <label class="row compact small">观察变量<select v-model="variableKey" aria-label="观察变量"><option value="">自动</option><option v-for="row in variables" :key="row.key" :value="row.key">{{ row.name }} · {{ row.scope }}</option></select></label>
      <label v-if="['tree','linked'].includes(mode)" class="row compact small">引用属性 <input v-model="links" class="input" :placeholder="attributes.join(', ')" aria-label="引用属性" /></label>
      <label v-if="mode==='graph'" class="row compact small"><input v-model="directed" type="checkbox" /> 有向边</label>
    </div>
    <div ref="canvas" class="canvas-board"  :class="{ 'canvas-compact': compact, 'queens-canvas': !!semantic || !!composition }" @pointerdown="panStart" @pointermove="panMove" @pointerup="drag=null" @lostpointercapture="drag=null">
      <canvas :ref="paintGrid" hidden width="24" height="24" aria-hidden="true"></canvas>
      <div v-if="!event" class="empty canvas-empty"><span class="canvas-empty-icon"><Box :size="29" /></span><strong>{{ running ? '正在采集执行轨迹' : mode === 'queens' ? '准备演示皇后棋盘' : '等待第一次可视化' }}</strong><p>{{ running ? '浏览器正在执行 Python，请稍候。' : mode === 'queens' ? '运行后可以观察试放、冲突和回溯。' : '粘贴一段代码，开始你的第一次可视化探索。' }}</p><button v-if="!running && !compact && mode !== 'queens'" class="button button-outline" @click="emit('example')">加载冒泡排序</button></div>
      <div v-else ref="content" class="canvas-content" :style="{ transform: 'translate('+pan.x+'px,'+pan.y+'px) scale('+zoom+')' }">
        <CompositionStage v-if="composition" :lesson="composition" :semantic="semantic" :raw="event" :events="events" :animated="animated" :reduced="reduced" @inspect="emit('inspect',$event)" />
        <SceneStage v-else-if="semantic" :key="semantic.frame.kind" :semantic="semantic" :timeline="lesson.events" :semantic-index="semanticIndex"
          :events="events" :raw="events[semantic.anchor]" :reduced="reduced" :animated="animated" @seek="emit('seek',$event)" @inspect="emit('inspect',$event)" />
        <div v-else-if="(lesson.kind || lesson.composition) && !lesson.events.length && !debug" class="feedback lesson-fallback">
          {{lesson.composition?.error || '当前轨迹缺少这个场景需要的数据，正在显示通用快照。'}}<button class="button button-quiet" @click="emit('view','generic')">切换通用视图</button>
        </div>
        <div v-if="!semantic && !composition && mode==='call'" class="call-visual stack compact">
          <p v-if="!state?.frames.length" class="muted small">当前没有活动栈帧。</p>
          <div v-for="(frame,i) in [...(state?.frames ?? [])].reverse()" :key="frame.id" class="frame-tile" :class="{ current: i===0 }"><strong>{{ frame.name }}</strong><span>第 {{ frame.line }} 行 · {{ frame.id }}</span><div class="small mono">{{ Object.entries(frame.locals).map(([name,value])=>name+'='+valueText(value)).join(' · ') || '无局部变量' }}</div></div>
        </div>
        <template v-else-if="!semantic && !composition && selected && state">
          <div class="entity-title"><span class="mono">{{ selected.name }}</span><span class="badge">{{ typeText(selected.value, state) }}</span><span v-if="object?.truncated" class="small muted">仅展示快照中已采集内容</span></div>
          <EntityList v-if="object?.items && ['array','cells','stack','queue'].includes(mode)" :items="object.items" :mode="mode" :action="activeDescription" :active="activeIndex" :selected="select?.id" :reduced="reduced" :animated="animated" :compact="compact" @select="pick" />
          <EntityList v-else-if="mode==='string'" :items="stringItems" mode="cells" :selected="select?.id" :reduced="reduced" :compact="compact" @select="pick" />
          <div v-else-if="mode==='matrix' && isMatrix" class="matrix-grid">
            <div v-for="(row,i) in matrix" :key="object?.items?.[i]?.id" class="matrix-row"><small>{{ i }}</small><button v-for="(item,j) in row?.items" :key="item.id" class="matrix-cell" :class="{ hit: event.detail?.objectId===row?.id && event.detail?.indices?.includes(j) }" :aria-label="'行 '+i+' 列 '+j+' 值 '+valueText(item.value)" :aria-pressed="select?.id===item.id" @click="pick(item,j,row)">{{ valueText(item.value) }}</button></div>
          </div>
          <ReferenceGraph v-else-if="object && ['linked','tree','graph'].includes(mode)" :object="object" :state="state" :mode="mode" :attributes="attributes" :directed="directed" :active="event.detail?.objectId" :selected="select?.id" @select="pickNode" />
          <div v-else-if="object" class="stack">
            <p v-if="mode!=='generic'" class="feedback">该值不符合当前专用视图，已显示通用数据。</p>
            <div v-if="object.items?.length" class="kv-grid"><button v-for="(item,i) in object.items" :key="item.id" class="kv-tile" :aria-pressed="select?.id===item.id" :class="{ hit: event.detail?.objectId===object.id && event.detail?.key!==undefined && valueText(event.detail.key)===valueText(item.key) }" @click="pick(item,i)"><span>{{ item.key === undefined ? '['+i+']' : valueText(item.key) }}</span><strong>{{ valueText(item.value) }}</strong></button></div>
            <div v-if="object.attrs && Object.keys(object.attrs).length" class="kv-grid"><button v-for="(val,key) in object.attrs" :key="key" class="kv-tile" :aria-pressed="select?.key===key" @click="select={id:String(key),label:String(key)+' = '+valueText(val),key:String(key),objectId:object.id}"><span>{{ key }}</span><strong>{{ valueText(val) }}</strong></button></div>
            <p v-if="!object.items?.length && !Object.keys(object.attrs ?? {}).length" class="muted small">当前对象没有已采集的成员。</p>
            <ReferenceGraph v-if="Object.values(object.attrs ?? {}).some(idOf) || object.items?.some(item=>idOf(item.value))" :object="object" :state="state" mode="generic" :attributes="[]" :directed="true" :selected="select?.id" @select="pickNode" />
          </div>
          <div v-else class="kv-grid"><button v-for="row in variables" :key="row.key" class="kv-tile" :class="{hit:event.detail?.name===row.name}" :aria-pressed="select?.id===row.key" @click="select={id:row.key,label:row.name+' = '+valueText(row.value)}"><span>{{ row.name }} · {{ row.scope }}</span><strong>{{ valueText(row.value) }}</strong></button></div>
        </template>
        <p v-else-if="!semantic && !composition" class="muted small canvas-empty">此步骤尚未创建可显示的变量。</p>
      </div>
      <div v-if="event && !compact && !preview && !semantic && !composition" class="canvas-tools row compact" @pointerdown.stop>
        <button class="icon-button" title="缩小" aria-label="缩小" @click="resize(-.2)"><Minus :size="16" /></button><span class="small mono">{{ Math.round(zoom*100) }}%</span><button class="icon-button" title="放大" aria-label="放大" @click="resize(.2)"><Plus :size="16" /></button><button class="icon-button" title="适应窗口" aria-label="适应窗口" @click="fit"><Focus :size="16" /></button><button class="icon-button" title="还原视图" aria-label="还原视图" @click="reset"><RotateCcw :size="15" /></button>
      </div>
    </div>
    <div v-if="select && !preview && !semantic && !composition" class="entity-detail row wrap-row compact">
      <strong class="mono small break">{{ select.label }}</strong>
      <button v-if="historyInfo && historyInfo.created>=0" class="button button-quiet" @click="emit('seek',historyInfo.created)">首次观测 · {{ events[historyInfo.created]?.line || '—' }} 行</button>
      <button v-if="historyInfo && historyInfo.modified>=0" class="button button-quiet" @click="emit('seek',historyInfo.modified)">最近变化 · {{ events[historyInfo.modified]?.line || '—' }} 行</button>
      <span v-if="!historyInfo || historyInfo.created<0" class="small muted">可在当前对象视图中查看该值。</span>
    </div>
  </section>
</template>
<style scoped>
.visual-panel{display:flex;flex-direction:column;min-width:0;min-height:0;height:100%;background:var(--surface)}
.lesson-notice{margin:0;padding:7px 14px;border-bottom:1px solid var(--line)}
.visual-head,.entity-tools,.entity-detail{padding:8px 15px;border-bottom:1px solid var(--line)}.visual-head strong{font-size:.92rem}.entity-tools{color:var(--muted);padding-block:6px}.visual-panel select,.entity-tools .input{font-size:.79rem;min-height:32px;padding-block:4px}.entity-tools .input{width:111px}.entity-detail{border-bottom:0;border-top:1px solid var(--line);padding-block:3px}.entity-detail .button{min-height:32px;font-size:.76rem;padding:5px 10px}
.canvas-board{position:relative;min-height:260px;flex:1;overflow:auto;display:grid;place-items:center;background-color:var(--subtle);background-image:var(--dots,none);isolation:isolate;padding:32px 20px 56px;touch-action:pan-y}
.queens-canvas{padding:14px 15px 18px;place-items:start center}.queens-canvas .canvas-content{width:min(100%,750px);justify-items:stretch}.canvas-compact{min-height:250px;padding:24px 12px}.canvas-content{transform-origin:center;display:grid;justify-items:center;min-width:0;width:max-content;max-width:100%;gap:16px;padding:2px 6px}.canvas-content>div{max-width:100%}.canvas-content>.stack{justify-items:center}.entity-title{display:flex;gap:8px;align-items:center;justify-content:center;font-weight:650;flex-wrap:wrap;text-align:center}.canvas-empty{padding:16px;max-width:100%}.canvas-empty-icon{display:grid;place-items:center;width:57px;height:57px;border-radius:15px;background:var(--blue-bg);margin-bottom:6px}.canvas-empty p{font-size:.86rem}.canvas-empty strong{font-size:1.03rem}
.canvas-tools{position:sticky;bottom:-45px;grid-row:2;justify-self:end;z-index:1;background:var(--surface);border:1px solid var(--line);border-radius:10px;padding:2px 4px}.canvas-tools .icon-button{width:29px;min-width:29px;height:29px}.canvas-tools .small{font-size:.7rem;color:var(--muted)}
.kv-grid,.matrix-grid{display:grid;gap:7px}.kv-grid{grid-template-columns:repeat(3,minmax(70px,130px))}.kv-tile,.matrix-cell{border:1px solid var(--strong-line);background:var(--surface);border-radius:9px;min-height:42px;padding:5px 9px;text-align:left;overflow-wrap:anywhere}.kv-tile span,.kv-tile strong{display:block}.kv-tile span{color:var(--muted);font-size:.72rem}.kv-tile strong,.matrix-cell{font: .85rem/1.5 var(--mono)}.matrix-row{display:flex;align-items:center;gap:5px}.matrix-row small{min-width:21px;text-align:center;color:var(--muted)}.matrix-cell{text-align:center;min-width:44px}.hit,.kv-tile[aria-pressed=true],.matrix-cell[aria-pressed=true]{border-color:var(--blue);background:var(--blue-bg)}
.frame-tile{width:min(360px,100%);min-width:170px;padding:10px 12px;border:1px solid var(--line);background:var(--surface);border-radius:10px}.frame-tile.current{border-color:var(--blue);background:var(--blue-bg)}.frame-tile span{display:block;font-size:.76rem;color:var(--muted)}.frame-tile .mono{overflow-wrap:anywhere}.call-visual{max-width:100%}
@media(max-width:490px){.canvas-board{padding-inline:8px}.visual-head,.entity-tools,.entity-detail{padding-inline:8px}.kv-grid{grid-template-columns:repeat(2,minmax(68px,110px))}}
</style>

