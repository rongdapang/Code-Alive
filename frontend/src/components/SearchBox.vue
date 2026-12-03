<script setup lang="ts">
import { Search } from 'lucide-vue-next'
defineProps<{ label: string; placeholder?: string }>()
const model=defineModel<string>({required:true})
</script>
<template><div class="search"><Search :size="17" /><input v-model="model" :aria-label="label" type="search" class="input" :placeholder="placeholder || label" /></div></template>

