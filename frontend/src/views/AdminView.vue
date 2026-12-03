<script setup lang="ts">
import { ref, watch } from 'vue'
import { Shield, Plus, Pencil, EyeOff } from 'lucide-vue-next'
import { useCollection } from '../composables/useCollection'
import { api, errorText, query } from '../services'
import { dateText, difficultyNames, viewOptions, type Account, type Algorithm, type CatalogGroup } from '../domain'
import { useAuth, useNotices } from '../stores'
import SearchBox from '../components/SearchBox.vue'
import EmptyState from '../components/EmptyState.vue'
interface Statistics { user_count:number; active_user_count:number; project_count:number; record_count:number; algorithm_count:number; errors: { execution_status:string;error_type:string;count:number }[] }
const auth=useAuth(), notice=useNotices()
const sections=['概览','用户','案例','分类'], section=ref('概览'), q=ref(''), loadingStats=ref(true), statsError=ref(''), stats=ref<Statistics>()
const users=useCollection<Account>(()=>'/admin/users'+query({q:q.value,limit:30}),[q])
const examples=useCollection<Algorithm>(()=>'/admin/algorithms?limit=100')
const categories=useCollection<CatalogGroup>(()=>'/admin/categories?limit=100')
const dialog=ref<HTMLDialogElement>(), editing=ref(false), editingKind=ref<'案例'|'分类'>('案例'), formError=ref(''), saving=ref(false), stepText=ref('')
const form=ref(blank())
const group=ref<CatalogGroup>({id:'',name:'',description:'',sort_order:0})
function blank(){return {id:'',category_id:'',name:'',description:'',difficulty:'beginner',language:'python',source_code:'',default_input:'',time_complexity:'',space_complexity:'',explanation:'',visualization_type:'auto',status:'published',scenario:'',steps:[] as string[]}}
async function fetchStats(){
  loadingStats.value=true;statsError.value=''
  try{stats.value=await api<Statistics>('/admin/statistics')}
  catch(value){statsError.value=errorText(value)}
  finally{loadingStats.value=false}
}
watch(section,value=>{if(value==='概览')void fetchStats()})
void fetchStats()
function edit(value?:Algorithm|CatalogGroup){
  editing.value=!!value
  editingKind.value=section.value==='分类'?'分类':'案例'
  formError.value=''
  if(editingKind.value==='分类')group.value=value?{...(value as CatalogGroup)}:{id:'',name:'',description:'',sort_order:0}
  else{
    const example=value as Algorithm|undefined
    if(example){const {is_favorite:_isFavorite,...data}=example; form.value={...blank(),...Object.fromEntries(Object.entries(data).filter(([key])=>key in blank()))}}
    else form.value={...blank(),category_id:categories.items.value[0]?.id||''}
    stepText.value=form.value.steps.join('\n')
  }
  dialog.value?.showModal()
}
async function submit(){
  if(saving.value)return
  const isGroup=editingKind.value==='分类'
  const data=isGroup?group.value:{...form.value,steps:stepText.value.split('\n').map(line=>line.trim()).filter(Boolean)}
  if(!/^[a-z][a-z0-9-]{1,60}$/.test(data.id)){formError.value='标识请使用小写字母、数字和连字符。';return}
  const path=isGroup?'/admin/categories':'/admin/algorithms'
  saving.value=true;formError.value=''
  try{
    await api(path+(editing.value?'/'+data.id:''),editing.value?'PUT':'POST',data)
    dialog.value?.close();notice.show('已保存'+editingKind.value)
    await (isGroup?categories:examples).refresh()
  }catch(value){formError.value=errorText(value)}
  finally{saving.value=false}
}
async function mutate(path:string,method:string,text:string,refresh:()=>Promise<void>,payload?:unknown){
  if(!window.confirm(text))return
  try{await api(path,method,payload);await refresh();notice.show('状态已更新')}
  catch(value){notice.show(errorText(value),'error')}
}
</script>
<template>
  <div class="wrap page" v-if="auth.user?.role==='admin'">
    <header class="page-head"><div><h1 class="row"><Shield :size="29" class="blue" /> 管理后台</h1><p>管理账户和公开案例，查看系统运行摘要。</p></div><button v-if="section==='案例'||section==='分类'" class="button button-primary" @click="edit()"><Plus :size="17" /> 新增{{ section }}</button></header>
    <div class="tab-list admin-tabs" aria-label="管理模块"><button v-for="item in sections" :key="item" :aria-pressed="section===item" @click="section=item">{{ item }}</button></div>
    <template v-if="section==='概览'">
      <EmptyState :loading="loadingStats" :problem="statsError" message="无统计数据" @retry="fetchStats" />
      <section v-if="stats&&!loadingStats" class="surface padded stack"><h2 class="section-title">系统摘要</h2><div class="stat-grid"><span>用户 <strong>{{ stats.user_count }}</strong></span><span>活跃账户 <strong>{{ stats.active_user_count }}</strong></span><span>项目 <strong>{{ stats.project_count }}</strong></span><span>演示记录 <strong>{{ stats.record_count }}</strong></span><span>公开案例 <strong>{{ stats.algorithm_count }}</strong></span></div><hr class="hr" /><h3>执行异常摘要</h3><div class="scroll-x"><table v-if="stats.errors.length" class="data-table"><thead><tr><th>状态</th><th>类型</th><th>计数</th></tr></thead><tbody><tr v-for="(item,i) in stats.errors" :key="i"><td>{{ item.execution_status }}</td><td>{{ item.error_type||'—' }}</td><td>{{ item.count }}</td></tr></tbody></table><p v-else class="small muted">当前无异常记录。</p></div></section>
    </template>
    <template v-if="section==='用户'">
      <div class="filters"><SearchBox v-model="q" label="搜索用户名或邮箱" /><span class="muted small">显示 {{ users.items.value.length }} / {{ users.total.value }} 项</span></div>
      <EmptyState :loading="users.loading.value" :problem="users.problem.value" :empty="!users.items.value.length" message="没有匹配用户。" @retry="users.refresh" />
      <div v-if="users.items.value.length" class="surface scroll-x"><table class="data-table"><thead><tr><th>用户</th><th>邮箱</th><th>角色</th><th>注册日期</th><th>状态</th><th>操作</th></tr></thead><tbody><tr v-for="user in users.items.value" :key="user.id"><td>{{ user.username }}</td><td>{{ user.email }}</td><td>{{ user.role==='admin'?'管理员':'普通用户' }}</td><td>{{ dateText(user.created_at) }}</td><td>{{ user.status==='active'?'启用':'停用' }}</td><td><button class="button button-outline" :disabled="user.id===auth.user?.id" @click="mutate('/admin/users/'+user.id+'/status','PUT','更改「'+user.username+'」的账户状态？',users.refresh,{status:user.status==='active'?'disabled':'active'})">{{ user.status==='active'?'停用':'启用' }}</button></td></tr></tbody></table></div>
    </template>
    <template v-if="section==='案例'">
      <EmptyState :loading="examples.loading.value" :problem="examples.problem.value" :empty="!examples.items.value.length" message="暂无案例。" @retry="examples.refresh" />
      <div v-if="examples.items.value.length" class="surface scroll-x"><table class="data-table"><thead><tr><th>案例</th><th>类别</th><th>难度</th><th>状态</th><th>操作</th></tr></thead><tbody><tr v-for="item in examples.items.value" :key="item.id"><td>{{ item.name }}</td><td>{{ categories.items.value.find(group=>group.id===item.category_id)?.name||item.category_id }}</td><td>{{ difficultyNames[item.difficulty] }}</td><td>{{ item.status==='published'?'公开':'下架' }}</td><td class="row compact"><button class="icon-button" aria-label="编辑案例" title="编辑案例" @click="edit(item)"><Pencil :size="16" /></button><button v-if="item.status==='published'" class="icon-button" aria-label="下架案例" title="下架案例" @click="mutate('/admin/algorithms/'+item.id,'DELETE','下架「'+item.name+'」？可在编辑时重新公开。',examples.refresh)"><EyeOff :size="16" /></button></td></tr></tbody></table></div>
    </template>
    <template v-if="section==='分类'">
      <EmptyState :loading="categories.loading.value" :problem="categories.problem.value" :empty="!categories.items.value.length" message="暂无分类。" @retry="categories.refresh" />
      <div v-if="categories.items.value.length" class="surface scroll-x"><table class="data-table"><thead><tr><th>分类</th><th>介绍</th><th>排序</th><th>操作</th></tr></thead><tbody><tr v-for="item in categories.items.value" :key="item.id"><td>{{ item.name }}</td><td>{{ item.description }}</td><td>{{ item.sort_order }}</td><td class="row compact"><button class="button button-outline" @click="edit(item)">编辑</button><button class="button button-danger" @click="mutate('/admin/categories/'+item.id,'DELETE','确定删除「'+item.name+'」分类？',categories.refresh)">删除</button></td></tr></tbody></table></div>
    </template>
    <dialog ref="dialog" :aria-label="'编辑'+editingKind">
      <form class="stack" @submit.prevent="submit">
        <h2>{{ editing?'编辑':'新增' }}{{ editingKind }}</h2>
        <template v-if="editingKind==='分类'"><label class="field"><span>分类标识</span><input v-model="group.id" :readonly="editing" class="input" required /></label><label class="field"><span>名称</span><input v-model="group.name" class="input" required /></label><label class="field"><span>描述</span><textarea v-model="group.description" rows="2"></textarea></label><label class="field"><span>排序</span><input v-model.number="group.sort_order" class="input" type="number" min="0" /></label></template>
        <template v-else>
          <div class="admin-form-grid"><label class="field"><span>案例标识</span><input v-model="form.id" :readonly="editing" class="input" required /></label><label class="field"><span>名称</span><input v-model="form.name" class="input" required /></label><label class="field"><span>分类</span><select v-model="form.category_id" required><option v-for="category in categories.items.value" :key="category.id" :value="category.id">{{ category.name }}</option></select></label><label class="field"><span>难度</span><select v-model="form.difficulty"><option v-for="(name,key) in difficultyNames" :key="key" :value="key">{{ name }}</option></select></label><label class="field"><span>可视化视图</span><select v-model="form.visualization_type"><option v-for="[key,label] in viewOptions" :key="key" :value="key">{{ label }}</option></select></label><label class="field"><span>状态</span><select v-model="form.status"><option value="published">公开</option><option value="hidden">下架</option></select></label><label class="field"><span>时间复杂度</span><input v-model="form.time_complexity" class="input" required /></label><label class="field"><span>空间复杂度</span><input v-model="form.space_complexity" class="input" required /></label></div>
          <label class="field"><span>简介</span><textarea v-model="form.description" rows="2" required></textarea></label><label class="field"><span>Python 代码</span><textarea v-model="form.source_code" class="mono" rows="7" required></textarea></label><label class="field"><span>默认输入</span><textarea v-model="form.default_input" class="mono" rows="2"></textarea></label><label class="field"><span>适用场景</span><textarea v-model="form.scenario" rows="2"></textarea></label><label class="field"><span>算法步骤（每行一项）</span><textarea v-model="stepText" rows="3"></textarea></label><label class="field"><span>解释</span><textarea v-model="form.explanation" rows="2"></textarea></label>
        </template>
        <p v-if="formError" class="feedback error" role="alert">{{ formError }}</p><div class="row"><button class="button button-primary" :disabled="saving">保存</button><button type="button" class="button button-outline" @click="dialog?.close()">取消</button></div>
      </form>
    </dialog>
  </div>
</template>
<style scoped>.admin-tabs{margin-bottom:15px}.stat-grid{display:flex;gap:10px 22px;flex-wrap:wrap}.stat-grid span{padding:8px 0;font-size:.87rem;color:var(--muted)}.stat-grid strong{color:var(--text);font:700 1rem var(--mono);margin-left:5px}.admin-form-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px}.data-table .button{min-height:34px;padding:5px 10px}</style>

