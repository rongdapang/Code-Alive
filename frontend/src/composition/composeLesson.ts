import type { TraceEvent } from '../execution/types'
import type { SemanticEvent } from '../scenes/types'
import { behaviorFacts, explainFact, type Fact } from './behaviorRegistry'
import { project, type Projection } from './projectEntities'
import { validateScene, type SceneComponent, type SceneSchema } from './schema'
import { extend, type Extent } from './entityLayouts'

export interface CompositionLesson {
  schema?:SceneSchema; origin:'auto'|'custom'; error?:string; events:SemanticEvent[]; extents?:Record<string,Extent>
}
const relevant=new Set(['line_before','line_after','function_call','program_end','access','comparison','swap'])
const stamp=(projection:Projection)=>JSON.stringify([projection.frame,projection.entities.map(entity=>[entity.id,entity.signature]),projection.edges.map(edge=>edge.id)])

export function composeLesson(raw:TraceEvent[],source:unknown,origin:CompositionLesson['origin']):CompositionLesson {
  const validation=validateScene(source)
  if (!validation.scene) return {origin,events:[],error:validation.error}
  const schema=validation.scene
  const events:SemanticEvent[]=[]
  const extents:Record<string,Extent>=Object.create(null)
  const previous=new Map<string,{projection:Projection;anchor:number;signature:string}>()
  const visited=new Map<string,Set<string>>()
  const rawSteps=new Map<number,number>()
  const pending=new Map<number,number>()
  for(const [position,event] of raw.entries()) {
    rawSteps.set(event.step,position)
    if (event.type==='swap'&&event.detail?.observed&&event.detail.beforeStep!==undefined)
      pending.set(event.detail.beforeStep,position)
  }
  for (const [anchor,event] of raw.entries()) {
    if (!relevant.has(event.type)) continue
    const acts:NonNullable<SemanticEvent['frame']['composition']>=[]
    let line=event.line, start=events.length?events[events.length-1].anchor+1:anchor
    for (const part of schema.components) {
      const next=project(part,event)
      const prior=previous.get(part.id)
      if (next.reason) {
        if (['program_end','line_before','line_after'].includes(event.type) && prior) {
          acts.push({component:part.id,action:'update',ids:[],explanation:part.title+' · '+next.reason,previous:prior.anchor})
          previous.delete(part.id)
        }
        continue
      }
      const signature=stamp(next)
      if (signature!==prior?.signature) extents[part.id]=extend(extents[part.id],next)
      const memory=visited.get(part.id)??new Set<string>()
      const undo=signature!==prior?.signature && memory.has(signature)
      const useFacts=behaviorFacts(part,event,prior?.projection,next,undo)
      if (prior && next.frame===prior.projection.frame && useFacts.some(fact=>!fact.observed)
        && event.type==='line_after' && event.detail?.beforeStep!==undefined
        && pending.has(event.detail.beforeStep) && raw[pending.get(event.detail.beforeStep)!].detail?.objectId===next.root) continue
      const primary=useFacts[0]
      if (primary) {
        const rule=part.rules?.find(rule=>rule.when===primary.action)
        const cause=event.detail?.beforeStep===undefined?undefined:rawSteps.get(event.detail.beforeStep)
        if (cause!==undefined) {
          if (rule?.source==='cause') line=raw[cause]?.line??line
          start=Math.min(start,cause)
        }
        acts.push({...primary,component:part.id,explanation:explainFact(part,primary,line),previous:prior?.anchor})
      }
      if (signature!==prior?.signature||primary) {
        previous.set(part.id,{projection:next,anchor,signature})
        if (memory.size<600 && next.entities.length) { memory.add(signature);visited.set(part.id,memory) }
      }
    }
    if (acts.length) events.push({anchor,start,end:anchor,rawStep:event.step,line,frame:{
      kind:'composition',action:acts[0].action,data:{},composition:acts,
    }})
  }
  const last=events.at(-1), terminal=raw.at(-1), finalAnchor=raw.length-1
  if (last && terminal && last.anchor<finalAnchor) events.push({
    anchor:finalAnchor,start:last.anchor+1,end:finalAnchor,rawStep:terminal.step,line:terminal.line,
    frame:{kind:'composition',action:terminal.type==='program_end'?'done':'snapshot',data:{},composition:[]},
  })
  return {origin,schema,events,extents,error:!events.length?'当前轨迹没有可展示的绑定实体或变化。可调整绑定和实体类型。':undefined}
}

export interface ComposedAction extends Fact { component:string; explanation:string; previous?:number }
export function componentAction(event:SemanticEvent|undefined,part:SceneComponent) {
  return event?.frame.composition?.find(action=>action.component===part.id)
}
