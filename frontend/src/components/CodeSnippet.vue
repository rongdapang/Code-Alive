<script setup lang="ts">
import { computed, ref, watch } from 'vue'
const props = defineProps<{ source: string; line?: number; interactive?: boolean; autoScroll?: boolean }>()
defineEmits<{ line: [number] }>()
const root = ref<HTMLElement>()
watch(() => props.line, () => {
  if (!props.autoScroll || !root.value) return
  const line = root.value.querySelector('.current-line')
  const box = root.value.parentElement
  if (!line || !box) return
  const rect = line.getBoundingClientRect()
  const frame = box.getBoundingClientRect()
  if (rect.top < frame.top || rect.bottom > frame.bottom) box.scrollTop += rect.top - frame.top - frame.height / 3
}, { flush: 'post' })
const lines = computed(() => props.source.split('\n'))
const keywords = /^(?:and|or|not|in|if|else|elif|while|for|def|class|return|from|import|break|continue|True|False|None)$/
const functions = /^(?:range|len|print|input|int|list|map|enumerate)$/
function tokens(line: string) {
  return line.split(/(#[^\n]*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\b(?:and|or|not|in|if|else|elif|while|for|def|class|return|from|import|break|continue|True|False|None)\b|\b\d+(?:\.\d+)?\b|\b(?:range|len|print|input|int|list|map|enumerate)\b)/g)
    .filter(Boolean).map(text => ({ text, type: /^#/.test(text) ? 'comment' : /^["']/.test(text) ? 'string' : /^\d/.test(text) ? 'number' : functions.test(text) ? 'fn' : keywords.test(text) ? 'keyword' : '' }))
}
</script>
<template>
  <div ref="root" class="snippet" aria-label="Python 源代码">
    <div v-for="(text, i) in lines" :key="i" class="code-line" :class="{ 'current-line': line === i+1 }" :aria-current="line === i+1 ? 'step' : undefined">
      <button v-if="interactive" class="line-no" :aria-label="'查看第 '+(i+1)+' 行执行记录'" @click="$emit('line', i+1)">{{ i+1 }}</button><span v-else class="line-no">{{ i+1 }}</span>
      <code><span v-for="(token, index) in tokens(text)" :key="index" :class="token.type">{{ token.text }}</span></code>
    </div>
  </div>
</template>
<style scoped>
.snippet{padding:12px 0;overflow:auto;line-height:1.85;min-width:0;font: .84rem/1.9 var(--mono)}.code-line{display:flex;align-items:baseline;min-width:max-content;border-left:2px solid transparent;padding-right:12px}
.current-line{background:var(--blue-bg);border-color:var(--blue)}.line-no{color:var(--muted);min-width:36px;width:36px;padding:0 8px 0 0;text-align:right;border:0;background:transparent;font:inherit;opacity:.8}.current-line .line-no{color:var(--blue-ink);font-weight:700}
code{font:inherit;white-space:pre}.keyword{color:#8e40b5;font-weight:600}.fn{color:var(--blue-ink)}.string{color:var(--green)}.number{color:#ae530c}.comment{color:var(--muted)}
:global([data-theme=dark]) .keyword{color:#dc9bf3}:global([data-theme=dark]) .number{color:#ffb56d}
</style>

