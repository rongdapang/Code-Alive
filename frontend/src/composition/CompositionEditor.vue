<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Download, FileUp, Layers3, Plus, Save, X } from 'lucide-vue-next'
import type { TraceEvent } from '../execution/types'
import { download } from '../domain'
import { api, errorText } from '../services'
import type { Project } from '../domain'
import { availableBindings, project } from './projectEntities'
import { extend } from './entityLayouts'
import { requestSceneAnalysis, sceneAnalysisAdapter } from './sceneAnalysisAdapter'
import { actionLabels, actions, appearanceLabels, appearances, colors, entityTypes, layoutLabels, layouts, makeComponent, typeLabels,
  validateScene, type Action, type BehaviorRule, type DataBinding, type EntityType, type SceneComponent, type SceneSchema } from './schema'
import CompositionStage from './CompositionStage.vue'
const props=defineProps<{events:TraceEvent[];cursor:number;config?:unknown;recommended?:SceneSchema;source:string;description:string;projectId:number|null;authenticated:boolean;saving:boolean}>()
const emit=defineEmits<{close:[];apply:[SceneSchema];save:[SceneSchema]}>()
const scopedBindings=computed(()=>availableBindings(props.events))
const configured=validateScene(props.config).scene
const defaultBinding=scopedBindings.value[0]??{name:'',scope:'visible'}
const initial=()=>configured??props.recommended??{version:1 as const,title:'我的实体演示',arrangement:'stack' as const,components:[{...makeComponent('component-1',defaultBinding.name),binding:defaultBinding}]}
const copy=(scene:SceneSchema):SceneSchema=>JSON.parse(JSON.stringify(scene))
const draft=ref<SceneSchema>(copy(initial()))
const issue=ref(''), imported=ref<HTMLInputElement>(), busy=ref(false)
const previewIndex=ref<number>()
watch(()=>props.events,()=>{previewIndex.value=undefined})
const usedProvider=sceneAnalysisAdapter()
const uniqueActions=ref<Record<string,Action>>({})
const checked=computed(()=>validateScene(copy(draft.value)))
const validationError=computed(()=>checked.value.error)
const availableSample=computed(()=>{
  const schema=checked.value.scene
  if (!schema) return
  if (previewIndex.value!==undefined) return props.events[previewIndex.value]
  const current=props.events[props.cursor]
  if (current && schema.components.some(part=>project(part,current).entities.length)) return current
  return [...props.events].reverse().find(event=>schema.components.some(part=>project(part,event).entities.length)) ?? current ?? props.events.at(-1)
})
const preview=computed(()=>({origin:'custom' as const,schema:checked.value.scene,events:[],
  extents:Object.fromEntries(checked.value.scene?.components.map(part=>[part.id,availableSample.value?extend(undefined,project(part,availableSample.value)):undefined]).filter(([,value])=>value)??[]),
}))
const palettes:Record<string,string>={blue:'蓝色',green:'绿色',amber:'琥珀色',red:'红色',violet:'紫色',neutral:'中性色'}
const propsFields=[['label','显示名称'],['value','数值'],['detail','补充文字'],['x','X 或开始时间'],['y','Y 坐标'],['end','结束时间'],['capacity','容量']] as const
const identityOptions=[['member','轨迹成员（重复值可分开）'],['index','位置（固定格或槽）'],['ref','对象引用'],['key','字典键'],['field','自选唯一字段']] as const
const relationModes=[['references','真实对象引用'],['adjacency','字典邻接集合'],['field','实体中的关系字段']] as const
function replace(part:SceneComponent,updates:Partial<SceneComponent>) {
  draft.value={...draft.value,components:draft.value.components.map(item=>item.id===part.id?{...part,...updates}:item)}
}
function switchType(part:SceneComponent,type:EntityType) {
  replace(part,{type,layout:layouts[type][0],identity:{by:['grid','plane','state'].includes(type)?'index':'member'},
    properties:undefined,relation:undefined})
}
function add() {
  let i=1
  while(draft.value.components.some(part=>part.id==='component-'+i)) i++
  const used=new Set(draft.value.components.map(part=>token(part.binding)))
  const binding=scopedBindings.value.find(entry=>!used.has(token(entry)))??defaultBinding
  draft.value={...draft.value,components:[...draft.value.components,{...makeComponent('component-'+i,binding.name),binding}]}
}
const token=(binding:DataBinding)=>JSON.stringify([binding.name,binding.scope??'visible',binding.frame??''])
function pickBinding(part:SceneComponent,value:string) {
  const binding=scopedBindings.value.find(entry=>token(entry)===value)
  if (binding) replace(part,{binding})
}
function field(part:SceneComponent,name:keyof NonNullable<SceneComponent['properties']>,value:string) {
  const attributes={...part.properties}
  if (value.trim()) attributes[name]=value.trim();else delete attributes[name]
  replace(part,{properties:attributes})
}
function setRule(part:SceneComponent,when:Action,update:Partial<BehaviorRule>) {
  const rules=new Map((part.rules??[]).map(rule=>[rule.when,rule]))
  rules.set(when,{...rules.get(when),when,...update})
  replace(part,{rules:[...rules.values()]})
}
function take(value:unknown,success:string) {
  const result=validateScene(value)
  if (!result.scene) {issue.value=result.error;return}
  draft.value=copy(result.scene);issue.value=success
}
async function importFile(event:Event) {
  const input=event.currentTarget as HTMLInputElement
  const file=input.files?.[0]; input.value=''
  if (!file) return
  if (file.size>14_000) {issue.value='配置文件超过 14 KB。';return}
  try {take(JSON.parse(await file.text()),'已导入配置，可先预览再应用。')}
  catch {issue.value='请选择有效的 JSON 场景配置文件。'}
}
function downloadScene() {
  const scene=checked.value.scene
  if (!scene) return
  // Compact export keeps imported and stored configurations within the same byte budget.
  download('code-alive-scene.json',JSON.stringify(scene),'application/json')
}
async function reload() {
  if (!props.projectId || busy.value) return
  busy.value=true
  try {
    const saved=await api<Project>('/projects/'+props.projectId)
    if (saved.id!==props.projectId) return
    if (!saved.visualization_config.sceneSchema) {issue.value='这个项目还没有保存场景配置。';return}
    take(saved.visualization_config.sceneSchema,'已加载项目上次保存的场景。')
  } catch (error) {issue.value=errorText(error)}
  finally {busy.value=false}
}
async function analyze() {
  if (!usedProvider || busy.value || !props.source.trim()) return
  const consent=window.confirm('将把当前源代码、问题描述和已观察到的变量名称发送给 '+usedProvider.name+'（'+usedProvider.destination+'）。是否同意这一次发送？')
  if (!consent) return
  busy.value=true;issue.value=''
  try { take(await requestSceneAnalysis(usedProvider,{source:props.source,description:props.description,bindings:scopedBindings.value},consent),'已生成可检查的配置草稿。') }
  catch (error) { issue.value=errorText(error) }
  finally {busy.value=false}
}
function finish(save=false) {
  if (!checked.value.scene) return
  if (save) emit('save',checked.value.scene)
  else emit('apply',checked.value.scene)
}
const string=(event:Event)=>(event.target as HTMLInputElement).value
</script>
<template>
  <section class="custom-editor surface" aria-label="自定义演示编辑器">
    <header class="custom-header row between wrap-row">
      <div class="row compact"><Layers3 :size="18" class="blue" /><h2>自定义演示</h2></div>
      <button class="icon-button" aria-label="关闭自定义演示编辑器" @click="emit('close')"><X :size="18" /></button>
    </header>
    <div class="editor-content">
      <div class="config-controls">
        <div class="row wrap-row compact main-fields">
          <label class="field"><span>场景名称</span><input v-model="draft.title" class="input" maxlength="100" /></label>
          <label class="field"><span>画布排列</span><select v-model="draft.arrangement"><option value="stack">上下排列</option><option value="columns">两列排列</option></select></label>
        </div>
        <p v-if="!events.length" class="feedback small">运行程序后，可以从已观测变量中选择数据并预览。</p>
        <div v-for="(part,index) in draft.components" :key="part.id" class="config-component">
          <div class="component-head row between"><strong>{{part.title || '组件 '+(index+1)}}</strong><button v-if="draft.components.length>1" class="icon-button" :aria-label="'移除组件 '+(index+1)" @click="draft.components=draft.components.filter(item=>item.id!==part.id)"><X :size="15" /></button></div>
          <div class="field-grid">
            <label v-if="scopedBindings.length" class="field"><span>数据变量</span><select :aria-label="'组件 '+(index+1)+' 数据变量'" :value="token(part.binding)" @change="pickBinding(part,string($event))">
              <option v-if="!scopedBindings.some(binding=>token(binding)===token(part.binding))" :value="token(part.binding)">{{part.binding.name || '请选择变量'}}</option>
              <option v-for="binding in scopedBindings" :key="token(binding)" :value="token(binding)">{{binding.name}} · {{binding.frame||'全局'}}</option>
            </select></label>
            <label v-else class="field"><span>数据变量</span><input :aria-label="'组件 '+(index+1)+' 数据变量'" :value="part.binding.name" maxlength="80" @input="replace(part,{binding:{name:string($event)}})" /></label>
            <label class="field"><span>实体类型</span><select :aria-label="'组件 '+(index+1)+' 实体类型'" :value="part.type" @change="switchType(part,string($event) as EntityType)"><option v-for="type in entityTypes" :key="type" :value="type">{{typeLabels[type]}}</option></select></label>
            <label class="field"><span>呈现方式</span><select :value="part.appearance" @change="replace(part,{appearance:string($event) as SceneComponent['appearance']})"><option v-for="skin in appearances" :key="skin" :value="skin">{{appearanceLabels[skin]}}</option></select></label>
            <label class="field"><span>布局</span><select :value="part.layout" @change="replace(part,{layout:string($event) as SceneComponent['layout']})"><option v-for="layout in layouts[part.type]" :key="layout" :value="layout">{{layoutLabels[layout]}}</option></select></label>
          </div>
          <details class="advanced">
            <summary>属性、身份与行为</summary>
            <div class="field-grid">
              <label class="field"><span>组件名称</span><input :value="part.title" maxlength="80" @input="replace(part,{title:string($event)})" /></label>
              <label class="field"><span>身份规则</span><select :value="part.identity.by" @change="replace(part,{identity:{by:string($event) as SceneComponent['identity']['by']}})"><option v-for="[value,label] in identityOptions" :key="value" :value="value">{{label}}</option></select></label>
              <label v-if="part.identity.by==='field'" class="field"><span>唯一身份字段</span><input :value="part.identity.field" maxlength="50" @input="replace(part,{identity:{by:'field',field:string($event)}})" /></label>
              <label class="field"><span>手动绑定变量名</span><input :value="part.binding.name" maxlength="80" @input="replace(part,{binding:{...part.binding,name:string($event)}})" /></label>
              <label class="field"><span>作用域</span><select :value="part.binding.scope??'visible'" @change="replace(part,{binding:{name:part.binding.name,scope:string($event) as DataBinding['scope']}})"><option value="visible">当前可见</option><option value="global">仅全局</option><option value="local">仅函数局部</option></select></label>
              <label v-if="part.binding.scope==='local'" class="field"><span>函数名（可选）</span><input :value="part.binding.frame" maxlength="80" @input="replace(part,{binding:{...part.binding,frame:string($event)}})" /></label>
            </div>
            <p class="small muted">可填字段名、元组下标，或使用 $value、$key、$index。</p>
            <div class="field-grid">
              <label v-for="[key,label] in propsFields" :key="key" class="field"><span>{{label}}</span><input :value="part.properties?.[key]" maxlength="50" @input="field(part,key,string($event))" /></label>
            </div>
            <div v-if="part.type==='graph'||part.type==='hierarchy'" class="field-grid relation-fields">
              <label class="field"><span>关系来源</span><select :value="part.relation?.mode??'references'" @change="replace(part,{relation:{mode:string($event) as NonNullable<SceneComponent['relation']>['mode']}})"><option v-for="[value,label] in relationModes" :key="value" :value="value">{{label}}</option></select></label>
              <label v-if="part.relation?.mode!=='adjacency'" class="field"><span>关系字段（逗号分隔）</span><input :value="part.relation?.fields?.join(',')" maxlength="360" @change="replace(part,{relation:{mode:part.relation?.mode??'references',fields:string($event).split(',').map(name=>name.trim()).filter(Boolean)}})" /></label>
            </div>
            <p class="small muted">行为由轨迹证实后才会触发。可选颜色、触发来源和补充说明。</p>
            <div class="row compact">
              <select v-model="uniqueActions[part.id]" :aria-label="'组件 '+(index+1)+' 行为'"><option :value="undefined">选择行为</option><option v-for="action in actions.filter(action=>!part.rules?.some(rule=>rule.when===action))" :key="action" :value="action">{{actionLabels[action]}}</option></select>
              <button class="button button-quiet" :disabled="!uniqueActions[part.id]" @click="setRule(part,uniqueActions[part.id],{enabled:true});delete uniqueActions[part.id]">添加规则</button>
            </div>
            <div v-for="rule in part.rules" :key="rule.when" class="rule-fields field-grid">
              <label class="row compact small"><input type="checkbox" :checked="rule.enabled!==false" @change="setRule(part,rule.when,{enabled:($event.target as HTMLInputElement).checked})" /> {{actionLabels[rule.when]}}</label>
              <label class="field"><span>强调色</span><select :value="rule.color??''" @change="setRule(part,rule.when,{color:(string($event)||undefined) as BehaviorRule['color']})"><option value="">默认</option><option v-for="color in colors" :key="color" :value="color">{{palettes[color]}}</option></select></label>
              <label class="field"><span>触发来源</span><select :value="rule.trigger??''" @change="setRule(part,rule.when,{trigger:(string($event)||undefined) as BehaviorRule['trigger']})"><option value="">两种来源</option><option value="snapshot">快照的状态变化</option><option value="observed">采集到的操作</option></select></label>
              <label class="field"><span>最少关联实体数</span><input type="number" min="1" max="72" :value="rule.minCount??1" @change="setRule(part,rule.when,{minCount:Number(string($event))||1})" /></label>
              <label class="field"><span>源码定位</span><select :value="rule.source??'event'" @change="setRule(part,rule.when,{source:string($event) as BehaviorRule['source']})"><option value="event">观测事件</option><option value="cause">触发语句</option></select></label>
              <label class="field"><span>教学说明模板</span><input :value="rule.explain" maxlength="220" placeholder="{component} · {after}" @input="setRule(part,rule.when,{explain:string($event)})" /></label>
              <button class="button button-quiet" @click="replace(part,{rules:part.rules?.filter(entry=>entry.when!==rule.when)})">移除规则</button>
            </div>
          </details>
        </div>
        <button class="button button-outline" :disabled="draft.components.length>=6" @click="add"><Plus :size="16" /> 添加组件</button>
      </div>
      <div class="config-preview"><h3>实时预览</h3>
        <label v-if="availableSample && events.length>1" class="preview-position row compact small">
          <span>第 {{availableSample.line || '—'}} 行</span>
          <input type="range" min="0" :max="events.length-1" :value="events.indexOf(availableSample)" aria-label="预览位置" @input="previewIndex=Number(string($event))" />
        </label>
        <CompositionStage v-if="checked.scene" :lesson="preview" :raw="availableSample" :events="events" preview />
        <p v-else class="small muted">{{validationError}}</p>
      </div>
    </div>
    <p v-if="issue" class="feedback small editor-feedback" role="status">{{issue}}</p>
    <footer class="editor-footer row wrap-row between">
      <div class="row wrap-row compact">
        <input ref="imported" hidden type="file" accept="application/json,.json" aria-label="导入场景 JSON 文件" @change="importFile" />
        <button class="button button-quiet" @click="imported?.click()"><FileUp :size="15" /> 导入 JSON</button>
        <button class="button button-quiet" :disabled="!checked.scene" @click="downloadScene"><Download :size="15" /> 导出 JSON</button>
        <button v-if="recommended" class="button button-quiet" @click="take(recommended,'已载入推荐配置。')">使用推荐</button>
        <button v-if="projectId" class="button button-quiet" :disabled="busy" @click="reload">重新加载已保存配置</button>
        <button v-if="usedProvider" class="button button-quiet" :disabled="busy || !source.trim()" @click="analyze">使用 AI 建议配置</button>
      </div>
      <div class="row wrap-row compact">
        <button class="button button-outline" :disabled="!checked.scene" @click="finish()">应用到演示</button>
        <button class="button button-primary" :disabled="!checked.scene || saving" @click="finish(true)"><Save :size="15" /> {{authenticated?'保存场景到项目':'登录并保存场景'}}</button>
      </div>
    </footer>
  </section>
