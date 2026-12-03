import type { TraceEvent } from '../execution/types'
import type { Action, SceneComponent } from './schema'
import type { Entity, Projection } from './projectEntities'

export interface Fact {
  action:Action; ids:string[]; before?:string; after?:string; observed?:boolean; ambiguous?:boolean
  motion?:{from:string;to:string}; transfer?:{from:string;to:string;amount:number}
}
const mapOf=(entities:Entity[])=>new Map(entities.map(entity=>[entity.id,entity]))
const many=(action:Action,ids:string[],properties:Partial<Fact>={}):Fact[]=>ids.length?[{action,ids,...properties}]:[]
const summarize=(entities:Entity[])=>entities.slice(0,4).map(entity=>entity.label+(entity.value!==undefined&&entity.label!==String(entity.value)?' '+entity.value:'')).join('、')+(entities.length>4?' 等 '+entities.length+' 项':'')
function observedEvent(part:SceneComponent,event:TraceEvent,current:Projection):Fact[] {
  const {detail,type}=event
  if (detail?.observed!==true || !detail.objectId) return []
  const ids=current.entities.filter(entity=>entity.object===detail.objectId && (entity.slot===undefined || detail.indices?.includes(entity.slot))).map(entity=>entity.id)
  if (type==='access') return many('visit',ids,{observed:true})
  if (type==='swap' && ['sequence','ring','grid'].includes(part.type) && ids.length===2) return many('swap',ids,{observed:true})
  if (type!=='comparison') return []
  const result=detail.value
  return [
    ...many('compare',ids,{observed:true,before:[detail.before,detail.after].map(value=>value!==null&&typeof value==='object'?'对象':String(value??'空')).join(' '+(detail.operator??'')+' '),after:result===true?'条件成立':result===false?'条件不成立':undefined}),
    ...part.rules?.some(rule=>rule.when==='select'||rule.when==='reject') && typeof result==='boolean'
      ? many(result?'select':'reject',ids,{observed:true,after:result?'配置的比较条件成立':'配置的比较条件不成立'})
      : [],
  ]
}

function groups(previous:Projection,current:Projection):Fact[] {
  const old=previous.entities.filter(entity=>entity.group?.length)
  const next=current.entities.filter(entity=>entity.group?.length)
  // Only a fully accounted partition with individually distinguishable members establishes a split or merge.
  const members=(items:Entity[])=>items.flatMap(item=>item.group!)
  const left=members(old),right=members(next)
  if (!left.length || left.length!==right.length || new Set(left).size!==left.length || left.some(id=>id==='value:undefined')
      || [...left].sort().join('\n')!==[...right].sort().join('\n')) return []
  const layout=(items:Entity[])=>items.map(item=>JSON.stringify([...item.group!].sort())).sort()
  const a=layout(old), b=layout(next)
  const finer=old.length>next.length?old:next, coarser=old.length>next.length?next:old
  if (a.length===b.length || !finer.every(group=>coarser.some(big=>group.group!.every(id=>big.group!.includes(id))))) return []
  return many(a.length>b.length?'merge':'split',next.map(entity=>entity.id),{before:a.length+' 组',after:b.length+' 组'})
}

function gridMove(before:Projection,after:Projection,changed:Entity[]):Fact[] {
  if(changed.length!==2 || before.columns!==after.columns || before.rows!==after.rows) return []
  const [a,b]=changed, old=mapOf(before.entities)
  const aa=old.get(a.id),bb=old.get(b.id)
  if (!aa?.token || !bb?.token || aa.token===bb.token || a.token!==bb.token || b.token!==aa.token
      || Math.abs(a.x!-b.x!)+Math.abs(a.y!-b.y!)!==1) return []
  const counts=tokenCounts(before.entities)
  const uniqueA=counts.get(aa.token)===1&&counts.get(bb.token)!>1
  const uniqueB=counts.get(bb.token)===1&&counts.get(aa.token)!>1
  if (uniqueA===uniqueB) return []
  const [from,to]=uniqueA?[a,b]:[b,a]
  return many('move',[from.id,to.id],{motion:{from:from.id,to:to.id},before:old.get(from.id)?.label,after:'第 '+(to.y!+1)+' 行 · 第 '+(to.x!+1)+' 列'})
}

