<script setup lang="ts">
import { ref } from 'vue'
import { Copy, Download, FileUp, Folder, Grid2X2, List, Pencil, Plus, RotateCcw, Star, Trash2 } from 'lucide-vue-next'
import { useCollection } from '../composables/useCollection'
import { api, errorText, query } from '../services'
import { codeLanguages, dateText, download, exportJson, projectData, readLocal, writeLocal, type Project } from '../domain'
import { useNotices } from '../stores'
import SearchBox from '../components/SearchBox.vue'
import EmptyState from '../components/EmptyState.vue'
const search=ref(''), sort=ref('updated_at'), deleted=ref(false), favorites=ref(false), list=ref(readLocal('ca-project-list',false)), offset=ref(0)
const notice=useNotices()
const { items,total,loading,problem,refresh }=useCollection<Project>(()=>'/projects'+query({q:search.value,sort:sort.value,deleted:deleted.value,favorite:favorites.value||undefined,limit:24,offset:offset.value}),[search,sort,deleted,favorites,offset])
const file=ref<HTMLInputElement>(), dialog=ref<HTMLDialogElement>(), editing=ref<Project>(), name=ref(''), description=ref(''), formError=ref(''), changed=ref(false), pending=ref<number>()
function display(value:boolean){list.value=value;writeLocal('ca-project-list',value)}
function edit(project:Project) {
  editing.value=project;name.value=project.name;description.value=project.description;formError.value='';dialog.value?.showModal()
}
async function rename() {
  if(!editing.value||changed.value)return
  if(!name.value.trim()){formError.value='请输入项目名称。';return}
  changed.value=true;formError.value=''
  try{await api('/projects/'+editing.value.id,'PUT',{...projectData(editing.value),name:name.value.trim(),description:description.value});dialog.value?.close();await refresh();notice.show('项目资料已更新')}
  catch(error){formError.value=errorText(error)}
  finally{changed.value=false}
}
async function action(project:Project,verb:'duplicate'|'restore'|'delete'|'favorite'|'export') {
  if(pending.value!==undefined)return
  if(verb==='delete'&&!window.confirm('将「'+project.name+'」移到已删除项目？之后可以恢复。'))return
  const path='/projects/'+project.id
  pending.value=project.id
  try {
    if(verb==='export'){exportJson(project.name,await api(path+'/export'));return}
    if(verb==='delete')await api(path,'DELETE')
    else if(verb==='favorite')await api(path,'PUT',{...projectData(project),is_favorite:!project.is_favorite})
    else await api(path+'/'+verb,'POST')
    await refresh()
    if(verb!=='favorite')notice.show({duplicate:'已创建项目副本',restore:'项目已恢复',delete:'已移入已删除项目'}[verb])
  } catch(error){notice.show(errorText(error),'error')}
  finally{pending.value=undefined}
}
async function imported(event:Event){
  const input=event.target as HTMLInputElement, chosen=input.files?.[0];input.value=''
  if(!chosen)return
  if(chosen.size>250_000){notice.show('项目文件过大。请选择 Code Alive 导出的 JSON。','error');return}
  try{const value=JSON.parse(await chosen.text());await api('/projects/import','POST',value);deleted.value=false;offset.value=0;await refresh();notice.show('项目已导入')}
  catch(error){notice.show(error instanceof SyntaxError ? '无法读取 JSON。请选择有效的项目文件。' : errorText(error),'error')}
}
</script>
<template>
  <div class="wrap page">
    <header class="page-head"><div><h1>我的项目</h1><p>保存的代码、测试输入和可视化配置可随时打开。</p></div><div class="row compact wrap-row"><RouterLink class="button button-quiet" to="/history">演示记录</RouterLink><button class="button button-outline" @click="file?.click()"><FileUp :size="16" /> 导入 JSON</button><RouterLink class="button button-primary" to="/studio?new=1"><Plus :size="17" /> 新建项目</RouterLink><input ref="file" type="file" accept=".json,application/json" hidden @change="imported" /></div></header>
    <div class="filters"><SearchBox v-model="search" label="搜索项目" @update:model-value="offset=0" /><select v-model="sort" aria-label="项目排序" @change="offset=0"><option value="updated_at">最近修改</option><option value="created_at">最近创建</option><option value="name">按名称</option></select><label class="row compact small"><input v-model="deleted" type="checkbox" @change="offset=0" /> 已删除</label><label class="row compact small"><input v-model="favorites" type="checkbox" @change="offset=0" /> 仅收藏</label><div class="row compact display-switch"><button class="icon-button" title="网格视图" aria-label="网格视图" :aria-pressed="!list" @click="display(false)"><Grid2X2 :size="18" /></button><button class="icon-button" title="列表视图" aria-label="列表视图" :aria-pressed="list" @click="display(true)"><List :size="19" /></button></div></div>
    <EmptyState :loading="loading" :problem="problem" :empty="!items.length" :message="deleted?'没有已删除的项目。':'当前没有匹配的项目。可以新建实验或调整搜索条件。'" @retry="refresh" />
    <div v-if="!loading&&!problem&&items.length" :class="list?'list-cards':'grid-cards'">
      <article v-for="project in items" :key="project.id" class="surface padded card-content project-card">
        <div class="row between"><Folder :size="22" class="blue" /><button v-if="!deleted" class="icon-button" :aria-label="project.is_favorite?'取消收藏':'收藏项目'" :aria-pressed="project.is_favorite" :disabled="pending===project.id" @click="action(project,'favorite')"><Star :size="18" :fill="project.is_favorite?'currentColor':'none'" /></button><span v-else class="badge">已删除</span></div>
        <h2 class="break"><RouterLink v-if="!deleted" :to="'/studio/'+project.id">{{ project.name }}</RouterLink><template v-else>{{ project.name }}</template></h2>
        <p v-if="project.description">{{ project.description }}</p><p>{{ codeLanguages[project.language].label }} · {{ dateText(project.updated_at) }}</p>
        <div class="project-actions row compact wrap-row">
          <button v-if="deleted" class="button button-outline" :disabled="pending===project.id" @click="action(project,'restore')"><RotateCcw :size="15" /> 恢复</button>
          <template v-else>
            <button class="icon-button" aria-label="编辑项目资料" title="编辑项目资料" @click="edit(project)"><Pencil :size="16" /></button>
            <button class="icon-button" aria-label="复制项目" title="复制项目" :disabled="pending===project.id" @click="action(project,'duplicate')"><Copy :size="16" /></button>
            <button class="icon-button" aria-label="下载源代码" title="下载源代码" @click="download(project.name+codeLanguages[project.language].extension,project.source_code)"><Download :size="16" /></button>
            <button class="icon-button" aria-label="删除项目" title="删除项目" :disabled="pending===project.id" @click="action(project,'delete')"><Trash2 :size="16" /></button>
            <button class="button button-quiet" :disabled="pending===project.id" @click="action(project,'export')">导出 JSON</button>
          </template>
        </div>
      </article>
    </div>
    <div v-if="total>24" class="row paging"><button class="button button-outline" :disabled="!offset" @click="offset=Math.max(0,offset-24)">上一页</button><span class="small muted">共 {{ total }} 个</span><button class="button button-outline" :disabled="offset+24>=total" @click="offset+=24">下一页</button></div>
    <dialog ref="dialog" aria-label="编辑项目资料"><form class="stack" @submit.prevent="rename"><h2>编辑项目资料</h2><label class="field"><span>名称</span><input v-model="name" class="input" maxlength="100" /></label><label class="field"><span>描述</span><textarea v-model="description" maxlength="2000" rows="4"></textarea></label><p v-if="formError" class="feedback error" role="alert">{{ formError }}</p><div class="row"><button class="button button-primary" :disabled="changed">保存修改</button><button type="button" class="button button-outline" @click="dialog?.close()">取消</button></div></form></dialog>
  </div>
</template>
<style scoped>.display-switch{margin-left:auto}.project-actions{border-top:1px solid var(--line);padding-top:4px}.project-actions .button{min-height:31px;padding:4px 8px;font-size:.8rem}.list-cards .project-card{grid-template-columns:50px minmax(85px,1fr) minmax(75px,1fr) auto;align-items:center;padding:12px 16px}.list-cards .project-card .project-actions{border:0;padding:0}.paging{margin-top:20px}.list-cards .project-card>div:first-child{gap:1px}@media(max-width:800px){.list-cards .project-card{grid-template-columns:1fr 1fr}.list-cards .project-card>div:first-child{justify-content:start;gap:7px}}</style>

