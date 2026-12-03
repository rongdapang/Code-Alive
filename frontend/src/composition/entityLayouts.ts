import type { Entity, Projection } from './projectEntities'
import type { SceneComponent } from './schema'
export interface Extent {ids:string[]; minX:number;maxX:number;minY:number;maxY:number;amount:number}
export function extend(extent:Extent|undefined,projection:Projection):Extent {
  const result=extent??{ids:[],minX:Infinity,maxX:-Infinity,minY:Infinity,maxY:-Infinity,amount:1}
  for (const entity of projection.entities) {
    if (result.ids.length<150 && !result.ids.includes(entity.id)) result.ids.push(entity.id)
    if (entity.x!==undefined) {result.minX=Math.min(result.minX,entity.x);result.maxX=Math.max(result.maxX,entity.x,entity.end??entity.x)}
    if (entity.y!==undefined) {result.minY=Math.min(result.minY,entity.y);result.maxY=Math.max(result.maxY,entity.y)}
    result.amount=Math.max(result.amount,Math.abs(entity.value??0),entity.capacity??0)
  }
  return result
}
export interface Position {x:number;y:number}
const interpolate=(value:number,min:number,max:number,start:number,length:number)=>max>min&&Number.isFinite(max-min)?start+(value-min)/(max-min)*length:start+length/2

function treeLevels(projection:Projection) {
  const inbound=new Set(projection.edges.map(edge=>edge.to))
  const roots=projection.entities.filter(entity=>!inbound.has(entity.id))
  const levels=new Map<string,number>()
  for (const root of [...roots,...projection.entities]) {
    if (levels.has(root.id)) continue
    const queue=[root.id]
    levels.set(root.id,0)
    for (let i=0;i<queue.length;i++) {
      const parent=queue[i]
      for (const edge of projection.edges) if(edge.from===parent && !levels.has(edge.to)) {
        levels.set(edge.to,levels.get(parent)!+1);queue.push(edge.to)
      }
    }
  }
  const rows=new Map<number,string[]>()
  for(const [id,level] of levels) {
    if (!rows.has(level)) rows.set(level,[])
    rows.get(level)!.push(id)
  }
  return rows
}

export const spatialLayouts=new Set(['circle','network','tree','coordinates'])
export function entityPositions(part:SceneComponent,projection:Projection,extent:Extent) {
  const points=new Map<string,Position>()
  if (part.layout==='tree') {
    const levels=treeLevels(projection)
    for (const [depth,ids] of levels) ids.forEach((id,i)=>points.set(id,{x:15+(i+1)/(ids.length+1)*70,y:10+(depth+1)/(levels.size+1)*80}))
    return points
  }
  for(const [i,entity] of projection.entities.entries()) {
    if (part.layout==='coordinates') {
      points.set(entity.id,{x:interpolate(entity.x!,extent.minX,extent.maxX,12,76),y:100-interpolate(entity.y!,extent.minY,extent.maxY,15,70)})
      continue
    }
    if (part.layout==='network') {
      const index=extent.ids.indexOf(entity.id)
      const count=Math.max(1,extent.ids.length,projection.entities.length)
      const columns=Math.max(2,Math.ceil(Math.sqrt(count*1.35))), rows=Math.ceil(count/columns)
      const slot=index>=0?index:i
      points.set(entity.id,{x:10+(slot%columns+.5)/columns*80,y:7+(Math.floor(slot/columns)+.5)/rows*86})
      continue
    }
    const angle=i/Math.max(1,projection.entities.length)*Math.PI*2-Math.PI/2
    points.set(entity.id,{x:50+Math.cos(angle)*37,y:50+Math.sin(angle)*35})
  }
  return points
}
export function timeBounds(entity:Entity,i:number,extent:Extent) {
  const start=entity.x===undefined?0:interpolate(entity.x,extent.minX,extent.maxX,0,100)
  const end=entity.end===undefined?start:interpolate(entity.end,extent.minX,extent.maxX,0,100)
  return {left:Math.max(0,Math.min(start,end))+'%',width:Math.max(4,Math.abs(end-start))+'%',order:entity.x??i}
}
