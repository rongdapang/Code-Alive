<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { CodeXml, Eye, EyeOff } from 'lucide-vue-next'
import { useAuth, useNotices } from '../stores'
import { errorText } from '../services'
const auth=useAuth(), notice=useNotices(), route=useRoute(), router=useRouter()
const register=computed(()=>route.path==='/register')
const data=reactive({username:'',email:'',identifier:'',password:'',confirm_password:'',accept_terms:false,remember:false})
const touched=reactive<Record<string,boolean>>({})
const visible=ref(false), waiting=ref(false), error=ref('')
const emailOk=computed(()=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email))
const strength=computed(()=>Number(data.password.length>=8)+Number(data.password.length>=12)+Number(/[a-z]/.test(data.password)&&/[A-Z]/.test(data.password))+Number(/\d/.test(data.password)&&/[^\w\s]/.test(data.password)))
const passwordLabel=computed(()=>strength.value>=3?'较强':strength.value>=2?'中等':'较弱')
const nextPage=computed(()=>typeof route.query.next==='string' && route.query.next.startsWith('/') && !route.query.next.startsWith('//') && !route.query.next.includes('\\') ? route.query.next : '/studio')
watch(data, () => { if (!waiting.value) error.value='' }, { flush: 'sync' })
function touch(field:string) { touched[field]=true }
async function submit() {
  error.value=''
  if (register.value) {
    if (data.username.trim().length<3) { error.value='用户名至少需要 3 个字符。'; return }
    if (!emailOk.value) { error.value='请输入有效邮箱地址。'; return }
    if (data.password.length<8) { error.value='密码至少需要 8 个字符。'; return }
    if (data.password!==data.confirm_password) { error.value='两次输入的密码不一致。'; return }
    if (!data.accept_terms) { error.value='请阅读并同意使用条款。'; return }
  } else if (!data.identifier.trim() || !data.password) { error.value='请输入用户名或邮箱及密码。'; return }
  waiting.value=true
  try {
    await auth.identify(register.value ? 'register' : 'login',register.value
      ? {username:data.username.trim(),email:data.email.trim(),password:data.password,confirm_password:data.confirm_password,accept_terms:data.accept_terms}
      : {identifier:data.identifier.trim(),password:data.password,remember:data.remember})
    notice.show(register.value ? '账户已创建' : '已登录')
    await router.replace(nextPage.value)
  } catch (cause) { error.value=errorText(cause); if(register.value) { data.password=''; data.confirm_password='' } }
  finally { waiting.value=false }
}
</script>
<template>
  <section class="auth-page wrap">
    <div class="auth-card surface raised">
      <div class="auth-heading"><span class="brand-mark"><CodeXml :size="24" /></span><h1>{{ register ? '创建账户' : '欢迎回来' }}</h1><p>{{ register ? '保存实验、收藏算法，继续你的 Python 学习。' : '登录 Code Alive，打开你的项目和演示记录。' }}</p></div>
      <form class="stack" novalidate @submit.prevent="submit">
        <template v-if="register">
          <label class="field"><span>用户名</span><input v-model="data.username" class="input" autocomplete="username" maxlength="32" placeholder="至少 3 个字符" @blur="touch('username')" /><small v-if="touched.username&&data.username.length<3">用户名至少 3 个字符。</small></label>
          <label class="field"><span>邮箱</span><input v-model="data.email" class="input" type="email" autocomplete="email" maxlength="254" @blur="touch('email')" /><small v-if="touched.email&&!emailOk">请输入有效邮箱地址。</small></label>
        </template>
        <label v-else class="field"><span>用户名或邮箱</span><input v-model="data.identifier" class="input" autocomplete="username" maxlength="254" /></label>
        <div class="field"><label for="auth-password">密码</label><div class="password"><input id="auth-password" v-model="data.password" class="input" :type="visible?'text':'password'" :autocomplete="register?'new-password':'current-password'" maxlength="128" /><button type="button" class="icon-button" :aria-label="visible?'隐藏密码':'显示密码'" @click="visible=!visible"><EyeOff v-if="visible" :size="18" /><Eye v-else :size="18" /></button></div><small v-if="register&&data.password" class="row compact"><meter min="0" max="4" :value="strength" aria-label="密码强度"></meter> {{ passwordLabel }} · 至少 8 个字符</small></div>
        <template v-if="register">
          <label class="field"><span>确认密码</span><input v-model="data.confirm_password" class="input" :type="visible?'text':'password'" autocomplete="new-password" maxlength="128" @blur="touch('confirmation')" /><small v-if="touched.confirmation && data.password!==data.confirm_password">两次密码不一致。</small></label>
          <div class="row compact small"><label><input v-model="data.accept_terms" type="checkbox" /> 我已阅读并同意</label><RouterLink to="/learn#privacy" target="_blank" rel="noopener">使用条款与隐私说明</RouterLink></div>
        </template>
        <label v-else class="row compact small"><input v-model="data.remember" type="checkbox" /> 记住登录状态</label>
        <p v-if="error" class="feedback error" role="alert">{{ error }}</p>
        <button class="button button-primary" :disabled="waiting">{{ waiting ? '正在提交…' : register ? '注册' : '登录' }}</button>
      </form>
      <div class="auth-foot row between"><RouterLink to="/">返回首页</RouterLink><RouterLink :to="{path:register?'/login':'/register',query:route.query}">{{ register?'已有账户？登录':'没有账户？注册' }}</RouterLink></div>
    </div>
  </section>
</template>
<style scoped>
.auth-page{display:grid;justify-items:center;padding:clamp(27px,7vh,72px) 0 56px}.auth-card{width:min(450px,100%);padding:30px clamp(17px,5vw,38px)}.auth-heading{display:grid;justify-items:center;gap:11px;text-align:center;margin-bottom:23px}.auth-heading h1{font-size:2rem}.auth-heading p{font-size:.87rem;color:var(--muted)}.brand-mark{width:42px;height:42px;border-radius:12px}.auth-foot{border-top:1px solid var(--line);margin-top:19px;padding-top:14px;font-size:.85rem}.password{position:relative;display:grid}.password input{padding-right:42px}.password button{position:absolute;right:2px;top:3px}meter{width:104px}
</style>

