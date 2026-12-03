<script setup lang="ts">
import { computed } from 'vue'
import ReferenceGraph from '../../components/ReferenceGraph.vue'
import type { SceneProps } from '../types'
const props=defineProps<SceneProps>()
const emit=defineEmits<{entity:[string]}>()
const refInfo=computed(()=>props.semantic.frame.reference)
const structure=computed(()=>props.raw?.state.objects[refInfo.value?.id??''])
</script>
<template>
  <section v-if="raw&&refInfo&&structure" class="reference-lesson" aria-label="节点与真实引用">
    <ReferenceGraph :object="structure" :state="raw.state" :mode="refInfo.variant" :active="refInfo.selected"
      :attributes="refInfo.variant==='tree'?['left','right']:['next','prev']" :directed="true" :animated="animated&&!reduced"
      @select="(id)=>emit('entity','node:'+id)" />
    <p class="small muted">箭头指向实际引用 · 蓝框指示当前被观测的节点</p>
  </section>
</template>
<style scoped>
.reference-lesson{display:grid;gap:5px;justify-items:center;overflow:auto;min-width:0}.reference-lesson :deep(svg){max-width:100%;height:auto}
</style>