function tokenCounts(entities:Entity[]) {
  const counts=new Map<string,number>()
  for (const entity of entities) if (entity.token!==undefined) counts.set(entity.token,(counts.get(entity.token)??0)+1)
  return counts
}

function snapshotFacts(part:SceneComponent,before:Projection|undefined,after:Projection):Fact[] {
  if (after.reason) return []
  if (!before || before.reason || before.frame!==after.frame) return many('create',after.entities.map(entity=>entity.id),{after:summarize(after.entities)})
  const earlier=mapOf(before.entities), later=mapOf(after.entities)
  const added=after.entities.filter(entity=>!earlier.has(entity.id)), removed=before.entities.filter(entity=>!later.has(entity.id))
  const retained=after.entities.filter(entity=>earlier.has(entity.id))
  const changed=retained.filter(entity=>entity.signature!==earlier.get(entity.id)!.signature)
  const sameSize=!added.length&&!removed.length
  const priorCounts=tokenCounts(before.entities), presentCounts=tokenCounts(after.entities)
  const ambiguous=(part.type==='sequence'||part.type==='ring')&&part.identity.by==='member' && [...added,...removed].some(entity=>{
    const key=entity.token
    return key!==undefined&&!key.startsWith('ref:')&&Math.max(priorCounts.get(key)??0,presentCounts.get(key)??0)>1
  })
  const isPositioned=part.type==='plane'||part.type==='timeline'
  const positional=retained.filter(entity=>{
    const old=earlier.get(entity.id)!
    if (isPositioned) return old.x!==entity.x || old.y!==entity.y
    if (!sameSize || !['sequence','ring'].includes(part.type) || old.object!==entity.object) return false
    return old.slot!==entity.slot && old.token!==undefined && priorCounts.get(old.token)===1 && presentCounts.get(old.token)===1
  })
  const oldEdges=new Set(before.edges.map(edge=>edge.id)), newEdges=new Set(after.edges.map(edge=>edge.id))
  const attached=after.edges.filter(edge=>!oldEdges.has(edge.id))
  const detached=before.edges.filter(edge=>!newEdges.has(edge.id))
  const amounts=changed.map(entity=>[earlier.get(entity.id)!.value,entity.value] as const)
  const differences=amounts.map(([a,b])=>a!==undefined&&b!==undefined?b-a:0)
  const tolerance=Number.EPSILON*Math.max(1,...amounts.flatMap(pair=>pair.map(value=>Math.abs(value??0))))*4
  const transfer=part.type==='resource'&&sameSize&&changed.length===2&&differences[0]*differences[1]<0&&Math.abs(differences[0]+differences[1])<=tolerance
  const donor=differences[0]<0?0:1
  const grid=part.type==='grid'?gridMove(before,after,changed):[]
  const facts=[
    ...ambiguous ? [{action:'update' as const,ids:[...new Set([...after.entities,...removed].map(entity=>entity.id))],ambiguous,before:before.entities.length+' 个实体',after:after.entities.length+' 个实体'}]
      : [...many('create',added.map(entity=>entity.id),{after:summarize(added)}),...many('remove',removed.map(entity=>entity.id),{before:summarize(removed)})],
    ...many('link',[...new Set(attached.flatMap(edge=>[edge.from,edge.to]))],{after:attached.length+' 条连接'}),
    ...many('unlink',[...new Set(detached.flatMap(edge=>[edge.from,edge.to]))],{before:detached.length+' 条连接'}),
    ...many('move',positional.map(entity=>entity.id),{before:summarize(positional.map(entity=>earlier.get(entity.id)!)),after:summarize(positional)}),
    ...grid,
    ...part.type==='sequence'?groups(before,after):[],
    ...transfer ? many('transfer',changed.map(entity=>entity.id),{before:summarize(changed.map(entity=>earlier.get(entity.id)!)),after:summarize(changed),
      transfer:{from:changed[donor].label,to:changed[1-donor].label,amount:Math.abs(differences[donor])}}) : [],
    ...many('update',changed.map(entity=>entity.id),{before:summarize(changed.map(entity=>earlier.get(entity.id)!)),after:summarize(changed)}),
  ]
  return facts
}

