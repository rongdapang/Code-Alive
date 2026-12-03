<script setup lang="ts">
import { computed, ref } from 'vue'
import { Braces, GitCompareArrows, Star } from 'lucide-vue-next'
import { useRoute, useRouter } from 'vue-router'
import { useCollection } from '../composables/useCollection'
import { difficultyNames, type Algorithm, type CatalogGroup } from '../domain'
import { api, errorText, query } from '../services'
import { useAuth, useNotices } from '../stores'
import EmptyState from '../components/EmptyState.vue'
import SearchBox from '../components/SearchBox.vue'
const auth=useAuth(), notice=useNotices(), route=useRoute(), router=useRouter()
const search=ref(''), category=ref(''), level=ref(''), favorites=ref(false)
const {items:groups,problem:categoryProblem,refresh:refreshGroups}=useCollection<CatalogGroup>(()=>'/categories')
const {items,total,loading,problem,refresh}=useCollection<Algorithm>(()=>'/algorithms'+query({q:search.value,category_id:category.value,difficulty:level.value,favorite:favorites.value || undefined,limit:100}),[search,category,level,favorites])
const groupName=computed(()=>Object.fromEntries(groups.value.map(group=>[group.id,group.name])))
const working=ref(new Set<string>())
async function favorite(algorithm: Algorithm) {
  if (!auth.user) { await router.push({path:'/login',query:{next:route.fullPath}}); return }
  if (working.value.has(algorithm.id)) return
  working.value.add(algorithm.id)
  try { await api('/algorithms/'+algorithm.id+'/favorite',algorithm.is_favorite?'DELETE':'POST'); await refresh() }
  catch(error){notice.show(errorText(error),'error')}
  finally{working.value.delete(algorithm.id)}
}
</script>
<template>
  <div class="wrap page">
    <header class="page-head"><div><h1>算法探索</h1><p>从可运行的 Python 示例出发，观察算法如何一步步改变数据。</p></div><RouterLink class="button button-outline" to="/compare"><GitCompareArrows :size="17" /> 算法对比</RouterLink></header>
    <div class="filters"><SearchBox v-model="search" label="搜索算法" placeholder="搜索名称或关键词" /><select v-model="category" aria-label="算法分类"><option value="">全部分类</option><option v-for="group in groups" :key="group.id" :value="group.id">{{ group.name }}</option></select><select v-model="level" aria-label="算法难度"><option value="">所有难度</option><option v-for="(name,key) in difficultyNames" :key="key" :value="key">{{ name }}</option></select><label v-if="auth.user" class="row compact small"><input v-model="favorites" type="checkbox" /> 仅收藏</label><span class="small muted">{{ loading?'正在检索':total+' 个案例' }}</span></div>
    <p v-if="categoryProblem" class="feedback warn">{{ categoryProblem }} <button class="button button-quiet" @click="refreshGroups">重试分类</button></p>
    <EmptyState :loading="loading" :problem="problem" :empty="!items.length" message="没有符合条件的案例。试试其他关键词或筛选。" @retry="refresh" />
    <div v-if="!loading&&!problem&&items.length" class="grid-cards">
      <article v-for="algorithm in items" :key="algorithm.id" class="surface padded card-content">
        <div class="row between"><span class="catalog-icon"><Braces :size="19" /></span><div class="row compact"><span class="badge">{{ difficultyNames[algorithm.difficulty] }}</span><button class="icon-button" :aria-label="algorithm.is_favorite?'取消收藏 '+algorithm.name:'收藏 '+algorithm.name" :title="algorithm.is_favorite?'取消收藏':'收藏'" :aria-pressed="algorithm.is_favorite" :disabled="working.has(algorithm.id)" @click="favorite(algorithm)"><Star :size="17" :fill="algorithm.is_favorite?'currentColor':'none'" /></button></div></div>
        <h2><RouterLink :to="'/explore/'+algorithm.id">{{ algorithm.name }}</RouterLink></h2>
        <p>{{ algorithm.description }}</p>
        <div class="row between wrap-row"><span class="small muted">{{ groupName[algorithm.category_id] || algorithm.category_id }}</span><RouterLink :to="'/explore/'+algorithm.id" aria-label="查看算法详情" class="button button-quiet">查看详情</RouterLink></div>
      </article>
    </div>
  </div>
</template>
<style scoped>.catalog-icon{display:grid;place-items:center;width:36px;height:36px;border-radius:9px;color:var(--blue-ink);background:var(--blue-bg)}.card-content .button{min-height:31px;padding:3px 8px;font-size:.8rem}</style>

