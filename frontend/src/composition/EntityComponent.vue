<script setup lang="ts">
import { computed, useId } from 'vue'
import { ArrowRight, Box, Circle, MapPin, Package, Square, UserRound, Workflow } from 'lucide-vue-next'
import { actionLabels, type SceneComponent } from './schema'
import { behaviorRegistry } from './behaviorRegistry'
import type { ComposedAction } from './composeLesson'
import type { Projection } from './projectEntities'
import { entityPositions, extend, spatialLayouts, timeBounds, type Extent } from './entityLayouts'
const props=defineProps<{part:SceneComponent;projection:Projection;extent?:Extent;action?:ComposedAction;animate?:boolean;forward?:boolean}>()
const selected=defineModel<string>('selected',{default:''})
const extent=computed(()=>props.extent??extend(undefined,props.projection))
const positions=computed(()=>entityPositions(props.part,props.projection,extent.value))
const spatial=computed(()=>spatialLayouts.has(props.part.layout))
const icon=computed(()=>({value:null,person:UserRound,city:MapPin,task:Workflow,item:Package,tile:Square,node:Circle})[props.part.appearance])
const effect=computed(()=>props.action?behaviorRegistry[props.action.action].effect:undefined)
const color=computed(()=>props.part.rules?.find(rule=>rule.when===props.action?.action)?.color ??
  (props.action?.action==='reject'?'red':props.action?.action==='select'?'green':props.action?.action==='backtrack'?'amber':'blue'))
