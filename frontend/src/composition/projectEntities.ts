import type { TraceEvent, TraceItem, TraceObject, TraceState, TraceValue } from '../execution/types'
import { idOf } from '../visualization/state'
import type { DataBinding, SceneComponent } from './schema'

type Scalar = string | number | boolean | null
export interface Entity {
  id:string; label:string; detail?:string; value?:number; capacity?:number; x?:number; y?:number; end?:number
  object?:string; slot?:number; group?:string[]; signature:string; token?:string
}
export interface Edge { id:string; from:string; to:string; label?:string }
export interface Projection { entities:Entity[]; edges:Edge[]; reason?:string; root?:string; rows?:number; columns?:number; frame?:string }

const numeric=(value:TraceValue|undefined)=>typeof value==='number' && Number.isFinite(value) ? value : undefined
const scalar=(value:TraceValue|undefined):value is Scalar=>value===null||typeof value==='string'||typeof value==='boolean'||numeric(value)!==undefined
const keyOf=(value:TraceValue|undefined)=>scalar(value)?JSON.stringify(value):undefined
const text=(value:TraceValue|undefined)=>scalar(value)?(value===null?'空':String(value)).slice(0,65):undefined
const object=(state:TraceState,value:TraceValue|undefined)=>state.objects[idOf(value)??'']
const none=(reason:string):Projection=>({entities:[],edges:[],reason})
const own=(record:Record<string,TraceValue>|undefined,key:string)=>record && Object.hasOwn(record,key) ? record[key] : undefined

export function bound(event:TraceEvent,binding:DataBinding):{value:TraceValue; frame?:string}|undefined {
  if (binding.scope!=='global') {
    for (let i=event.state.frames.length-1;i>=0;i--) {
      const frame=event.state.frames[i]
      if (binding.frame && binding.frame!==frame.name || binding.scope==='local' && frame.name==='<module>') continue
      const value=own(frame.locals,binding.name)
      if (value!==undefined) return {value,frame:frame.name==='<module>'?undefined:frame.id}
    }
  }
  if (binding.scope!=='local') {
    const value=own(event.state.globals,binding.name)
    if (value!==undefined) return {value}
  }
}

function field(state:TraceState,item:TraceItem,index:number,name:string|undefined):TraceValue|undefined {
  if (name===undefined) return
  if (name==='$value') return item.value
  if (name==='$key') return item.key
  if (name==='$index') return index
  const record=object(state,item.value)
  if (record?.truncated) return
  const attribute=own(record?.attrs,name)
  return attribute!==undefined ? attribute : record?.items?.find((entry,i)=>record.type==='dict'?entry.key===name:String(i)===name)?.value
}
function identity(part:SceneComponent,state:TraceState,item:TraceItem,i:number) {
  switch (part.identity.by) {
    case 'index': return 'slot:'+i
    case 'key': return keyOf(item.key)
    case 'field': return keyOf(field(state,item,i,part.identity.field))
    case 'ref': return idOf(item.value)
    default: return item.id
  }
}
function members(obj:TraceObject|undefined) { return obj && !obj.truncated ? obj.items : undefined }
function itemText(state:TraceState,item:TraceItem,index:number) {
  const val=text(item.value), key=text(item.key)
  const record=object(state,item.value)
  const label=text(own(record?.attrs,'label'))??text(own(record?.attrs,'name'))
  return key!==undefined ? key : val ?? label ?? (record ? record.type+' '+record.id : '成员 '+(index+1))
}

