<script setup lang="ts">
import { computed } from 'vue'
import { coordinate, list, symbol } from '../traceValues'
import type { SceneProps } from '../types'
const props=defineProps<SceneProps>()
const emit=defineEmits<{entity:[string]}>()
const data=computed(()=>props.semantic.frame.data)
const grid=computed(()=>symbol(data.value.map).split('\n'))
const width=computed(()=>grid.value[0]?.length??0)
const key=(row:number,col:number)=>row+':'+col
const pointKey=(value:unknown)=>Array.isArray(value)?value.join(':'):''
const visited=computed(()=>new Set(list(data.value.visited).map(pointKey)))
const frontier=computed(()=>new Set(list(data.value.frontier).map(pointKey)))
const current=computed(()=>pointKey(data.value.current))
const path=computed(()=>list(data.value.path).flatMap(value=>{
  const point=coordinate(value)
  return point?[(point[1]+.5)+','+(point[0]+.5)]:[]
}).join(' '))
</script>
<template>
  <section class="maze-scene" aria-label="迷宫搜索地图">
    <div class="maze-grid" :style="{'--columns':width,'--rows':grid.length}">
      <template v-for="(row,r) in grid" :key="r">
        <button v-for="(cell,c) in row" :key="c" type="button" class="maze-tile"
          :class="{wall:cell==='#',seen:visited.has(key(r,c)),waiting:frontier.has(key(r,c)),current:current===key(r,c)}"
          :aria-label="'第 '+(r+1)+' 行第 '+(c+1)+' 列 '+(cell==='#'?'墙':cell==='S'?'起点':cell==='G'?'终点':current===key(r,c)?'当前位置':'可通行')"
          @click="emit('entity','cell:'+key(r,c))">
          <span>{{ cell==='S'?'起':cell==='G'?'终':current===key(r,c)?'●':frontier.has(key(r,c))?'·':'' }}</span>
        </button>
      </template>
      <svg v-if="path" :viewBox="'0 0 '+width+' '+grid.length" class="maze-path" aria-hidden="true">
        <polyline :points="path" :class="{ final:semantic.frame.action==='found', moving:animated&&!reduced }" />
      </svg>
    </div>
    <div class="maze-legend">
      <p><strong>{{ data.strategy }}</strong><template v-if="typeof data.depth==='number'"> · 深度 {{ data.depth }}</template></p>
      <p>已访问 {{ visited.size }} 格 · 待访问 {{ frontier.size }} 格</p>
      <p v-if="typeof data.g==='number'">g {{ data.g }} · h {{ data.h }} · f {{ data.f }}</p>
      <p class="small muted">灰色为墙 · 浅蓝为已访问 · 点为待访问 · 连线为程序记录的路径</p>
    </div>
  </section>
</template>
<style scoped>
.maze-scene{display:grid;grid-template-columns:minmax(0,340px) minmax(110px,1fr);gap:15px;align-items:center}
.maze-grid{position:relative;display:grid;grid-template-columns:repeat(var(--columns),1fr);grid-template-rows:repeat(var(--rows),1fr);aspect-ratio:var(--columns)/var(--rows);border-radius:9px;overflow:hidden;border:1px solid var(--strong-line)}
.maze-tile{background:var(--surface);border:1px solid var(--line);padding:0;min-width:0;display:grid;place-items:center;font-size:.77rem}
.maze-tile.wall{background:#65788f;border-color:#65788f}.maze-tile.seen{background:var(--blue-bg)}.maze-tile.waiting{color:#0066bd;background:#eaf5f5}.maze-tile.current{outline:2px solid var(--blue);outline-offset:-3px}.maze-tile span{position:relative;z-index:2;color:var(--text);text-shadow:0 0 4px var(--surface),0 0 3px var(--surface)}
.maze-path{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:1}.maze-path polyline{fill:none;stroke:#0071e3;stroke-width:.12;stroke-linecap:round;stroke-linejoin:round}.maze-path .final{stroke:#12864e;stroke-width:.16}
.maze-path .moving{animation:trace-path .25s ease-out}@keyframes trace-path{from{opacity:.4}to{opacity:1}}
.maze-legend{display:grid;gap:7px;font-size:.85rem}
@media(max-width:550px){.maze-scene{grid-template-columns:1fr;gap:8px}}
</style>
