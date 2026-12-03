<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { gsap } from 'gsap'
import { matrix,number } from '../traceValues'
import type { SceneProps } from '../types'
const props=defineProps<SceneProps>()
const emit=defineEmits<{entity:[string]}>()
const platform=ref<HTMLElement>()
const current=computed(()=>props.semantic.frame.data)
const pegs=computed(()=>matrix(current.value.pegs))
const disks=computed(()=>pegs.value.flatMap((peg,pole)=>peg.map((value,level)=>({value:Number(value),pole,level}))))
let motion: gsap.core.Timeline | undefined
let generation=0
function clear() {
  generation++
  motion?.kill()
  const items=platform.value?.querySelectorAll('.disk')
  if (items?.length) gsap.set(items,{clearProps:'transform'})
}
watch(()=>props.semantic.anchor,async()=>{
  const id=number(current.value.disk)
  const former=props.timeline[props.semanticIndex-1]?.frame.data
  const before=matrix(former?.pegs)
  const from=before.findIndex(list=>list.includes(id))
  const to=disks.value.find(disk=>disk.value===id)
  clear()
  if (props.reduced||!props.animated||matchMedia('(prefers-reduced-motion: reduce)').matches||props.semantic.frame.action!=='move'||from<0||!to)return
  const revision=generation
  await nextTick()
  if(revision!==generation||!platform.value)return
  const disk=platform.value.querySelector<HTMLElement>('[data-disk="'+id+'"]')
  if(!disk)return
  const dx=(from-to.pole)*platform.value.clientWidth/3
  const dy=(to.level-before[from].indexOf(id))*20
  const raised=disk.getBoundingClientRect().height+45-to.level*-3
  motion=gsap.timeline({onComplete:()=>gsap.set(disk,{clearProps:'transform'})})
  motion.set(disk,{x:dx,y:dy}).to(disk,{y:-raised,duration:.13}).to(disk,{x:0,duration:.15}).to(disk,{y:0,duration:.13})
})
watch(()=>[props.animated,props.reduced],()=>{if(!props.animated||props.reduced)clear()})
onBeforeUnmount(clear)
</script>
<template>
  <section aria-label="汉诺塔三根柱子" class="hanoi">
    <div ref="platform" class="pegs">
      <div v-for="(peg,i) in pegs" :key="i" class="peg" :aria-label="'柱 '+('ABC'[i])+'，'+peg.length+' 枚圆盘'"><span></span></div>
      <button v-for="disk in disks" :key="disk.value" class="disk" :data-disk="disk.value"
        :style="{left:(disk.pole*100/3+50/3)+'%',bottom:(22+disk.level*20)+'px',width:(13+disk.value*4)+'%',background:['#daeaff','#a4c9f4','#699fda','#3888cd','#2d68a0'][disk.value-1]??'#2d68a0'}"
        :aria-label="'圆盘 '+disk.value+' 在柱 '+('ABC'[disk.pole])" @click="emit('entity','disk:'+disk.value)">{{ disk.value }}</button>
    </div>
    <div class="pole-name"><strong v-for="name in ['A','B','C']" :key="name">{{ name }}</strong></div>
    <p class="small muted">只搬柱顶圆盘 · 大盘不能压在小盘上<span v-if="current.task"> · 当前递归任务 {{ current.task }}</span></p>
  </section>
</template>
<style scoped>
.hanoi{display:grid;gap:6px}.pegs{position:relative;height:170px;display:grid;grid-template-columns:repeat(3,1fr)}
.peg{height:100%;position:relative;border-bottom:3px solid #7f99b2;margin:0 7px}.peg span{position:absolute;width:6px;height:106px;left:calc(50% - 3px);bottom:0;background:#a4b7c8;border-radius:5px 5px 0 0}
.disk{position:absolute;margin-left:0;translate:-50% 0;height:19px;border:1px solid #3673a8;border-radius:9px;color:#102b43;text-shadow:0 0 3px #fff;font:700 .74rem var(--mono);z-index:1;padding:0}
.pole-name{display:grid;grid-template-columns:repeat(3,1fr);text-align:center;font-family:var(--mono)}
</style>
