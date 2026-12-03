<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { CodeXml, Download, History, Play, RotateCcw, Trash2 } from 'lucide-vue-next'
import { useCollection } from '../composables/useCollection'
import { api, errorText, query } from '../services'
import { dateText, exportJson, resultNames, type HistorySummary, type Project } from '../domain'
import { useNotices } from '../stores'
import EmptyState from '../components/EmptyState.vue'
import SearchBox from '../components/SearchBox.vue'
import CodeSnippet from '../components/CodeSnippet.vue'
const router=useRouter(), notice=useNotices()
const search=ref(''), status=ref(''), project=ref(''), offset=ref(0), pending=ref(0)
const { items:projects }=useCollection<Project>(()=>'/projects?limit=100')
const { items,total,loading,problem,refresh }=useCollection<HistorySummary>(()=>'/history'+query({q:search.value,status:status.value,project_id:project.value,limit:20,offset:offset.value}),[search,status,project,offset])
const dialog=ref<HTMLDialogElement>(), snapshot=ref<HistorySummary>()
async function action(record:HistorySummary,doWhat:'source'|'restore'|'export'|'delete'){
  if(pending.value)return
  if(doWhat==='delete'&&!window.confirm('确定永久删除第 '+record.id+' 次演示记录？'))return
  const path='/history/'+record.id
  pending.value=record.id
  try{
    if(doWhat==='source'){snapshot.value=await api<HistorySummary>(path);dialog.value?.showModal()}
    if(doWhat==='restore'){const saved=await api<Project>(path+'/restore','POST');await router.push('/studio/'+saved.id)}
    if(doWhat==='export')exportJson('execution-'+record.id,await api(path+'/export'))
    if(doWhat==='delete'){await api(path,'DELETE');await refresh();notice.show('演示记录已删除')}
  }catch(error){notice.show(errorText(error),'error')}
  finally{pending.value=0}
}
</script>
<template>
  <div class="wrap page">
    <header class="page-head"><div><h1>演示记录</h1><p>以当时的源码、输入与执行轨迹回放实验。</p></div><RouterLink class="button button-outline" to="/projects">我的项目</RouterLink></header>
    <div class="filters"><SearchBox v-model="search" label="搜索演示记录" placeholder="搜索源码、输入或异常" @update:model-value="offset=0" /><select v-model="project" aria-label="按项目筛选" @change="offset=0"><option value="">所有项目</option><option v-for="item in projects" :key="item.id" :value="String(item.id)">{{ item.name }}</option></select><select v-model="status" aria-label="按运行状态筛选" @change="offset=0"><option value="">所有运行状态</option><option v-for="(name,key) in resultNames" v-show="key!=='running'" :key="key" :value="key">{{ name }}</option></select></div>
    <EmptyState :loading="loading" :problem="problem" :empty="!items.length" message="暂无匹配的记录。运行程序后可在实验室选择「保存演示记录」。" @retry="refresh" />
    <div v-if="!loading&&!problem&&items.length" class="list-cards">
      <article v-for="record in items" :key="record.id" class="surface padded record-row">
        <div class="row"><span class="record-icon"><History :size="18" /></span><div><strong>{{ (projects.find(item=>item.id===record.project_id)?.name || '演示')+' #'+record.id }}</strong><div class="row compact wrap-row small muted">{{ dateText(record.created_at) }} · {{ record.step_count }} 个事件 <span class="badge" :class="record.execution_status==='success'?'status-good':'status-bad'">{{ resultNames[record.execution_status] || record.execution_status }}</span></div></div></div>
        <div class="row compact wrap-row"><RouterLink class="button button-outline" :to="{path:'/studio',query:{record:record.id}}"><Play :size="15" /> 回放</RouterLink><button class="icon-button" aria-label="查看历史代码" title="查看历史代码" :disabled="pending===record.id" @click="action(record,'source')"><CodeXml :size="18" /></button><button class="icon-button" aria-label="恢复为新项目" title="恢复为新项目" :disabled="pending===record.id" @click="action(record,'restore')"><RotateCcw :size="17" /></button><button class="icon-button" aria-label="导出历史轨迹" title="导出历史轨迹" :disabled="pending===record.id" @click="action(record,'export')"><Download :size="18" /></button><button class="icon-button" aria-label="删除演示记录" title="删除演示记录" :disabled="pending===record.id" @click="action(record,'delete')"><Trash2 :size="18" /></button></div>
      </article>
    </div>
    <div v-if="total>20" class="row paging"><button class="button button-outline" :disabled="!offset" @click="offset=Math.max(0,offset-20)">上一页</button><span class="small muted">共 {{ total }} 条</span><button class="button button-outline" :disabled="offset+20>=total" @click="offset+=20">下一页</button></div>
    <dialog ref="dialog" aria-label="历史代码快照"><div v-if="snapshot" class="stack"><h2>历史代码 #{{ snapshot.id }}</h2><CodeSnippet :source="snapshot.source_snapshot || ''" /><p class="small muted">测试输入</p><pre>{{ snapshot.input_snapshot || '无' }}</pre><button class="button button-outline" @click="dialog?.close()">关闭</button></div></dialog>
  </div>
</template>
<style scoped>.record-row{display:flex;justify-content:space-between;align-items:center;gap:14px;padding-block:13px}.record-icon{background:var(--blue-bg);color:var(--blue-ink);display:grid;place-items:center;width:37px;height:37px;border-radius:10px}.paging{margin-top:20px}@media(max-width:650px){.record-row{align-items:start;flex-direction:column}}</style>