const gridMotion=computed(()=>{
  const move=props.action?.motion
  if (!move || !props.forward) return
  const from=props.projection.entities.find(entity=>entity.id===move.from),to=props.projection.entities.find(entity=>entity.id===move.to)
  if (!from||!to) return
  return {id:to.id,x:from.x!-to.x!,y:from.y!-to.y!}
})
const uid='arrow-'+useId()
const timeline=computed(()=>props.projection.entities.map((entity,i)=>({entity,bounds:timeBounds(entity,i,extent.value)})).sort((a,b)=>a.bounds.order-b.bounds.order))
function coordinate(id:string,axis:'x'|'y') { return positions.value.get(id)?.[axis]??50 }
function target(id:string,from:string,axis:'x'|'y') {
  const x=coordinate(id,'x')-coordinate(from,'x'),y=coordinate(id,'y')-coordinate(from,'y')
  const length=Math.hypot(x,y)
  return coordinate(id,axis)-(length>5?(axis==='x'?x:y)*4/length:0)
}
function pick(id:string) { selected.value=selected.value===id?'':id }
</script>
<template>
  <section class="entity-component" :class="[{motion:animate},'skin-'+part.appearance,'color-'+color]" :data-component="part.id" :data-entity-type="part.type" :data-effect="effect" :aria-label="part.title">
    <header class="entity-heading"><div><h3>{{part.title}}</h3><span v-if="part.type==='plane'" class="small muted">X → · Y ↑</span><span v-else-if="part.type==='timeline'" class="small muted">{{part.properties?.x?'观测时间':'记录顺序'}}</span></div><span v-if="action" class="action-caption">{{actionLabels[action.action]}}</span></header>
    <div v-if="action?.transfer" class="transfer-flow small"><span>{{action.transfer.from}}</span><span class="transfer-token">{{action.transfer.amount}}</span><ArrowRight :size="14" aria-hidden="true" /><span>{{action.transfer.to}}</span></div>
    <p v-if="projection.reason" class="entity-message">{{projection.reason}}</p>
    <p v-else-if="!projection.entities.length" class="entity-message">当前没有实体</p>
    <div v-else-if="spatial" class="spatial-frame" :class="'layout-'+part.layout" :style="{'--plot-height':part.type==='graph'||part.type==='hierarchy'?Math.max(150,Math.min(360,projection.entities.length*30))+'px':undefined}">
      <svg v-if="part.layout!=='circle'" class="edge-map" viewBox="0 0 100 100" preserveAspectRatio="none" aria-label="实体连接">
        <defs><marker :id="uid" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0,0 L8,4 L0,8 z" fill="currentColor" /></marker></defs>
        <TransitionGroup :css="!!animate" name="edge">
          <g v-for="edge in projection.edges" :key="edge.id" class="real-edge" :class="{active:action?.ids.includes(edge.from)&&action?.ids.includes(edge.to)}" :data-edge="edge.id">
            <title>{{edge.label||'已观测连接'}}</title>
            <path v-if="edge.from===edge.to" :d="'M'+coordinate(edge.from,'x')+' '+coordinate(edge.from,'y')+' c10 -9 13 8 3 5'" :marker-end="'url(#'+uid+')'" />
            <line v-else :x1="coordinate(edge.from,'x')" :y1="coordinate(edge.from,'y')" :x2="target(edge.to,edge.from,'x')" :y2="target(edge.to,edge.from,'y')" :marker-end="'url(#'+uid+')'" />
          </g>
        </TransitionGroup>
      </svg>
      <TransitionGroup tag="div" class="spatial-entities" :css="!!animate" name="spatial">
        <button v-for="entity in projection.entities" :key="entity.id" class="entity spatial-entity" type="button"
          :class="{active:action?.ids.includes(entity.id)}" :data-entity-id="entity.id" :data-x="entity.x" :data-y="entity.y" :aria-pressed="selected===entity.id"
          :style="{left:coordinate(entity.id,'x')+'%',top:coordinate(entity.id,'y')+'%'}" @click="pick(entity.id)">
          <component :is="icon" v-if="icon" :size="15" aria-hidden="true" /><span>{{entity.label}}</span>
          <small v-if="part.type==='plane'">({{entity.x}}, {{entity.y}})</small>
        </button>
      </TransitionGroup>
    </div>
    <TransitionGroup v-else-if="part.type==='timeline'" tag="ol" name="flow" :css="!!animate" class="time-entities">
      <li v-for="{entity,bounds} in timeline" :key="entity.id" :data-entity-id="entity.id" class="time-line">
        <button type="button" class="entity" :class="{active:action?.ids.includes(entity.id)}" :aria-pressed="selected===entity.id" @click="pick(entity.id)"><component :is="icon||Box" :size="15" aria-hidden="true" /><span>{{entity.label}}</span><small v-if="entity.x!==undefined">{{entity.x}}{{entity.end!==undefined?' → '+entity.end:''}}</small></button>
        <div v-if="entity.x!==undefined" class="time-track"><i :style="{left:bounds.left,width:bounds.width}" /></div>
      </li>
    </TransitionGroup>
    <TransitionGroup v-else tag="div" name="flow" :css="!!animate" class="flow-entities" :class="'layout-'+part.layout"
      :style="part.type==='grid'?{'--cells':projection.columns}:undefined">
      <button v-for="entity in projection.entities" :key="entity.id" type="button" class="entity"
        :class="{active:action?.ids.includes(entity.id), 'resource-entity':part.type==='resource'}"
        :aria-label="part.type==='sequence' && entity.slot!==undefined?'下标 '+entity.slot+'，值 '+entity.label:undefined"
        :data-entity-id="entity.id" :data-value="entity.value" :data-x="entity.x" :data-y="entity.y" :aria-pressed="selected===entity.id" @click="pick(entity.id)">
        <span class="entity-content" :class="{'moving-grid':gridMotion?.id===entity.id}" :style="gridMotion?.id===entity.id?{'--dx':gridMotion.x,'--dy':gridMotion.y}:undefined">
          <component :is="icon" v-if="icon" :size="15" aria-hidden="true" /><span>{{entity.label}}</span>
          <small v-if="part.type==='resource'">{{entity.value}}{{entity.capacity!==undefined?' / '+entity.capacity:''}}</small>
          <small v-else-if="entity.detail && entity.detail!==entity.label">{{entity.detail}}</small>
        </span>
        <span v-if="part.type==='resource'" class="amount-track"><i :class="{negative:(entity.value??0)<0}" :style="{width:Math.min(100,Math.abs(entity.value??0)/Math.max(1,entity.capacity??extent.amount)*100)+'%'}" /></span>
      </button>
    </TransitionGroup>
  </section>
</template>

