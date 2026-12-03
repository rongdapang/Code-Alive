import type { ExecutionTrace, TraceEvent } from '../execution/types'
import { idOf } from '../visualization/state'
import { availableBindings, bound, project } from './projectEntities'
import { behaviorFacts } from './behaviorRegistry'
import { makeComponent, type Appearance, type DataBinding, type EntityType, type SceneComponent, type SceneSchema } from './schema'

const sequences=new Set(['list','tuple','deque','set','frozenset'])
const changedSteps=new Set(['line_after','line_before','function_call','program_end'])
const profileHints:[RegExp,Appearance][]=[
  [/参与者|人员|队员|participants|persons/i,'person'],[/任务|调度|task|schedul/i,'task'],
  [/城市|车站|city|cities/i,'city'],[/物品|货物|item|goods/i,'item'],
]
function sample(events:TraceEvent[]) {
  const snapshots=events.filter(event=>changedSteps.has(event.type))
  const stride=Math.max(1,Math.ceil(snapshots.length/450))
  return snapshots.filter((_event,index)=>index<45||index===snapshots.length-1||index%stride===0)
}
function shape(event:TraceEvent,binding:DataBinding) {
  const id=idOf(bound(event,binding)?.value)
  const root=id?event.state.objects[id]:undefined
  if (!root || root.truncated) return []
  const found:EntityType[]=[]
  const items=root.items??[]
  const children=items.map(item=>event.state.objects[idOf(item.value)??''])
  const referenced=(attrs:Record<string,unknown>|undefined)=>Object.values(attrs??{}).some(entry=>entry && typeof entry==='object' && Object.hasOwn(entry,'ref'))
  const collection=sequences.has(root.type)
  if (collection && items.length) found.push('sequence')
  if (collection && items.length>=2 && children.every(child=>!!child?.items && sequences.has(child.type)))
    found.push('grid')
  if (collection && root.type!=='set' && items.length===2 && items.every(item=>typeof item.value==='number')) found.push('plane')
  if (root.type==='dict' && items.length>=2 && items.every(item=>typeof item.value==='number')) found.push('resource')
  if (root.type==='dict' && items.length>=2 && children.every(child=>!!child?.items && sequences.has(child.type))
    && children.some(child=>child.items?.length)) found.push('graph')
  if (referenced(root.attrs)||collection&&children.some(child=>referenced(child?.attrs))) found.push('graph')
  return found
}
function cyclic(previous:string[], current:string[]) {
  if (previous.length<3 || previous.length!==current.length || new Set(previous).size!==previous.length
      || previous.join()===current.join()) return false
  const offset=previous.indexOf(current[0])
  return offset>0&&current.every((member,index)=>previous[(index+offset)%previous.length]===member)
}
const titles:Partial<Record<EntityType,string>>={ring:'循环中的实体',sequence:'参与运算的实体',grid:'格子与位置',plane:'位置轨迹',graph:'对象关系',resource:'资源余额'}
interface Candidate {part:SceneComponent; score:number; alias?:string; points:Set<string>}
function evaluate(part:SceneComponent,events:TraceEvent[],analysis:ExecutionTrace['analysis']):Candidate|undefined {
  let prior:ReturnType<typeof project>|undefined, rotations=0, changes=0, removals=0, moves=0, transfers=0, links=0, valid=0, size=0
  const roots=new Set<string>()
  const points=new Set<string>()
  for (const event of events) {
    const now=project(part,event)
    if (now.reason) { prior=undefined;continue }
    if (now.root && now.entities.length) roots.add(now.root)
    if (now.entities.length) valid++
    size=Math.max(size,now.entities.length)
    if (prior && prior.frame===now.frame) {
      const facts=behaviorFacts(part,event,prior,now,false)
      const action=(name:string)=>facts.some(fact=>fact.action===name)
      if (facts.length) changes++
      if (action('remove')) removals++
      if (action('move')) moves++
      for (const fact of facts.filter(fact=>fact.action==='move')) {
        const id=part.type==='grid'?fact.motion?.to:part.type==='plane'?fact.ids[0]:undefined
        const point=id?now.entities.find(entity=>entity.id===id):undefined
        if(point) points.add(JSON.stringify([point.x,point.y]))
      }
      if (action('transfer')) transfers++
      if (action('link')||action('unlink')) links++
      if (part.type==='sequence' && prior.entities.every(entity=>entity.token!==undefined)
        && new Set(prior.entities.map(entity=>entity.token)).size===prior.entities.length
        && cyclic(prior.entities.map(entity=>entity.id),now.entities.map(entity=>entity.id))) rotations++
    }
    prior=now
  }
  if (!valid || !changes) return
  let score=0
  if (part.type==='sequence' && size>=2) {
    if (rotations || analysis?.loops && analysis.moduloCollections?.includes(part.binding.name) && removals>=2 && size>=3) {
      part={...part,type:'ring',layout:'circle'}
      score=8
    } else score=3
  }
  if (part.type==='grid' && size>=4) score=6+(moves?3:0)
  if (part.type==='plane' && moves>=2 && size===1) score=analysis?.loops?8:6
  if (part.type==='graph' && links && size>=2) score=10
  if (part.type==='resource' && transfers) score=11
  if (!score) return
  return {part:{...part,title:titles[part.type]??part.title},score:score+Math.min(3,changes)+(part.binding.scope==='global'?1:0),alias:roots.size===1?[...roots][0]:undefined,points}
}

