<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { Binary, Braces, ChartNoAxesColumnIncreasing, ChevronRight, CircleDot, CodeXml, GitBranch, Layers3, Play, Route, ScanLine, Workflow } from 'lucide-vue-next'
import { bubbleSource, type Algorithm, type Collection } from '../domain'
import { api } from '../services'
import { startExecution } from '../execution/client'
import type { ExecutionSession } from '../execution/types'
import { usePlayback } from '../playback/usePlayback'
import { useAuth } from '../stores'
import CodeSnippet from '../components/CodeSnippet.vue'
import VisualPanel from '../components/VisualPanel.vue'
import LessonPlayback from '../scenes/LessonPlayback.vue'
import { resolveLesson, semanticPosition } from '../scenes/algorithmSceneResolver'
const auth = useAuth()
const { trace, frame, events, index, max, playing, speed, seek, next, load, controls, playbackMode } = usePlayback(
  auth.prefs.playback_speed,undefined,()=>lesson.value.events.map(entry=>entry.anchor),
)
const loading = ref(true)
const catalog=ref<Algorithm[]>([])
const selected=ref<Algorithm>()
const problem = ref('')
let run: ExecutionSession | undefined
let alive=true
const source=computed(()=>selected.value?.source_code??bubbleSource)
const mode=computed(()=>selected.value?.visualization_type??'sorting')
const lesson=computed(()=>resolveLesson(events.value,{view:mode.value,preferred:true},trace.value?.analysis))
const line=computed(()=>playbackMode.value==='teaching'
  ? lesson.value.events[semanticPosition(lesson.value.events,index.value)]?.line??frame.value?.line : frame.value?.line)
const features = [
  { icon: ScanLine, title: '真实运行', text: '粘贴自己的 Python 代码和测试输入。每一步来自真正的程序执行。' },
  { icon: Workflow, title: '三向联动', text: '源代码、数据实体和执行时间轴同步更新。点选实体即可追溯来源。' },
  { icon: Route, title: '随时回看', text: '暂停、单步、回退，沿着轨迹重新观察每一次状态变化。' },
]
const structures = [
  { icon: ChartNoAxesColumnIncreasing, name: '数组', text: '比较与位置交换', id: 'bubble-sort' }, { icon: GitBranch, name: '链表', text: '节点与引用连接', id: 'linked-list' },
  { icon: Workflow, name: '二叉树', text: '父子关系与遍历', id: 'binary-tree' }, { icon: Route, name: '图', text: '邻接表与搜索过程', id: 'bfs' },
  { icon: Layers3, name: '递归', text: '参数、返回值与栈帧', id: 'factorial' }, { icon: Binary, name: '动态规划', text: '二维表与状态更新', id: 'knapsack' },
]
async function prepare(id:string) {
  selected.value=catalog.value.find(item=>item.id===id)
  run?.stop()
  load(null)
  playbackMode.value='teaching'
  loading.value = true
  problem.value = ''
  const session = startExecution(source.value,selected.value?.default_input??'')
  run = session
  const trace = await session.promise
  if (run !== session) return
  loading.value = false
  problem.value = trace.error?.message ?? ''
  load(trace)
  const observed=lesson.value.events.find(event=>event.frame.action==='swap')??lesson.value.events[0]
  const first=trace.events.findIndex(event=>event.type==='line_before')
  seek(trace.error?Math.max(0,trace.events.length-1):Math.max(0,observed?.anchor??first))
}
onMounted(async()=>{
  try {
    const result=await api<Collection<Algorithm>>('/algorithms?limit=100')
    if (!alive) return
    catalog.value=result.items
  } catch { /* A local example also works without the catalog service. */ }
  if (alive) void prepare('')
})
function move(position:number,step=false) {
  if (step) next(position<index.value?-1:1)
  else seek(position)
}
onUnmounted(() => { alive=false;run?.stop(); run=undefined })
</script>
<template>
  <div class="home">
    <section class="hero">
      <div class="hero-inner">
        <div class="intro">
          <p class="hero-label"><CodeXml :size="16" /> 代码生命体 · 交互式 Python 学习</p>
          <h1>让代码，<br/><span>跃然眼前。</span></h1>
          <p class="hero-description">从一行代码，到每一次数据变化。<br class="desktop-break"/>看见程序运行的每一个瞬间。</p>
          <div class="row wrap-row hero-actions">
            <RouterLink class="button button-primary" to="/studio"><Play :size="16" fill="currentColor" /> 开始可视化</RouterLink>
            <RouterLink class="button button-outline" to="/explore">探索算法 <ChevronRight :size="16" /></RouterLink>
          </div>
        </div>
        <div class="demo surface raised" aria-label="交互演示">
          <header class="demo-head row between">
            <div class="row"><span class="demo-icon"><Braces :size="17" /></span>
              <select v-if="catalog.length" aria-label="首页演示案例" :value="selected?.id??''" @change="prepare(($event.target as HTMLSelectElement).value)">
                <option value="">冒泡排序 · 快速示例</option>
                <option v-for="item in catalog" :key="item.id" :value="item.id">{{item.name}}</option>
              </select><strong v-else>冒泡排序</strong>
            </div>
            <span class="live-badge" :class="{ inactive: loading || problem }"><CircleDot :size="13" /> {{ loading ? '正在加载' : problem ? '执行异常' : '真实执行轨迹' }}</span>
          </header>
          <div class="demo-work">
            <section class="demo-code"><div class="demo-cap">源代码 <span class="mono">PYTHON</span></div><CodeSnippet :source="source" :line="line" :auto-scroll="true" /></section>
            <VisualPanel :event="frame" :events="events" :cursor="index" :view="mode" :lesson="lesson" :debug="playbackMode==='debug'"
              :running="loading" :reduced="auth.prefs.reduced_motion" :animated="playing" compact preview
              @seek="seek" @inspect="playbackMode='debug';seek($event)" />
          </div>
          <p v-if="problem" class="feedback error" role="alert">{{problem}}</p>
          <LessonPlayback :timeline="lesson.events" :mode="playbackMode" :index="index" :max="max" :line="line" :speed="speed"
            :playing="playing" compact @mode="playbackMode=$event" @seek="move" @toggle="controls" />
        </div>
      </div>
    </section>
    <section class="home-features">
      <div class="wrap">
        <div class="section-intro"><h2>从代码到可见的过程</h2><p>用一次运行，把源代码和它产生的变化连起来。</p></div>
        <div class="feature-line">
          <article v-for="feature in features" :key="feature.title"><span class="feature-icon"><component :is="feature.icon" :size="22" /></span><h3>{{ feature.title }}</h3><p>{{ feature.text }}</p></article>
        </div>
      </div>
    </section>
    <section class="structure-band">
      <div class="wrap structure-layout"><div><h2>从数组到动态规划</h2><p>在不同视图里观察同一类变化，或切回通用对象查看引用关系。</p></div><div class="structure-links"><RouterLink v-for="item in structures" :key="item.name" :to="'/explore/'+item.id"><component :is="item.icon" :size="19" /><span><strong>{{ item.name }}</strong><small>{{ item.text }}</small></span><ChevronRight :size="15" /></RouterLink></div></div>
    </section>
    <footer class="home-footer">
      <div class="wrap"><RouterLink class="brand" to="/"><CodeXml :size="22" class="blue" />Code Alive</RouterLink><nav aria-label="页脚"><RouterLink to="/learn#about">产品介绍</RouterLink><RouterLink to="/learn">使用帮助</RouterLink><RouterLink to="/learn#engine">技术说明</RouterLink><RouterLink to="/learn#about">关于项目</RouterLink><RouterLink to="/learn#privacy">隐私说明</RouterLink><RouterLink to="/learn#oss">开源组件</RouterLink></nav></div>
    </footer>
  </div>
