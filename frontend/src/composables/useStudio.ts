import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { api, errorText } from '../services'
import { bubbleSource, draft, projectData, readLocal, resultNames, writeLocal, type Algorithm, type Collection, type HistorySummary, type Project, type ProjectDraft } from '../domain'
import { isExecutionAvailable, startExecution } from '../execution/client'
import type { ExecutionSession, ExecutionTrace } from '../execution/types'
import { usePlayback } from '../playback/usePlayback'
import { resolveLesson, semanticPosition } from '../scenes/algorithmSceneResolver'
import type { QueenMapping, SceneConfig } from '../scenes/types'
import { useAuth, useNotices } from '../stores'
export function useStudio() {
  const route = useRoute(), router = useRouter(), auth = useAuth(), notice = useNotices()
  const temporaryKey = 'ca-temporary-draft'
  const project = ref<ProjectDraft>(draft('', undefined, '', auth.prefs.default_view))
  const projectId = ref<number | null>(null)
  const savedSignature = ref('')
  const saveState = ref<'saving'|'failed'|'idle'>('idle')
  const busy = ref(false), running = ref(false), stale = ref(false), recording = ref(false), savedRecord = ref<number>()
  const replayId = ref<number>()
  const savedError = ref(''), loadError = ref(''), catalogError = ref(''), startError = ref('')
  const examples = ref<Algorithm[]>([])
  const lineSelection = ref(0), breakpoints = ref(new Set<number>())
  const available = isExecutionAvailable()
  const view = computed(() => String(project.value.visualization_config.view ?? auth.prefs.default_view))
  const sceneConfig = computed(() => ({
    view:view.value,
    preferred:project.value.visualization_config.preferred===true,
    queenMapping:project.value.visualization_config.queenMapping as QueenMapping | undefined,
    series:typeof project.value.visualization_config.series==='string' ? project.value.visualization_config.series : undefined,
    sceneSchema:project.value.visualization_config.sceneSchema,
    recordedAuto:replayId.value?project.value.visualization_config.recordedAuto:undefined,
    problem:typeof project.value.visualization_config.problem==='string'?project.value.visualization_config.problem:undefined,
  }))
  const playback = usePlayback(auth.prefs.playback_speed, breakpoints, () => lesson.value.events.map(event=>event.anchor))
  const { trace, index, frame, max, events, playing, speed, seek, play, pause, load, playbackMode } = playback
  const lesson = computed(() => resolveLesson(running.value || stale.value ? [] : events.value, sceneConfig.value, trace.value?.analysis))
  watch(sceneConfig, pause, {flush:'sync'})
  function inspectRaw(position:number) { playbackMode.value = 'debug'; seek(position) }
  const serialized = computed(() => JSON.stringify(projectData(project.value)))
  const currentRun = computed(() => trace.value && !stale.value ? trace.value : null)
  const error = computed(() => currentRun.value?.error)
  const dirty = computed(() => serialized.value !== savedSignature.value)
  const flag = computed(() => saveState.value === 'saving' ? '正在保存' : saveState.value === 'failed' ? '保存失败' : projectId.value && !dirty.value ? '已保存' : '未保存')
  const status = computed(() => running.value ? '正在执行' : stale.value ? '轨迹已过期' : currentRun.value ? resultNames[currentRun.value.status] : '等待运行')
  const focusedLineEvents = computed(() => lineSelection.value && !stale.value ? events.value.map((event,position)=>({event,position})).filter(entry => entry.event.line === lineSelection.value) : [])
  const activeEvent = computed(() => stale.value ? undefined : frame.value)
  const atBreakpoint=computed(()=>activeEvent.value?.type==='line_before' && breakpoints.value.has(activeEvent.value.line))
  const sourceLine = computed(() => playbackMode.value==='teaching' && !atBreakpoint.value
    ? lesson.value.events[semanticPosition(lesson.value.events,index.value)]?.line ?? activeEvent.value?.line
    : activeEvent.value?.line)
  const playerProps = computed(() => ({index:stale.value?0:index.value,max:stale.value?0:max.value,line:sourceLine.value,speed:speed.value,playing:playing.value,running:running.value}))
  let activeRun: ExecutionSession | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let latestSource = '', latestInput = ''
  let routeSequence = 0, skipProjectId: number | undefined
  let submitting: Promise<boolean> | undefined
  let loadingProject = false
  let blocked = ''
  const recoveryKey = (id: number) => 'ca-recovery-'+auth.user?.id+'-'+id

  function reset(value: ProjectDraft, id: number | null, signature = '') {
    clearTimeout(timer)
    activeRun?.stop()
    activeRun = undefined
    running.value = false
    projectId.value = id
    project.value = value
    playbackMode.value = 'teaching'
    savedSignature.value = signature
    replayId.value = undefined
    savedRecord.value = undefined
    load(null)
    stale.value = false
    latestSource = ''; latestInput = ''
    lineSelection.value = 0; breakpoints.value = new Set()
    saveState.value = 'idle'; savedError.value = ''; startError.value = ''; blocked = ''
  }
  function setupExample(algorithm?: Algorithm) {
    const example=algorithm ? draft(algorithm.source_code,algorithm.name,algorithm.default_input,algorithm.visualization_type)
      : draft(bubbleSource,'冒泡排序实验','','sorting')
    example.visualization_config.preferred=true
    reset(example,null)
  }
  async function getExamples() {
    catalogError.value = ''
    try { examples.value = (await api<Collection<Algorithm>>('/algorithms?limit=100')).items }
    catch (error) { catalogError.value = errorText(error) }
  }
  async function switchPage() {
    const task = ++routeSequence
    const id = Number(route.params.projectId) || null
    if (id !== null && skipProjectId === id && projectId.value === id) { skipProjectId = undefined; return }
    loadingProject = true; busy.value = true; loadError.value = ''
    const record = Number(route.query.record)
    reset(draft('', undefined, '', auth.prefs.default_view), null)
    try {
      if (record) {
        const history = await api<HistorySummary & { trace_data: ExecutionTrace & { sceneConfig?: SceneConfig & { series?:string } } }>('/history/'+record)
        if (task !== routeSequence) return
        if (history.trace_data?.version !== 1 || !Array.isArray(history.trace_data.events)) throw new Error('该历史轨迹版本无法回放。可在演示记录中导出。')
        const recordedLesson = resolveLesson(history.trace_data.events,history.trace_data.sceneConfig ?? {view:'auto'},history.trace_data.analysis)
        reset(draft(history.source_snapshot ?? '', '历史演示 #'+record, history.input_snapshot ?? '', recordedLesson.kind ?? 'auto'), null)
        if (history.trace_data.sceneConfig) project.value.visualization_config={...history.trace_data.sceneConfig}
        replayId.value = record
        latestSource = project.value.source_code; latestInput = project.value.test_input
        load(history.trace_data, recordedLesson.events[0]?.anchor)
      } else if (id) {
        const saved = await api<Project>('/projects/'+id)
        if (task !== routeSequence) return
        const result = projectData(saved)
        const recovery = readLocal<{ saved: string; draft: ProjectDraft } | null>(recoveryKey(id),null)
        const signature = JSON.stringify(result)
        reset(recovery && recovery.saved===signature ? recovery.draft : result,id,signature)
        if (recovery && recovery.saved===signature) notice.show('已恢复尚未保存的本地项目修改')
      } else if (route.query.example === 'demo') setupExample()
      else if (typeof route.query.example === 'string') {
        const item = await api<Algorithm>('/algorithms/'+encodeURIComponent(route.query.example))
        if (task === routeSequence) setupExample(item)
      } else if (route.query.new !== '1') reset(readLocal(temporaryKey, draft('',undefined,'',auth.prefs.default_view)), null)
    } catch (error) { if (task===routeSequence) loadError.value = errorText(error) }
    finally {
      if (task===routeSequence) {
        await nextTick()
        busy.value = false; loadingProject = false
        if (!replayId.value && !id && !loadError.value) writeLocal(temporaryKey,projectData(project.value))
      }
    }
  }
  watch(() => [route.params.projectId,route.query.record,route.query.example,route.query.new],switchPage,{immediate:true})
  watch(() => [project.value.source_code,project.value.test_input,project.value.language], () => {
    if (loadingProject || replayId.value || (!trace.value && !activeRun)) return
    if (project.value.language === 'python' && project.value.source_code === latestSource && project.value.test_input === latestInput && !stale.value) return
    activeRun?.stop(); activeRun = undefined; running.value = false; pause()
    stale.value = true; lineSelection.value = 0
  })
  watch(() => project.value.language, () => {
    startError.value = ''
    lineSelection.value = 0
    breakpoints.value = new Set()
  })
  watch(serialized, () => {
    if (loadingProject || replayId.value || loadError.value) return
    if (projectId.value && auth.user) {
      writeLocal(recoveryKey(projectId.value), dirty.value ? { saved:savedSignature.value,draft:projectData(project.value) } : null)
      scheduleSave()
    } else writeLocal(temporaryKey,projectData(project.value))
  })
  function scheduleSave() {
    clearTimeout(timer)
    if (projectId.value && auth.user && auth.prefs.auto_save && dirty.value && serialized.value !== blocked) timer = setTimeout(() => void save(false),1000)
  }
  watch(() => auth.prefs.auto_save,scheduleSave)
  watch(() => auth.prefs.playback_speed, value => { speed.value=value })
  async function generate() {
    if (running.value || replayId.value || busy.value || project.value.language !== 'python') return
    if (!project.value.source_code.trim()) { startError.value='请输入一段 Python 代码，或从算法探索中选择示例。'; return }
    stale.value = false; savedRecord.value = undefined; lineSelection.value = 0; startError.value = ''
    latestSource = project.value.source_code; latestInput = project.value.test_input
    running.value = true; load(null)
    const session = startExecution(latestSource,latestInput,partial => { if (activeRun===session) trace.value = partial })
    activeRun = session
    const result = await session.promise
    if (activeRun!==session) return
    activeRun = undefined; running.value = false
    const faultEvent = result.error ? [...result.events].reverse().find(event=>event.type==='exception' && (!result.error?.line || event.line===result.error.line)) : undefined
    const first = result.events.findIndex(event=>event.type==='line_before')
    load(result,faultEvent ? result.events.indexOf(faultEvent) : result.status==='success' ? Math.max(0,first) : Math.max(0,result.events.length-1))
    const boardStart = lesson.value.events[0]?.anchor
    if (result.status==='success' && boardStart!==undefined) {
      const earlier=breakpoints.value.size?result.events.findIndex(event=>event.type==='line_before' && breakpoints.value.has(event.line)):-1
      seek(earlier>=0 && earlier<=boardStart ? earlier : boardStart)
    }
    if (result.status==='success' && !atBreakpoint.value) play()
    return result
  }
  function lineClick(line: number) {
    if (project.value.language !== 'python') return
    lineSelection.value = line
    const first = focusedLineEvents.value[0]
    if (first) inspectRaw(first.position)
  }
  function toggleBreak(line: number) {
    if (project.value.language !== 'python') return
    const copy = new Set(breakpoints.value)
    if (copy.has(line)) copy.delete(line); else copy.add(line)
    breakpoints.value = copy
    notice.show(copy.has(line) ? '第 '+line+' 行已设断点' : '已移除第 '+line+' 行断点')
  }
  function fromExample(id: string) {
    if (!id) return
    const algorithm = examples.value.find(item=>item.id===id)
    if (projectId.value || replayId.value) {
      void router.push({path:'/studio',query:{example: algorithm?.id ?? 'demo'}})
      return
    }
    if (project.value.source_code.trim() && !window.confirm('载入示例会替换当前实验中的代码和测试输入。继续吗？')) return
    setupExample(algorithm)
  }
  async function save(manual = true): Promise<boolean> {
    if (replayId.value || busy.value || loadError.value) return false
    clearTimeout(timer)
    if (submitting) return submitting
    if (!auth.user) {
      if (manual) {
        writeLocal(temporaryKey,projectData(project.value))
        await router.push({path:'/login',query:{next:'/studio'}})
      }
      return false
    }
    if (!project.value.name.trim()) { savedError.value='请输入项目名称。'; return false }
    if (!dirty.value && projectId.value) return true
    const snapshot = projectData(project.value)
    const projectBefore = projectId.value
    const account = auth.user.id, sequence = routeSequence
    saveState.value='saving'; savedError.value=''
    const pending = (async () => {
      try {
        const saved = await api<Project>(projectBefore ? '/projects/'+projectBefore : '/projects',projectBefore ? 'PUT' : 'POST',snapshot)
        if (routeSequence!==sequence || auth.user?.id!==account) return true
        savedSignature.value = JSON.stringify(projectData(saved))
        if (serialized.value===JSON.stringify(snapshot)) project.value=projectData(saved)
        projectId.value=saved.id
        writeLocal(recoveryKey(saved.id),dirty.value ? { saved:savedSignature.value,draft:projectData(project.value) } : null)
        if (!projectBefore) {
          writeLocal(temporaryKey,null)
          skipProjectId=saved.id
          await router.replace('/studio/'+saved.id)
        }
        saveState.value='idle'; blocked=''
        scheduleSave()
        if (manual) notice.show('项目已保存')
        return true
      } catch (error) {
        if (routeSequence===sequence) { saveState.value='failed'; savedError.value=errorText(error); blocked=JSON.stringify(snapshot) }
        return false
      }
    })()
    submitting=pending
    try { return await pending } finally { if (submitting===pending) submitting=undefined }
  }
  async function record() {
    const result=currentRun.value
    if (recording.value || !result || result.status==='running' || replayId.value || !result.events.length) return
    if (!auth.user) { notice.show('请先登录，再保存本次演示到历史记录。当前轨迹仍可导出。','error'); return }
    const sequence=routeSequence
    recording.value=true
    try {
      const entry=await api<HistorySummary>('/history','POST',{
        project_id:projectId.value, source_snapshot:latestSource, input_snapshot:latestInput,
        stdout:result.stdout,trace_data:{...result,sceneConfig:{...sceneConfig.value,
          recordedAuto:lesson.value.composition?.origin==='auto'?lesson.value.composition.schema:undefined}},
        trace_version:result.version,execution_status:result.status,
        error_type:result.error?.type ?? null,error_message:result.error?.message ?? null,error_line:result.error?.line || null,step_count: result.events.length,
      })
      if (sequence===routeSequence && currentRun.value===result) savedRecord.value=entry.id
      notice.show('已保存演示记录')
    } catch(error) { notice.show(errorText(error),'error') }
    finally { recording.value=false }
  }
  onMounted(getExamples)
  onUnmounted(()=>{routeSequence++;clearTimeout(timer);activeRun?.stop();activeRun=undefined})
  return { ...playback, project, projectId, replayId, busy, running, stale, recording, savedRecord, saveState,
    savedError, loadError, catalogError, startError, examples, lineSelection, breakpoints, available, view,
    currentRun, error, flag, status, focusedLineEvents, activeEvent, sourceLine, playerProps, lesson, sceneConfig, inspectRaw,
    getExamples, switchPage, generate, lineClick, toggleBreak, fromExample, save, record, stopRun:()=>activeRun?.stop() }
}