export function analyzeScene(events:TraceEvent[], analysis:ExecutionTrace['analysis'], description=''):SceneSchema|undefined {
  if (events.length<4) return
  const snapshots=sample(events)
  const bindings=availableBindings(snapshots).sort((a,b)=>Number(b.scope==='global')-Number(a.scope==='global')).slice(0,42)
  const candidates:Candidate[]=[]
  for (const [index,binding] of bindings.entries()) {
    const variants=new Set(snapshots.flatMap(event=>shape(event,binding)))
    for (const type of variants) {
      const part={...makeComponent('item-'+index,binding.name,type,binding.scope),binding}
      if (type==='graph') {
        const asGraph=[...snapshots].reverse().map(event=>idOf(bound(event,binding)?.value)).find(Boolean)
        if (asGraph && snapshots.some(event=>event.state.objects[asGraph]?.type==='dict')) part.relation={mode:'adjacency'}
      }
      part.rules=[{when:'visit',enabled:false}]
      const candidate=evaluate(part,snapshots,analysis)
      if (candidate) candidates.push(candidate)
    }
  }
  candidates.sort((a,b)=>b.score-a.score)
  const appearance=profileHints.find(([pattern])=>pattern.test(description))?.[1]
  const coordinateHint=/坐标|二维空间|coordinate|spatial/i.test(description)
  const gridPoints=new Set(candidates.filter(candidate=>candidate.part.type==='grid').flatMap(candidate=>[...candidate.points]))
  const used=new Set<string>(), components:SceneComponent[]=[]
  for (const candidate of candidates) {
    const {part,alias}=candidate
    if (part.type==='plane' && !coordinateHint && [...candidate.points].filter(point=>gridPoints.has(point)).length<2) continue
    const key=part.binding.scope+':'+part.binding.frame+':'+part.binding.name
    if (used.has(key) || alias && used.has(alias) || components.length>=3) continue
    if (components.length && candidate.score<7) continue
    used.add(key)
    if (alias) used.add(alias)
    const skin=part.type==='grid'?'tile':part.type==='graph'?'node':appearance??'value'
    components.push({...part,title:components.some(component=>component.title===part.title)?part.title+' · '+part.binding.name:part.title,appearance:skin})
  }
  if (components.length) return {version:1,title:'自动组合演示',problem:description.trim().slice(0,500),arrangement:components.length===2?'columns':'stack',components}
}