</template>
<style scoped>
.custom-editor{border-radius:16px;padding:13px 17px;display:grid;gap:13px}.custom-header h2,.config-preview h3{margin:0;font-size:1rem}.editor-content{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:16px;align-items:start}
.config-controls,.config-preview{min-width:0;display:grid;gap:10px}.config-preview{background:var(--subtle);border-radius:13px;padding:12px;max-height:570px;overflow:auto}.config-controls>.button{justify-self:start}.main-fields>.field:first-child{flex:1}.main-fields>.field{min-width:110px}
.config-component{border:1px solid var(--line);border-radius:12px;padding:10px;display:grid;gap:8px}.component-head{min-height:30px}.component-head strong{font-size:.9rem}.component-head .icon-button{height:30px;width:30px;min-width:30px}
.field-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.field{font-size:.79rem;gap:3px;min-width:0}.field input,.field select,.advanced select{width:100%;min-width:0;min-height:34px;font-size:.82rem}.advanced{font-size:.82rem}.advanced summary{color:var(--blue-ink);margin:3px 0 8px}.relation-fields,.rule-fields{margin-top:9px}.rule-fields{border-top:1px solid var(--line);padding-top:8px}
.editor-feedback{margin:0}.editor-footer{gap:10px;border-top:1px solid var(--line);padding-top:9px}.editor-footer .button{min-height:34px;font-size:.79rem}
.preview-position{color:var(--muted)}.preview-position input{flex:1;min-width:30px;accent-color:var(--blue)}
@media(max-width:760px){.custom-editor{padding:11px}.editor-content{grid-template-columns:1fr}.config-preview{max-height:460px}}
</style>
