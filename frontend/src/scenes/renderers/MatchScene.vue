<script setup lang="ts">
import { computed } from 'vue'
import { number,nums,symbol } from '../traceValues'
import type { SceneProps } from '../types'
const props=defineProps<SceneProps>()
const emit=defineEmits<{entity:[string]}>()
const data=computed(()=>props.semantic.frame.data)
const text=computed(()=>Array.from(symbol(data.value.text)))
const pattern=computed(()=>Array.from(symbol(data.value.pattern)))
const prefix=computed(()=>nums(data.value.prefix))
</script>
<template>
  <section class="match-scene" aria-label="文本与模式串对齐">
    <div class="match-scroll">
      <div class="char-row"><strong>文本</strong>
        <button v-for="(char,i) in text" :key="i" :class="{current:i===data.i,mismatch:i===data.i&&semantic.frame.action==='mismatch'}" @click="emit('entity','char:text:'+i)">{{ char===' '?'␣':char }}<small>{{ i }}</small></button>
      </div>
      <div class="char-row"><strong>模式</strong><div class="pattern-row" :class="{moving:animated&&!reduced}" :style="{marginLeft:'calc('+Math.max(0,number(data.offset,0))+' * var(--cell))'}">
        <button v-for="(char,j) in pattern" :key="j" :class="{current:j===data.j,mismatch:j===data.j&&semantic.frame.action==='mismatch'}" @click="emit('entity','char:pattern:'+j)">{{ char===' '?'␣':char }}<small>{{ j }}</small></button>
      </div></div>
    </div>
    <p v-if="prefix.length" class="small"><strong>前缀表</strong> <code>{{ prefix.join(' · ') }}</code></p>
    <p class="small muted">蓝框为正在比较的一对字符 · 红框为已观测不匹配</p>
  </section>
</template>
<style scoped>
.match-scene{--cell:32px;display:grid;gap:8px;min-width:0}.match-scroll{overflow:auto;padding:3px}.char-row{display:flex;align-items:center;width:max-content;min-height:41px;font-family:var(--mono)}.char-row strong{width:43px;font-size:.76rem}.pattern-row{display:flex}.pattern-row.moving{transition:margin-left .29s ease}.char-row button{width:var(--cell);min-height:34px;border:1px solid var(--line);border-radius:5px;background:var(--surface);padding:0}.char-row button small{display:block;font-size:.63rem;color:var(--muted)}.char-row .current{border-color:var(--blue);background:var(--blue-bg)}.char-row .mismatch{border-color:var(--red);background:var(--red-bg)}
</style>
