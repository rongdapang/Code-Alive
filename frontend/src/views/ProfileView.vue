<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { Download, LogOut, Upload, UserRound } from 'lucide-vue-next'
import { useRouter } from 'vue-router'
import { api, errorText } from '../services'
import { dateText, exportJson, type Account } from '../domain'
import { useAuth, useNotices } from '../stores'
import EmptyState from '../components/EmptyState.vue'
interface Profile extends Account { project_count:number; history_count:number }
const auth=useAuth(), notice=useNotices(), router=useRouter()
const person=ref<Profile>(), nickname=ref(''), avatar=ref(''), loading=ref(true), error=ref(''), formError=ref(''), passError=ref(''), saving=ref(false), updating=ref(false)
const password=reactive({current_password:'',new_password:'',confirm_password:''})
const avatarSrc=computed(()=>/^data:image\/(png|jpeg|webp);base64,/.test(avatar.value)?avatar.value:'')
async function get() {
  loading.value=true;error.value=''
  try{person.value=await api<Profile>('/profile');nickname.value=person.value.nickname;avatar.value=person.value.avatar || ''}
  catch(value){error.value=errorText(value)}
  finally{loading.value=false}
}
function imageFile(event:Event) {
  const target=event.target as HTMLInputElement, image=target.files?.[0]; target.value=''
  if(!image)return
  if(image.size>180000||!['image/png','image/jpeg','image/webp'].includes(image.type)){formError.value='请选择 180 KB 以内的 PNG、JPEG 或 WebP 文件。';return}
  const reader=new FileReader()
  reader.onload=()=>{avatar.value=String(reader.result);formError.value=''}
  reader.onerror=()=>{formError.value='无法读取头像，请重试。'}
  reader.readAsDataURL(image)
}
async function save(){
  saving.value=true;formError.value=''
  try{person.value=await api<Profile>('/profile','PUT',{nickname:nickname.value.trim(),avatar:avatar.value || null});auth.user=person.value;notice.show('资料已更新')}
  catch(value){formError.value=errorText(value)}
  finally{saving.value=false}
}
async function changePassword() {
  passError.value=''
  if(password.new_password.length<8){passError.value='新密码至少需要 8 个字符。';return}
  if(password.new_password!==password.confirm_password){passError.value='两次新密码不一致。';return}
  updating.value=true
  try{await api('/auth/password','PUT',password);Object.assign(password,{current_password:'',new_password:'',confirm_password:''});notice.show('密码已修改')}
  catch(value){passError.value=errorText(value)}
  finally{updating.value=false}
}
async function exportData(){try{exportJson('code-alive-projects',await api('/profile/export'))}catch(value){notice.show(errorText(value),'error')}}
async function logout(){try{await auth.logout();await router.replace('/');notice.show('已退出登录')}catch(value){notice.show(errorText(value),'error')}}
void get()
</script>
<template>
  <div class="wrap page profile-page">
    <header class="page-head"><div><h1>个人中心</h1><p>管理你的账户资料与个人项目数据。</p></div><button class="button button-outline" @click="logout"><LogOut :size="17" /> 退出登录</button></header>
    <EmptyState v-if="loading||error" :loading="loading" :problem="error" message="没有账户资料" @retry="get" />
    <div v-if="person&&!loading" class="profile-columns">
      <section class="surface padded stack">
        <div class="row"><img v-if="avatarSrc" class="avatar" :src="avatarSrc" alt="头像预览" /><span v-else class="avatar"><UserRound :size="25" /></span><div><h2>{{ person.nickname||person.username }}</h2><p class="small muted">{{ person.username }} · {{ person.email }}</p></div></div>
        <p class="small muted">注册于 {{ dateText(person.created_at) }}</p><div class="row wrap-row"><RouterLink class="badge badge-blue" to="/projects">{{ person.project_count }} 个项目</RouterLink><RouterLink class="badge badge-blue" to="/history">{{ person.history_count }} 条演示记录</RouterLink></div><p><button class="button button-outline" @click="exportData"><Download :size="16" /> 导出个人项目</button></p>
        <form class="stack" @submit.prevent="save"><hr class="hr" /><label class="field"><span>昵称</span><input v-model="nickname" class="input" maxlength="40" /></label><label class="field"><span>修改头像</span><input class="input" type="file" accept="image/png,image/jpeg,image/webp" @change="imageFile" /></label><p v-if="formError" class="feedback error" role="alert">{{ formError }}</p><div class="row wrap-row"><button class="button button-primary" :disabled="saving"><Upload :size="15" /> 保存资料</button><button v-if="avatar" type="button" class="button button-quiet" @click="avatar=''">移除头像</button></div></form>
      </section>
      <form class="surface padded stack" @submit.prevent="changePassword"><h2>修改密码</h2><label class="field"><span>当前密码</span><input v-model="password.current_password" required class="input" type="password" autocomplete="current-password" /></label><label class="field"><span>新密码</span><input v-model="password.new_password" required class="input" type="password" autocomplete="new-password" /></label><label class="field"><span>确认新密码</span><input v-model="password.confirm_password" required class="input" type="password" autocomplete="new-password" /></label><p v-if="passError" class="feedback error" role="alert">{{ passError }}</p><p><button class="button button-primary" :disabled="updating">更新密码</button></p></form>
    </div>
  </div>
</template>
<style scoped>.profile-columns{display:grid;grid-template-columns:1fr 1fr;align-items:start;gap:16px}.profile-columns>*{min-width:0}.profile-columns h2{font-size:1.25rem}.profile-columns .avatar{width:49px;height:49px}@media(max-width:740px){.profile-columns{grid-template-columns:1fr}}</style>

