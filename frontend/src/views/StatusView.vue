<script setup lang="ts">
import { FileQuestion, LockKeyhole } from 'lucide-vue-next'
import { useRoute } from 'vue-router'
const route=useRoute()
</script>
<template><div class="wrap page"><section class="empty surface"><LockKeyhole v-if="route.query.denied" :size="38" /><FileQuestion v-else :size="38" /><h1>{{ route.query.denied?'当前账户无法访问此页面':'页面不存在' }}</h1><p>{{ route.query.denied?'你仍可使用代码实验室和个人项目。':'检查访问地址，或从首页重新开始。' }}</p><RouterLink class="button button-primary" to="/">返回首页</RouterLink></section></div></template>

