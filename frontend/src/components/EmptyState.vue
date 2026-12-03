<script setup lang="ts">
import { FolderOpen, LoaderCircle, TriangleAlert } from 'lucide-vue-next'
defineProps<{ loading?: boolean; problem?: string; empty?: boolean; message: string }>()
defineEmits<{ retry: [] }>()
</script>
<template>
  <div v-if="loading || problem || empty" class="empty surface" :role="problem?'alert':'status'">
    <LoaderCircle v-if="loading" :size="25" /><TriangleAlert v-else-if="problem" :size="25" /><FolderOpen v-else :size="25" />
    <p>{{ loading?'正在加载…':problem||message }}</p>
    <button v-if="problem && !loading" class="button button-outline" @click="$emit('retry')">重试</button>
    <slot v-if="!loading && !problem" />
  </div>
</template>

