<script setup lang="ts">
import { computed } from 'vue'
import type { TraceEvent } from '../execution/types'
import type { QueenMapping } from './types'
const props=defineProps<{events:TraceEvent[]; view:string; queenMapping?:QueenMapping; series?:string}>()
const emit=defineEmits<{map:[QueenMapping]; series:[string]}>()
const names = computed(()=>{
  const result=new Set<string>()
  for(const event of props.events) {
    Object.keys(event.state.globals).forEach(key=>result.add(key))
    for(const frame of event.state.frames) Object.keys(frame.locals).forEach(key=>result.add(key))
  }
  return [...result].sort()
})
const functions = computed(()=>[...new Set(props.events.filter(event=>event.type==='function_return').map(event=>event.scope))].sort())
const config = computed<QueenMapping>(()=>props.queenMapping ?? {
  positions:'',size:'',dimension:8,row:'',candidate:'',check:'',empty:'negative',oneBased:false,
})
const fields = [
  ['positions','皇后位置数组'],['size','棋盘大小变量'],['row','当前搜索行'],['candidate','当前候选列'],['check','安全检测函数'],
] as const
function update<K extends keyof QueenMapping>(key:K,value:QueenMapping[K]) { emit('map',{...config.value,[key]:value}) }
</script>

<template>
  <details v-if="events.length && (view==='queens'||view==='sorting')" class="mapping">
    <summary>映射到我的变量</summary>
    <div v-if="view==='queens'" class="mapping-fields">
      <label v-for="[key,label] in fields" :key="key">{{ label }}
        <select :aria-label="label" :value="config[key]" @change="update(key,($event.target as HTMLSelectElement).value)">
          <option value="">{{ key==='size'?'使用固定边长':'未映射' }}</option>
          <option v-for="name in key==='check'?functions:names" :key="name">{{ name }}</option>
        </select>
      </label>
      <label v-if="!config.size">固定边长<input type="number" min="1" max="16" :value="config.dimension" @change="update('dimension', Number(($event.target as HTMLInputElement).value))"></label>
      <label>空位表示<select :value="config.empty" @change="update('empty',($event.target as HTMLSelectElement).value as QueenMapping['empty'])">
        <option value="negative">−1</option><option value="none">None</option><option value="zero">0</option>
      </select></label>
      <label>行列下标<select :value="String(config.oneBased)" @change="update('oneBased',($event.target as HTMLSelectElement).value==='true')">
        <option value="false">从 0 开始</option><option value="true">从 1 开始</option>
      </select></label>
      <p class="small muted">数组按行记录列号，可使用空位或已放前缀。检测函数映射到布尔返回值。</p>
    </div>
    <label v-else>排序数组<select aria-label="排序数组" :value="series||''" @change="emit('series',($event.target as HTMLSelectElement).value)">
      <option value="">使用案例自带记录</option><option v-for="name in names" :key="name">{{ name }}</option>
    </select></label>
  </details>
</template>

<style scoped>
.mapping{width:100%;font-size:.83rem;color:var(--muted)}
.mapping summary{color:var(--blue-ink);width:fit-content}
.mapping-fields{display:flex;gap:8px 11px;flex-wrap:wrap;align-items:center;margin-top:4px}
.mapping label{display:flex;gap:5px;align-items:center}.mapping select,.mapping input{min-height:26px;font-size:.8rem}.mapping input{width:68px}
.mapping p{width:100%;margin:0}
</style>