function collectionEntity(part:SceneComponent,state:TraceState,item:TraceItem,index:number,root?:string):Entity|undefined {
  const id=identity(part,state,item,index)
  if (id===undefined) return
  const props=part.properties
  const labelValue=field(state,item,index,props?.label)
  const rawValue=props?.value ? field(state,item,index,props.value) : item.value
  const value=numeric(rawValue)
  const label=text(labelValue)??itemText(state,item,index)
  const detail=text(field(state,item,index,props?.detail))??(item.key!==undefined?text(rawValue):undefined)
  const x=numeric(field(state,item,index,props?.x))
  const y=numeric(field(state,item,index,props?.y))
  const end=numeric(field(state,item,index,props?.end))
  const capacity=numeric(field(state,item,index,props?.capacity))
  const group=members(object(state,item.value))?.map(member=>{
    const id=idOf(member.value)
    return id ? 'ref:'+id : 'value:'+keyOf(member.value)
  })
  const token=idOf(item.value) ? 'ref:'+idOf(item.value) : keyOf(item.value)
  return {id,label,detail,value,x,y,end,capacity,object:root,slot:index,group,token,
    signature:JSON.stringify([label,detail,scalar(rawValue)?rawValue:idOf(rawValue),value,x,y,end,capacity,group])}
}
function pointOf(obj:TraceObject|undefined) {
  const items=members(obj)
  if (obj?.type!=='dict' && items?.length===2) {
    const a=numeric(items[0].value), b=numeric(items[1].value)
    if (a!==undefined && b!==undefined) return [a,b] as const
  }
}
function finish(entities:(Entity|undefined)[],edges:Edge[]=[]):Projection {
  if (entities.some(entry=>!entry) || new Set(entities.map(entity=>entity?.id)).size!==entities.length)
    return none('当前数据缺少唯一身份。请选择按位置或轨迹成员识别。')
  return {entities:entities as Entity[],edges}
}
function edge(from:string,to:string,label?:string):Edge {
  return {id:JSON.stringify([from,to,label]),from,to,label}
}

