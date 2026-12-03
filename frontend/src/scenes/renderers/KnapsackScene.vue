<script setup lang="ts">
import { computed } from 'vue'
import { coordinate,matrix,number,nums } from '../traceValues'
import type { SceneProps } from '../types'
const props=defineProps<SceneProps>()
const emit=defineEmits<{entity:[string]}>()
const data=computed(()=>props.semantic.frame.data)
const items=computed(()=>matrix(data.value.items))
const dp=computed(()=>matrix(data.value.table))
const selected=computed(()=>nums(data.value.selected))
const active=computed(()=>coordinate(data.value.current))
const sources=computed(()=>matrix(data.value.sources).map(point=>point.join(',')))
const used=computed(()=>selected.value.reduce((acc,id)=>acc+number(items.value[id]?.[0],0),0))
</script>
<template>
  <section class="bag-scene" aria-label="背包与动态规划状态">
    <div class="bag-items">
      <button v-for="([weight,value],index) in items" :key="index" class="bag-item"
        :class="{chosen:selected.includes(index),focus:index===data.item}" @click="emit('entity','bag:'+index)">
        <strong>物品 {{ index+1 }}</strong><span>重量 {{ weight }} · 价值 {{ value }}</span>
        <small v-if="selected.includes(index)">已回溯确认</small>
      </button>
    </div>
    <div class="capacity"><p>背包容量 <strong>{{ used }} / {{ data.capacity }}</strong></p><meter min="0" :max="Math.max(1,number(data.capacity))" :value="used" aria-label="已确认物品容量"></meter></div>
    <div class="dp-overflow"><table aria-label="动态规划表">
      <thead><tr><th>容量</th><th v-for="(_value,c) in dp[0]" :key="c">{{ c }}</th></tr></thead>
      <tbody><tr v-for="(row,r) in dp" :key="r"><th>{{ r }} 件</th><td v-for="(value,c) in row" :key="c"
        :class="{active:active?.[0]===r&&active?.[1]===c, source:sources.includes(r+','+c)}">{{ value }}</td></tr></tbody>
    </table></div>
    <p class="small muted">蓝格是当前状态 · 虚线格是候选来源 · 实物选择由回溯确认</p>
  </section>
</template>
<style scoped>
.bag-scene{display:grid;gap:9px}.bag-items{display:flex;flex-wrap:wrap;gap:7px}
.bag-item{background:var(--surface);border:1px solid var(--line);padding:7px 9px;text-align:left;border-radius:9px;display:grid;gap:2px;font-size:.8rem}.bag-item span{color:var(--muted)}.bag-item.chosen{background:#e5f4e9;color:#176036}.bag-item.focus{outline:2px solid var(--blue);outline-offset:0}
.capacity{display:grid;gap:4px;font-size:.8rem}.capacity meter{width:100%}
.dp-overflow{overflow:auto}table{border-spacing:3px;font: .75rem var(--mono)}th,td{text-align:center;padding:4px 6px}td{min-width:28px;background:var(--surface);border:1px solid var(--line);border-radius:4px}td.active{background:var(--blue-bg);border-color:var(--blue)}td.source{border:1px dashed var(--blue)}
</style>
