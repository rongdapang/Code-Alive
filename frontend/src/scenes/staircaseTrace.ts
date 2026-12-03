import type { TraceEvent } from '../execution/types'
import type { SemanticEvent } from './types'

type Slot = { key:number; value:number }
interface Operation { event:TraceEvent; anchor:number; slot:Slot; sources:Slot[]; firstRead:number }
const nonnegative=(value:unknown):value is number=>typeof value==='number'&&Number.isSafeInteger(value)&&value>=0

function snapshot(event:TraceEvent,id:string) {
  const table=event.state.objects[id]
  if (!table || !['list','dict'].includes(table.type) || table.truncated || !table.items) return
  const values=new Map<number,number>()
  for (const [index,item] of table.items.entries()) {
    const key=table.type==='dict'?item.key:index
    if (!nonnegative(key)) return
    if (nonnegative(item.value)) values.set(key,item.value)
    else if (item.value!==null) return
  }
  return values
}
function read(event:TraceEvent|undefined,id:string):Slot|undefined {
  if (!event || event.type!=='access' || !event.detail?.observed || event.detail.objectId!==id) return
  const key=event.detail.indices?.[0]??event.detail.key
  const value=event.detail.value
  if (nonnegative(key) && nonnegative(value)) return {key,value}
}

export function staircaseEvents(raw:TraceEvent[],mode:'stairs'|'memo'|'infer'):SemanticEvent[] {
  const operations=new Map<string,Operation[]>(), outputs=new Map<string,{event:TraceEvent;anchor:number;slot:Slot}>()
  const lookup=new Map<number,{event:TraceEvent;anchor:number}>()
  const printReads=new Map<number,TraceEvent>()
  for (const [anchor,event] of raw.entries()) {
    if (!event?.state?.objects) continue
    const detail=event.detail
    lookup.set(event.step,{event,anchor})
    if (!detail?.observed) continue
    if (event.type==='access' && detail.printOperand && detail.beforeStep!==undefined) printReads.set(detail.beforeStep,event)
    if (event.type==='stdout' && detail.beforeStep!==undefined) {
      const operand=printReads.get(detail.beforeStep)
      const id=operand?.detail?.objectId
      if (!id || operand?.frameId!==event.frameId || operand.line!==event.line) continue
      const slot=read(operand,id)
      if (slot && typeof detail.value==='string' && detail.value.trim()===String(slot.value)
         && snapshot(event,id)?.get(slot.key)===slot.value) outputs.set(id,{event,anchor,slot})
    }
    if (event.type!=='recurrence' || !detail.objectId || !nonnegative(detail.key) || !nonnegative(detail.value)
       || !detail.operandSteps?.length || detail.operandSteps.length>72) continue
    const {objectId:id,key,value}=detail
    const operands=detail.operandSteps.map(step=>lookup.get(step))
    const sources=operands.map(entry=>read(entry?.event,id))
    if (!sources.every((source):source is Slot=>!!source && source.key<key) || operands.some(entry=>!entry || entry.anchor>=anchor)
      || new Set(detail.operandSteps).size!==sources.length || sources.reduce((sum,source)=>sum+source.value,0)!==value
      || snapshot(event,id)?.get(key)!==value) continue
    if (!operations.has(id)) operations.set(id,[])
    operations.get(id)!.push({event,anchor,slot:{key,value},sources,firstRead:operands[0]!.anchor})
  }

  const ranked=[...operations].sort((a,b)=>new Set(b[1].map(op=>op.slot.key)).size-new Set(a[1].map(op=>op.slot.key)).size)
  const picked=ranked.find(([,ops])=>mode!=='infer'||new Set(ops.map(op=>op.slot.key)).size>=2)
  const small=mode==='stairs'?[...outputs].find(([,out])=>out.slot.key<=1):undefined
  const chosen=picked?.[0]??small?.[0]
  if (!chosen) return []
  const id:string=chosen
  const ops=picked?.[1]??[], output=outputs.get(id)
  const goal=output?.slot.key??null
  const extent=Math.max(0,goal??0,...ops.map(op=>op.slot.key))
  const firstLimit=ops[0]?.firstRead??output?.anchor??0
  const firstTarget=ops[0]?.slot.key??(goal??0)+1
  const readyAnchor=raw.findIndex((event,index)=>index<firstLimit &&
    ['line_after','function_call'].includes(event.type) && !!snapshot(event,id)?.size)
  const events:SemanticEvent[]=[]
  const known=new Set<number>()
  function emit(event:TraceEvent,anchor:number,action:string,level:number,sources:Slot[]=[],start=anchor) {
    const values=snapshot(event,id)
    if (!values) return
    const counts=Object.fromEntries([...known].flatMap(key=>values.has(key)?[[String(key),values.get(key)!]]:[]))
    events.push({anchor,start:Math.min(start,(events.at(-1)?.anchor??-1)+1),end:anchor,rawStep:event.step,line:event.line,
      frame:{kind:'stairs',action,data:{extent,goal,level,counts,sources,physical:mode!=='infer'}}})
  }
  if (readyAnchor>=0) {
    const initial=snapshot(raw[readyAnchor],id)!
    for (const key of initial.keys()) if (key<firstTarget) known.add(key)
    if (known.size) emit(raw[readyAnchor],readyAnchor,'ready',Math.max(...known))
  }
  for (const {event,anchor,slot,sources,firstRead} of ops) {
    known.add(slot.key)
    for (const source of sources) known.add(source.key)
    emit(event,anchor,'count-step',slot.key,sources,firstRead)
  }
  if (output && output.anchor>(events.at(-1)?.anchor??-1)) {
    known.add(output.slot.key)
    const sources=[...ops].reverse().find(op=>op.slot.key===output.slot.key&&op.slot.value===output.slot.value)?.sources??[]
    emit(output.event,output.anchor,'done',output.slot.key,sources)
  }
  return events
}