<style scoped>
.entity-component{--accent:var(--blue);--tint:var(--blue-bg);border:1px solid var(--line);border-radius:16px;background:var(--surface);padding:14px;min-width:0}
.color-green{--accent:#21825e;--tint:#21825e14}.color-amber{--accent:#b16a09;--tint:#b16a0914}.color-red{--accent:#bd4459;--tint:#bd445914}.color-violet{--accent:#7856b1;--tint:#7856b114}.color-neutral{--accent:var(--muted);--tint:var(--subtle)}
.entity-heading,.entity-heading>div{display:flex;justify-content:space-between;align-items:center;gap:10px;min-width:0}.entity-heading h3{margin:0;font-size:.95rem;overflow-wrap:anywhere}
.action-caption{color:var(--accent);font-size:.74rem;text-align:right;flex-shrink:0}.entity-message{color:var(--muted);font-size:.84rem;margin:10px 0 0}
.flow-entities{display:flex;gap:7px;position:relative;flex-wrap:wrap;margin-top:12px}.layout-column,.layout-bars{display:grid}.layout-tiles,.layout-cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(72px,1fr))}
.entity{border:1px solid var(--line);background:var(--subtle);color:var(--text);border-radius:10px;min-width:35px;min-height:38px;padding:6px 9px;font-size:.83rem;font-weight:650;display:inline-flex;align-items:center;gap:5px;justify-content:center;max-width:100%;overflow-wrap:anywhere}
.entity small{font-size:.7rem;color:var(--muted);font-weight:500}.entity.active,.entity[aria-pressed=true]{border-color:var(--accent);background:var(--tint)}.entity:focus-visible{outline:2px solid var(--accent)}
.entity-content{display:inline-flex;align-items:center;gap:6px;min-width:0;flex-wrap:wrap;justify-content:center}.entity-content svg{flex:none}.skin-person .entity{border-radius:20px}.skin-city .entity{border-radius:8px 8px 12px 12px}.skin-node .entity{border-radius:999px}.skin-tile .entity{border-radius:5px}
.layout-matrix{display:grid;grid-template-columns:repeat(var(--cells),minmax(35px,1fr));max-width:580px;overflow:auto;max-height:410px;gap:4px}.layout-matrix .entity{min-height:36px;aspect-ratio:1}.layout-matrix svg{display:none}
.layout-matrix .entity.active{position:relative;z-index:1}.motion .moving-grid{position:absolute;inset:0;animation:cell-motion .32s ease-out}
@keyframes cell-motion{from{transform:translate(calc(var(--dx) * (100% + 4px)),calc(var(--dy) * (100% + 4px)));opacity:.72}to{transform:none;opacity:1}}
.spatial-frame{position:relative;min-height:var(--plot-height,225px);margin-top:12px;border-radius:12px;background:var(--subtle);isolation:isolate;overflow:hidden}
.layout-circle{min-height:225px;background:radial-gradient(ellipse at center,transparent 51%,var(--line) 51.5%,transparent 52%)}
.layout-coordinates{background-image:linear-gradient(var(--line) 1px,transparent 1px),linear-gradient(90deg,var(--line) 1px,transparent 1px);background-size:10% 20%}
.edge-map,.spatial-entities{position:absolute;inset:0;width:100%;height:100%}.edge-map{color:var(--muted);overflow:visible}.real-edge line,.real-edge>path{stroke:currentColor;fill:none;vector-effect:non-scaling-stroke;stroke-width:1.55}.real-edge.active{color:var(--accent)}
.spatial-entity{position:absolute;transform:translate(-50%,-50%);max-width:104px;min-width:32px;min-height:32px;padding:4px 7px;z-index:1}.spatial-entity.active{z-index:2}.motion .spatial-entity{transition:left .32s ease,top .32s ease,opacity .22s ease}
.resource-entity{display:grid;grid-template-columns:minmax(75px,auto) 1fr;justify-content:stretch;text-align:left}.resource-entity .entity-content{justify-content:space-between}
.amount-track,.time-track{display:block;border-radius:99px;height:8px;background:var(--line);position:relative;overflow:hidden}.amount-track i,.time-track i{display:block;height:100%;background:var(--accent);border-radius:99px}.amount-track .negative{background:#bd4459}.motion .amount-track i{transition:width .32s ease}
.transfer-flow{display:flex;gap:7px;align-items:center;flex-wrap:wrap;color:var(--accent);margin-top:10px}.transfer-token{padding:2px 8px;border-radius:20px;background:var(--tint)}.motion .transfer-token{animation:transfer-motion .3s ease-out}
@keyframes transfer-motion{from{transform:translateX(-12px);opacity:.38}to{transform:none;opacity:1}}
.time-entities{margin:10px 0 0;list-style:none;padding:0;display:grid;gap:5px;position:relative}.time-line{display:grid;grid-template-columns:minmax(75px,auto) 1fr;align-items:center;gap:8px}.time-line .entity{justify-content:flex-start}.time-track i{position:absolute}
.motion .flow-move,.motion .flow-enter-active,.motion .flow-leave-active{transition:transform .28s ease,opacity .22s ease}.motion .flow-leave-active{position:absolute;pointer-events:none}.motion .flow-enter-from,.motion .flow-leave-to{opacity:0;transform:scale(.86)}
.spatial-enter-from,.spatial-leave-to,.edge-enter-from,.edge-leave-to{opacity:0}.spatial-leave-active,.edge-leave-active,.edge-enter-active{transition:opacity .2s ease;pointer-events:none}
@media(max-width:540px){.entity-component{padding:10px}.spatial-entity{font-size:.73rem}.entity-heading>div{gap:4px}}
@media(prefers-reduced-motion:reduce){.motion *{animation:none!important;transition:none!important}}
</style>
