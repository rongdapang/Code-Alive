<script setup lang="ts">
import { computed, onMounted, onUnmounted, watchEffect } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { BookOpen, ChevronDown, CircleHelp, CodeXml, Folder, History, LogOut, Menu, Settings, Shield, UserRound, X, Check, TriangleAlert } from 'lucide-vue-next'
import { useAuth, useNotices } from './stores'
import { errorText } from './services'
const auth = useAuth()
const notice = useNotices()
const route = useRoute()
const router = useRouter()
const initial = computed(() => (auth.user?.nickname || auth.user?.username || '用').slice(0, 1))
const localAvatar = computed(() => /^data:image\/(png|jpeg|webp);base64,/.test(auth.user?.avatar ?? '') ? auth.user?.avatar : '')
const theme = matchMedia('(prefers-color-scheme: dark)')
function applyTheme() {
  document.documentElement.dataset.theme = auth.prefs.theme === 'system' ? (theme.matches ? 'dark' : 'light') : auth.prefs.theme
  document.documentElement.dataset.motion = auth.prefs.reduced_motion ? 'reduced' : 'normal'
}
watchEffect(applyTheme)
function expired() {
  auth.expire()
  if (route.meta.auth || route.params.projectId || route.query.record) void router.replace({ path: '/login', query: { next: route.fullPath } })
}
onMounted(() => { theme.addEventListener('change', applyTheme); window.addEventListener('auth-expired', expired) })
onUnmounted(() => { theme.removeEventListener('change', applyTheme); window.removeEventListener('auth-expired', expired) })
function dismiss(event: Event) { (event.currentTarget as HTMLElement).closest('details')?.removeAttribute('open') }
async function logout(event: Event) {
  dismiss(event)
  try {
    await auth.logout()
    if (route.meta.auth || route.params.projectId || route.query.record) await router.push('/')
    notice.show('已退出登录')
  } catch (error) { notice.show(errorText(error), 'error') }
}
</script>
<template>
  <a class="skip-link" href="#main-content">跳到主要内容</a>
  <header class="site-header">
    <div class="nav-inner">
      <RouterLink class="brand" to="/" aria-label="Code Alive 首页"><span class="brand-mark"><CodeXml :size="23" /></span><span>Code Alive</span></RouterLink>
      <nav class="nav-links" aria-label="主导航">
        <RouterLink to="/studio">代码实验室</RouterLink><RouterLink to="/explore">算法探索</RouterLink>
        <RouterLink to="/projects">我的项目</RouterLink><RouterLink to="/learn">学习帮助</RouterLink>
      </nav>
      <div class="nav-actions">
        <RouterLink v-if="!auth.user" class="button button-outline login-link" to="/login">登录</RouterLink>
        <details v-else class="nav-menu">
          <summary aria-label="账户菜单"><img v-if="localAvatar" class="avatar" :src="localAvatar" alt="" /><span v-else class="avatar">{{ initial }}</span><ChevronDown :size="14" /></summary>
          <div class="popup">
            <strong class="popup-label">{{ auth.user.nickname || auth.user.username }}</strong>
            <RouterLink to="/profile" @click="dismiss"><UserRound :size="16" /> 个人中心</RouterLink>
            <RouterLink to="/history" @click="dismiss"><History :size="16" /> 演示记录</RouterLink>
            <RouterLink to="/settings" @click="dismiss"><Settings :size="16" /> 设置</RouterLink>
            <RouterLink v-if="auth.user.role === 'admin'" to="/admin" @click="dismiss"><Shield :size="16" /> 管理后台</RouterLink>
            <button @click="logout"><LogOut :size="16" /> 退出登录</button>
          </div>
        </details>
        <details class="nav-menu mobile-menu">
          <summary aria-label="打开导航" class="icon-button"><Menu :size="22" /></summary>
          <nav class="popup" aria-label="移动导航">
            <RouterLink to="/studio" @click="dismiss"><CodeXml :size="16" /> 代码实验室</RouterLink>
            <RouterLink to="/explore" @click="dismiss"><BookOpen :size="16" /> 算法探索</RouterLink>
            <RouterLink to="/projects" @click="dismiss"><Folder :size="16" /> 我的项目</RouterLink>
            <RouterLink to="/learn" @click="dismiss"><CircleHelp :size="16" /> 学习帮助</RouterLink>
          </nav>
        </details>
      </div>
    </div>
  </header>
  <main id="main-content"><RouterView v-slot="{ Component, route: page }"><component :is="Component" :key="page.path === '/studio' || page.path.startsWith('/studio/') ? 'studio' : page.path" /></RouterView></main>
  <Transition><div v-if="notice.text" class="toast" :class="notice.kind" role="status"><TriangleAlert v-if="notice.kind === 'error'" :size="19" /><Check v-else :size="19" /><span>{{ notice.text }}</span><button class="icon-button" aria-label="关闭通知" @click="notice.text = ''"><X :size="16" /></button></div></Transition>
</template>

