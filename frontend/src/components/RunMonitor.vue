<script setup lang="ts">
import { computed, ref } from 'vue'
import { Pin, PinOff } from 'lucide-vue-next'
import type { TraceEvent } from '../execution/types'
import { bindings, idOf, valueText } from '../visualization/state'
const props = defineProps<{ event?: TraceEvent; events: TraceEvent[]; index: number }>()
const emit = defineEmits<{ seek: [number] }>()
const tab = ref('变量')
const pinned = ref(new Set<string>())
const rows = computed(() => [...bindings(props.event?.state)].sort((a,b)=>Number(pinned.value.has(b.key))-Number(pinned.value.has(a.key))))
const before = computed(() => new Map(bindings(props.events[props.event?.detail?.beforeStep ?? props.index-1]?.state).map(row=>[row.key,row.value])))
const nearby = computed(() => props.events.slice(Math.max(0,props.index-20),props.index+1).reverse())
function toggle(key: string) {
  const next = new Set(pinned.value)
  if (pinned.value.has(key)) next.delete(key)
  else next.add(key)
  pinned.value = next
}
</script>
<template>
  <section class="monitor" aria-label="运行状态监视器">
    <div class="tab-list" aria-label="状态类型"><button v-for="name in ['变量','调用栈','对象引用','控制台','执行事件']" :key="name" :aria-pressed="tab===name" @click="tab=name">{{ name }}</button></div>
    <p v-if="!event" class="muted small">生成演示后可查看所选步骤的状态。</p>
    <template v-else>
      <div v-if="tab==='变量'" class="scroll-x"><table class="data-table"><thead><tr><th>变量</th><th>作用域</th><th>之前</th><th>当前</th><th>关注</th></tr></thead><tbody><tr v-for="row in rows" :key="row.key" :class="{ changed:valueText(before.get(row.key))!==valueText(row.value) }"><td class="mono">{{ row.name }}</td><td>{{ row.scope }}</td><td class="mono">{{ valueText(before.get(row.key)) }}</td><td class="mono">{{ valueText(row.value) }}</td><td><button class="icon-button" :aria-pressed="pinned.has(row.key)" :aria-label="pinned.has(row.key) ? '取消关注 '+row.name : '关注 '+row.name" @click="toggle(row.key)"><PinOff v-if="pinned.has(row.key)" :size="14" /><Pin v-else :size="14" /></button></td></tr></tbody></table><p v-if="!rows.length" class="muted small">此步骤还没有变量。</p></div>
      <div v-if="tab==='调用栈'" class="stack compact"><p v-if="!event.state.frames.length" class="muted small">此步骤没有活动栈帧。</p><div v-for="frame in [...event.state.frames].reverse()" :key="frame.id" class="frame mono small"><strong>{{ frame.name }} · 第 {{ frame.line }} 行</strong><p>{{ Object.entries(frame.locals).map(([k,v])=>k+'='+valueText(v)).join(' · ') || '无局部变量' }}</p></div><p v-if="event.type==='function_return'">返回值 <code>{{ valueText(event.detail?.value) }}</code></p></div>
      <div v-if="tab==='对象引用'" class="stack compact"><details v-for="obj in Object.values(event.state.objects)" :key="obj.id"><summary>{{ obj.id }} · <strong>{{ obj.type }}</strong></summary><ul><li v-for="(value,key) in obj.attrs" :key="key"><code>{{ key }} = {{ valueText(value) }}</code></li><li v-for="(item,i) in obj.items" :key="item.id"><code>{{ item.key===undefined ? i : valueText(item.key) }} → {{ valueText(item.value) }}<template v-if="idOf(item.value)">（引用）</template></code></li></ul></details><p v-if="!Object.keys(event.state.objects).length" class="muted small">此步骤没有对象引用。</p></div>
      <pre v-if="tab==='控制台'" aria-label="当前步骤标准输出" class="console">{{ event.state.stdout || '此步骤尚无输出。' }}</pre>
      <div v-if="tab==='执行事件'" class="stack compact"><button v-for="item in nearby" :key="item.step" class="event-row" @click="emit('seek',events.indexOf(item))"><code>{{ item.step }} / {{ item.line || '—' }}</code><span>{{ item.description }}</span></button></div>
    </template>
  </section>
</template>
<style scoped>
.monitor{padding:12px 15px;display:grid;gap:10px;background:var(--surface);max-height:310px;overflow:auto}.monitor .data-table :is(th,td){padding:5px 9px}.monitor .icon-button{width:26px;height:26px;min-width:26px}.changed{background:var(--blue-bg)}.console,.frame{padding:10px 12px;border-radius:8px;background:var(--subtle);border:1px solid var(--line)}.event-row{display:flex;gap:10px;text-align:left;background:var(--subtle);border:1px solid var(--line);border-radius:8px;padding:6px 9px;font-size:.86rem}.event-row code{min-width:75px;color:var(--muted)}
</style>

