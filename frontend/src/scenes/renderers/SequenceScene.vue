<script setup lang="ts">
import { computed } from 'vue'
import EntityList from '../../components/EntityList.vue'
import { number, nums } from '../traceValues'
import type { SceneProps } from '../types'
const props=defineProps<SceneProps>()
const emit=defineEmits<{entity:[string]}>()
const data=computed(()=>props.semantic.frame.data)
const values=computed(()=>nums(data.value.values))
const resolved=computed(()=>{return props.semantic.frame.action==='done'?values.value.map((_,i)=>i):nums(data.value.settled)})
const items=computed(()=>props.semantic.frame.items ?? values.value.map((value,i)=>({value,id:'slot-'+i})))
</script>
<template>
  <section v-if="semantic.frame.kind==='binary'" aria-label="二分查找区间" class="sequence">
    <p>目标 <strong>{{ data.target }}</strong> <span class="muted">· 搜索范围 {{ data.left }} 至 {{ data.right }}</span></p>
    <div class="sequence-cells">
      <button v-for="(value,i) of values" :key="i" type="button" class="value-cell"
        :class="{excluded:i<number(data.left)||i>number(data.right), current:i===number(data.mid)}"
        :aria-label="'索引 '+i+'，数值 '+value" @click="emit('entity','item:'+(items[i]?.id||''))">
        <strong>{{ value }}</strong><small>{{ i }}</small>
        <span v-if="i===number(data.left)">L</span><span v-if="i===number(data.mid)">M</span><span v-if="i===number(data.right)">R</span>
      </button>
    </div>
    <p class="small muted">L 左边界 · M 中点 · R 右边界 · 淡化格表示已排除</p>
  </section>
  <section v-else class="sequence" aria-label="排序实体队列">
    <EntityList :items="items" mode="cells" :active="nums(data.active)" :settled="resolved" :pivot="number(data.pivot)" :action="semantic.frame.action"
      :reduced="reduced" :animated="animated" @select="emit('entity','item:'+$event.id)" />
    <p class="small muted">蓝色边框为当前操作 · 绿色为已确认的位置<span v-if="number(data.pivot)>=0"> · ♦ 为枢轴</span></p>
  </section>
</template>
<style scoped>
.sequence{display:grid;gap:12px;min-width:0;padding:8px 0}.sequence-cells{display:flex;flex-wrap:wrap;gap:7px}
.value-cell{min-width:43px;padding:6px;display:grid;grid-auto-flow:row;justify-items:center;gap:3px;border-radius:8px;background:var(--surface);border:1px solid var(--strong-line);font-family:var(--mono)}
.value-cell span,.value-cell small{font-size:.67rem}.value-cell.excluded{background:transparent;opacity:.54}.value-cell.current{background:var(--blue-bg);border-color:var(--blue)}
</style>
