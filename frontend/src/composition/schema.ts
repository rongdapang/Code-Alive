import schema from './scene.schema.json'

export const entityTypes = ["sequence","grid","graph","plane","ring","hierarchy","resource","timeline","state"] as const
export const actions = ["create","remove","move","swap","link","unlink","compare","select","reject","update","visit","backtrack","merge","split","transfer"] as const
export const appearances = ["value","person","task","city","item","tile","node"] as const
export const colors = ["blue","green","amber","red","violet","neutral"] as const
export const layouts = {
  sequence:['row','column','tiles'], grid:['matrix'], graph:['network'], plane:['coordinates'],
  ring:['circle'], hierarchy:['tree'], resource:['bars'], timeline:['time'], state:['cards'],
} as const
export type EntityType = typeof entityTypes[number]
export type Action = typeof actions[number]
export type Palette = typeof colors[number]
export type Layout = typeof layouts[EntityType][number]
export type Appearance = typeof appearances[number]
export interface DataBinding { name:string; scope?:'visible'|'global'|'local'; frame?:string }
export interface IdentityRule { by:'member'|'index'|'key'|'ref'|'field'; field?:string }
export interface BehaviorRule { when:Action; enabled?:boolean; minCount?:number; color?:Palette; explain?:string; source?:'event'|'cause'; trigger?:'snapshot'|'observed' }
export interface SceneComponent {
  id:string; title:string; type:EntityType; binding:DataBinding; identity:IdentityRule; layout:Layout; appearance:Appearance
  properties?:Partial<Record<'label'|'value'|'x'|'y'|'end'|'capacity'|'detail',string>>
  relation?:{mode:'references'|'adjacency'|'field'; fields?:string[]}
  rules?:BehaviorRule[]
}
export interface SceneSchema { version:1; title:string; problem?:string; arrangement?:'stack'|'columns'; components:SceneComponent[] }

export const typeLabels:Record<EntityType,string> = {
  sequence:'序列',grid:'网格',graph:'关系图',plane:'坐标平面',ring:'环形',hierarchy:'层级',resource:'资源',timeline:'时间轴',state:'状态',
}
export const appearanceLabels:Record<Appearance,string> = {value:'数值',person:'参与者',task:'任务',city:'城市',item:'物品',tile:'方块',node:'节点'}
export const layoutLabels:Record<Layout,string> = {row:'横向排列',column:'纵向排列',tiles:'自动换行',matrix:'行列网格',network:'关系网络',coordinates:'二维坐标',circle:'圆周',tree:'按层排列',bars:'资源条',time:'时间线',cards:'状态卡'}
export const actionLabels:Record<Action,string> = {create:'进入场景',remove:'离开场景',move:'移动',swap:'交换',link:'连接',unlink:'断开',compare:'比较',select:'选中',reject:'拒绝',update:'更新',visit:'访问',backtrack:'恢复先前状态',merge:'合并分组',split:'拆分分组',transfer:'资源一增一减'}

// Interpret the declarative keywords used by the shared Draft 2020-12 schema.
// A fixed local reference table and bounded arrays keep validation independent of eval.
interface Rule {
  $ref?:string; type?:string; const?:unknown; enum?:readonly unknown[]; pattern?:string
  minLength?:number; maxLength?:number; minimum?:number; maximum?:number
  minItems?:number; maxItems?:number; items?:Rule; required?:readonly string[]
  additionalProperties?:boolean; properties?:Record<string,Rule>
}
const definitions:Record<string,Rule> = schema.$defs
function check(value:unknown, rule:Rule, path:string):string | undefined {
  const invalid=path+' 的格式无效。'
  if (rule.$ref) return check(value, definitions[rule.$ref.slice(8)], path)
  if (Object.hasOwn(rule,'const') && value!==rule.const || rule.enum && !rule.enum.includes(value)) return invalid
  if (rule.type==='string') {
    if (typeof value!=='string') return invalid
    const length=Array.from(value).length
    if (length<(rule.minLength??0) || length>(rule.maxLength??Infinity) || rule.pattern && !new RegExp(rule.pattern,'u').test(value)) return invalid
  }
  if (rule.type==='boolean' && typeof value!=='boolean') return invalid
  if (rule.type==='integer' && (typeof value!=='number' || !Number.isInteger(value) || value<(rule.minimum??-Infinity) || value>(rule.maximum??Infinity))) return invalid
  if (rule.type==='array') {
    if (!Array.isArray(value) || value.length<(rule.minItems??0) || value.length>(rule.maxItems??Infinity)) return invalid
    for (const [i,entry] of value.entries()) { const error=check(entry,rule.items!,path+'['+i+']'); if(error) return error }
  }
  if (rule.type==='object') {
    if (value===null || typeof value!=='object' || Array.isArray(value)) return invalid
    const fields=value as Record<string,unknown>
    for (const name of rule.required??[]) if(!Object.hasOwn(fields,name)) return path+' 缺少 '+name+'。'
    for (const [name,entry] of Object.entries(fields)) {
      const property=Object.hasOwn(rule.properties??{},name) ? rule.properties?.[name] : undefined
      if (!property) return path+' 不支持字段 '+name+'。'
      const error=check(entry,property,path+'.'+name); if(error) return error
    }
  }
}
export function validateScene(value:unknown):{scene:SceneSchema;error?:undefined}|{scene?:undefined;error:string} {
  const error=check(value,schema as Rule,'场景')
  if (error) return {error}
  const scene=value as SceneSchema
  if (new TextEncoder().encode(JSON.stringify(scene)).length>14_000) return {error:'场景配置超过 14 KB。'}
  const ids=new Set<string>()
  for (const part of scene.components) {
    if (ids.has(part.id)) return {error:'组件标识需要唯一。'}
    ids.add(part.id)
    if (!(layouts[part.type] as readonly string[]).includes(part.layout)) return {error:part.title+' 的布局与实体类型不匹配。'}
    if (part.identity.by==='field' && !part.identity.field) return {error:part.title+' 缺少身份字段。'}
    if (new Set(part.rules?.map(rule=>rule.when)).size!==(part.rules?.length??0)) return {error:part.title+' 的行为规则重复。'}
  }
  return {scene}
}
export function makeComponent(id:string, name:string, type:EntityType='sequence', scope:DataBinding['scope']='visible'):SceneComponent {
  return {id,title:name||typeLabels[type],type,binding:{name,scope},identity:{by:['grid','plane','state'].includes(type)?'index':'member'},layout:layouts[type][0],appearance:'value'}
}