</template>
<style scoped>
.hero{background-color:var(--subtle);background-image:radial-gradient(ellipse at 63% 38%,transparent 10%,var(--subtle) 80%),linear-gradient(#7792db12 1px,transparent 1px),linear-gradient(90deg,#7792db12 1px,transparent 1px);background-size:100% 100%,34px 34px,34px 34px}
.hero-inner{width:min(1264px,calc(100% - 72px));margin:auto;display:grid;grid-template-columns:minmax(315px,.82fr) minmax(0,1.24fr);align-items:center;gap:clamp(28px,4vw,70px);padding:82px 0 88px;min-height:584px}
.hero-label{display:inline-flex;align-items:center;gap:7px;color:var(--blue-ink);font-weight:700;font-size:.83rem;background:var(--blue-bg);border-radius:999px;padding:6px 11px;margin-bottom:23px;white-space:nowrap}
.intro h1{font-size:clamp(3rem,5.1vw,4.65rem);font-weight:850;letter-spacing:-.085em;line-height:1.09}.intro h1 span{color:var(--blue-ink)}.hero-description{color:var(--muted);font-size:clamp(1.02rem,1.45vw,1.25rem);line-height:1.8;margin:22px 0 25px}.hero-actions{gap:11px}.hero-actions .button{min-height:48px;padding-inline:21px}
.demo{border-radius:18px;overflow:hidden;min-width:0;box-shadow:0 22px 60px #2851981c,0 3px 10px #2851980a}.demo-head{padding:16px 19px;border-bottom:1px solid var(--line)}.demo-head strong{font-size:.97rem}.demo-filename{font-size:.68rem;color:var(--muted);margin-top:2px}.demo-icon{display:grid;place-items:center;width:37px;height:37px;color:var(--blue-ink);border-radius:9px;background:var(--blue-bg)}
.live-badge{background:#e9f7ef;color:#1a6940;border-radius:999px;padding:4px 9px;display:inline-flex;align-items:center;gap:6px;font-size:.72rem;font-weight:650;white-space:nowrap}.live-badge.inactive{background:var(--subtle);color:var(--muted)}
.demo-work{display:grid;grid-template-columns:.96fr 1fr;border-bottom:1px solid var(--line);min-height:239px}.demo-work section{min-width:0}.demo-code{background:var(--subtle);border-right:1px solid var(--line)}.demo-cap{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:10px 13px;border-bottom:1px solid var(--line);color:var(--muted);font-size:.74rem;font-weight:650}.demo-cap .mono{font-size:.65rem}.demo-code :deep(.snippet){font-size:.71rem}.demo-code :deep(.line-no){width:28px;min-width:28px}.demo-bars{min-height:166px;display:grid;align-items:end;padding:22px 10px 4px;overflow:auto}.demo-empty{align-content:center;text-align:center;font-size:.82rem;color:var(--muted);gap:7px;justify-items:center}.demo-note{color:var(--muted);font-size:.73rem;padding:8px 12px 14px;display:flex;align-items:center;justify-content:center;gap:6px}.mini-square{height:7px;width:7px;border-radius:2px;background:var(--blue)}
.home-features{background:var(--surface);border-block:1px solid var(--line);padding:62px 0}.section-intro{text-align:center;margin-bottom:42px}.section-intro h2,.structure-layout h2{font-size:clamp(1.75rem,3vw,2.4rem)}.section-intro p,.structure-layout p{margin-top:10px;color:var(--muted)}
.feature-line{display:grid;grid-template-columns:repeat(3,1fr);gap:31px}.feature-line article{padding:0 15px 0 26px;border-left:1px solid var(--line)}.feature-line h3{margin:15px 0 7px;font-size:1.13rem}.feature-line p{font-size:.91rem;color:var(--muted);max-width:28ch}.feature-icon{display:grid;place-items:center;width:42px;height:42px;border-radius:10px;color:var(--blue-ink);background:var(--blue-bg)}
.structure-band{padding:62px 0}.structure-layout{display:grid;grid-template-columns:1fr 1.4fr;gap:38px;align-items:center}.structure-links{display:grid;grid-template-columns:repeat(2,1fr);gap:8px 15px}.structure-links a{display:flex;align-items:center;gap:10px;color:var(--text);padding:11px 0;border-bottom:1px solid var(--line)}.structure-links a>svg:first-child{color:var(--blue-ink)}.structure-links a>svg:last-child{margin-left:auto;color:var(--muted)}.structure-links small{display:block;color:var(--muted);font-size:.74rem}.home-footer{background:var(--surface);border-top:1px solid var(--line);padding:22px 0}.home-footer .wrap,.home-footer nav{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:16px}.home-footer nav a{color:var(--muted);font-size:.82rem}
@media(max-width:995px){.hero-inner{width:calc(100% - 45px);grid-template-columns:minmax(240px,.69fr) minmax(0,1.3fr);gap:23px;min-height:530px;padding-block:52px}.intro h1{font-size:clamp(3rem,6vw,4rem)}}
@media(max-width:760px){.hero-inner{display:grid;grid-template-columns:1fr;padding-block:40px;max-width:580px;gap:26px}.intro{text-align:center}.intro h1 br,.desktop-break{display:none}.intro h1{font-size:clamp(2.35rem,7.1vw,3.5rem);letter-spacing:-.07em}.hero-label{margin-bottom:14px}.hero-description{margin:12px 0 17px}.hero-actions{justify-content:center}.home-features,.structure-band{padding-block:36px}.structure-layout{grid-template-columns:1fr;gap:18px}.feature-line{gap:10px}.feature-line article{padding:0 6px 0 9px}.feature-line p{font-size:.83rem}.section-intro{margin-bottom:25px}}
@media(max-width:440px){.hero-inner{width:calc(100% - 24px)}.demo-head{padding:12px}.demo-work{grid-template-columns:1fr}.demo-code{border-right:0;border-bottom:1px solid var(--line)}.demo-code :deep(.snippet){padding-block:5px}.demo-bars{min-height:156px}.demo-viz .demo-cap{display:none}.feature-line{grid-template-columns:1fr;gap:18px}.feature-line article{padding-left:13px}.feature-line h3{margin:6px 0}.feature-line p{max-width:none}}
.demo-code{overflow:auto;max-height:360px}.demo-head select{font-size:.82rem;max-width:165px;min-height:34px}
.demo-work :deep(.canvas-board){min-height:205px;padding:11px 9px}.demo-work :deep(.entity-list){max-width:100%;flex-wrap:wrap}
</style>