function referenceGraph(part:SceneComponent,state:TraceState,value:TraceValue):Projection {
  const root=object(state,value)
  if (!root || root.truncated) return none('需要有完整快照的引用对象。')
  const queue=!root.attrs && root.items ? root.items.map(entry=>entry.value) : [value]
  const entities:Entity[]=[], edges:Edge[]=[]
  const seen=new Set<string>()
  const identities=new Map<string,string>()
  for (let index=0;index<queue.length;index++) {
    const record=object(state,queue[index])
    if (!record || seen.has(record.id)) continue
    if (seen.size>=72 || record.truncated) return none('引用网络超出当前快照的完整范围。')
    seen.add(record.id)
    const item={id:record.id,value:queue[index]}
    const node=collectionEntity(part,state,item,entities.length,record.id)
    if (!node) return none('引用节点缺少所选的身份字段。')
    identities.set(record.id,node.id)
    entities.push({...node,slot:undefined})
    const names=part.relation?.fields
    const references:[string,TraceValue][]=Object.entries(record.attrs??{})
      .filter(([name])=>!names?.length||names.includes(name))
    if(!names?.length) for(const [i,member] of (record.items??[]).entries()) references.push([text(member.key)??String(i),member.value])
    for (const [name,target] of references) {
      const child=object(state,target)
      if (!child) continue
      queue.push(target); edges.push(edge(record.id,child.id,name))
      if (edges.length>144) return none('关系超过 144 条，当前场景无法完整显示。')
    }
  }
  if (!entities.length) return !queue.length ? finish([]) : none('来源中没有可验证的对象引用。')
  return finish(entities,edges.map(connection=>edge(identities.get(connection.from)!,identities.get(connection.to)!,connection.label)))
}
function declaredGraph(part:SceneComponent,state:TraceState,root:TraceObject|undefined):Projection {
  const items=members(root)
  if (!items) return none('需要完整的节点集合。')
  const adjacency=part.relation?.mode==='adjacency'
  if (adjacency && root?.type!=='dict') return none('邻接关系需要以节点标识为键的字典。')
  const projected=finish(items.map((item,i)=>collectionEntity(adjacency?{...part,identity:{by:'key'}}:part,state,item,i,root?.id)))
  if (projected.reason) return projected
  const ids=new Set(projected.entities.map(entity=>entity.id))
  for (const [i,item] of items.entries()) {
    const sources=adjacency?[item.value]:(part.relation?.fields??[]).map(name=>field(state,item,i,name))
    for (const target of sources) {
      if (target===null || target===undefined) continue
      const targetObject=object(state,target)
      const list=members(targetObject)
      if (targetObject && !list) return none('关系字段需要完整的数组或单个节点标识。')
      for (const value of list?.map(entry=>entry.value)??[target]) {
        const id=keyOf(value)
        if (!id || !ids.has(id)) return none('至少有一个关系目标在当前节点集合中缺失。')
        projected.edges.push(edge(projected.entities[i].id,id))
        if (projected.edges.length>144) return none('关系超过 144 条，当前场景无法完整显示。')
      }
    }
  }
  projected.edges=[...new Map(projected.edges.map(entry=>[entry.id,entry])).values()]
  return projected
}
export function project(part:SceneComponent,event:TraceEvent):Projection {
  const binding=bound(event,part.binding)
  if (!binding) return none('此步骤还没有可用的绑定变量。')
  const {value,frame}=binding, {state}=event
  const root=object(state,value), items=members(root)
  if (root?.truncated) return none('执行快照对这份数据进行了截断。')
  let result:Projection
  if (part.type==='graph'||part.type==='hierarchy') {
    result=part.relation && part.relation.mode!=='references'?declaredGraph(part,state,root):referenceGraph(part,state,value)
  } else if (part.type==='grid') {
    const rows=items?.map(row=>members(object(state,row.value)))
    const columns=rows?.[0]?.length??0
    if (!rows || rows.some(row=>!row || row.length!==columns) || rows.length*columns>324 || items?.some(item=>object(state,item.value)?.type==='dict'))
      return none('网格需要最多 324 格的完整矩形序列。')
    const cells=rows.flatMap((row,y)=>row!.map((item,x)=>{
      const entity=collectionEntity(part,state,item,x,object(state,items![y].value)?.id)
      return entity && {...entity,id:'cell:'+y+':'+x,x,y,group:undefined}
    }))
    result={...finish(cells),rows:rows.length,columns}
  } else if (part.type==='plane' && !part.properties?.x && !part.properties?.y && pointOf(root)) {
    const [x,y]=pointOf(root)!
    result=finish([{id:'point',label:part.title,x,y,signature:JSON.stringify([x,y])}])
  } else {
    const data=items??(part.type==='state'||part.type==='resource'||part.type==='plane'
      ? root?.attrs ? [{id:root.id,value}] : scalar(value) || part.type==='state' ? [{id:'value',value}] : undefined
      : undefined)
    if (!data) return none('这个实体类型需要可用的集合或对应的数值字段。')
    result=finish(data.map((item,i)=>{
      const entity=collectionEntity(part,state,item,i,root?.id)
      if (!entity) return
      if (part.type==='plane' && !part.properties?.x && !part.properties?.y) {
        const point=pointOf(object(state,item.value))
        return point && {...entity,x:point[0],y:point[1],signature:JSON.stringify([entity.signature,point])}
      }
      return entity
    }))
    if (!result.reason && part.type==='plane' && result.entities.some(entity=>entity.x===undefined||entity.y===undefined))
      return none('坐标平面需要实际的 x、y 数值。')
    if (!result.reason && part.type==='resource' && result.entities.some(entity=>entity.value===undefined))
      return none('资源条需要实际的数值。')
    if (!result.reason && part.type==='timeline' && part.properties?.x && result.entities.some(entity=>entity.x===undefined))
      return none('时间轴的开始字段需要实际的数值。')
  }
  return {...result,root:root?.id,frame}
}

export function availableBindings(events:TraceEvent[]) {
  const found=new Map<string,DataBinding>()
  for (const event of events) {
    for (const name of Object.keys(event.state.globals)) found.set('global:'+name,{name,scope:'global'})
    for (const frame of event.state.frames) if(frame.name!=='<module>')
      for (const name of Object.keys(frame.locals)) found.set(frame.name+':'+name,{name,scope:'local',frame:frame.name})
    if (found.size>=250) break
  }
  return [...found.values()]
}