export const behaviorRegistry:Record<Action,{effect:'enter'|'exit'|'shift'|'edge'|'highlight'|'resource'; explain:string}>={
  create:{effect:'enter',explain:'在此组件中观察到 {after} 进入可见状态。'},
  remove:{effect:'exit',explain:'{before} 离开了这个组件的可见状态。'},
  move:{effect:'shift',explain:'{component} 中可辨认实体的位置发生变化。'},
  swap:{effect:'shift',explain:'这一行实际交换了所标出的两个位置。'},
  link:{effect:'edge',explain:'{component} 新增 {after}。'},
  unlink:{effect:'edge',explain:'{component} 撤去 {before}。'},
  compare:{effect:'highlight',explain:'实际比较 {before}，{after}。'},
  select:{effect:'highlight',explain:'标出的实体满足配置的比较条件。'},
  reject:{effect:'highlight',explain:'标出的实体未满足配置的比较条件。'},
  update:{effect:'highlight',explain:'{component} 从 {before} 更新为 {after}。'},
  visit:{effect:'highlight',explain:'程序实际读取了标出的位置。'},
  backtrack:{effect:'shift',explain:'{component} 回到了此前记录过的实体布局和状态。'},
  merge:{effect:'shift',explain:'相同的可辨认成员从 {before} 合入 {after}。'},
  split:{effect:'shift',explain:'相同的可辨认成员从 {before} 分为 {after}。'},
  transfer:{effect:'resource',explain:'两个资源值等量一增一减。{before} → {after}。'},
}
const order:Action[]=['swap','reject','select','compare','backtrack','transfer','merge','split','unlink','link','move','remove','create','update','visit']
export function behaviorFacts(part:SceneComponent,event:TraceEvent,before:Projection|undefined,after:Projection,revisited:boolean) {
  if (after.reason) return []
  const observed=observedEvent(part,event,after)
  const facts=['line_after','function_call','line_before','program_end'].includes(event.type)?snapshotFacts(part,before,after):[]
  if (revisited && part.rules?.some(rule=>rule.when==='backtrack') && facts.some(fact=>fact.action==='remove'||fact.action==='move'||fact.action==='unlink'))
    facts.push({action:'backtrack',ids:facts.flatMap(fact=>fact.ids)})
  const enabled=[...observed,...facts].filter(fact=>{
    const rule=part.rules?.find(rule=>rule.when===fact.action)
    return (rule?.enabled ?? true) && fact.ids.length>=(rule?.minCount??1)
      && (!rule?.trigger || (rule.trigger==='observed')===!!fact.observed)
  })
  return enabled.sort((a,b)=>order.indexOf(a.action)-order.indexOf(b.action))
}

export function explainFact(part:SceneComponent,fact:Fact,line:number) {
  const rule=part.rules?.find(rule=>rule.when===fact.action)
  const values={component:part.title,before:fact.before??'已观测状态',after:fact.after??'已观测状态',count:String(fact.ids.length),line:String(line)}
  const fill=(template:string)=>template.replace(/\{(component|before|after|count|line)\}/g,(_,key:keyof typeof values)=>values[key])
  const note=fact.ambiguous?' 等值成员的个别身份无法由这一步区分。':''
  return fill(behaviorRegistry[fact.action].explain)+note+(rule?.explain?' 配置说明「'+fill(rule.explain)+'」':'')
}
