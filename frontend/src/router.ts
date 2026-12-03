import { createRouter, createWebHistory } from 'vue-router'
import type { Pinia } from 'pinia'
import { useAuth } from './stores'

export function makeRouter(pinia: Pinia) {
  const router = createRouter({
    history: createWebHistory(),
    scrollBehavior: (to, _from, back) => back ?? (to.hash && to.hash !== '#main-content' ? { el: to.hash, top: 18 } : { top: 0 }),
    routes: [
      { path: '/', component: () => import('./views/HomeView.vue'), meta: { title: '代码生命体' } },
      { path: '/login', component: () => import('./views/AuthView.vue'), meta: { title: '登录' } },
      { path: '/register', component: () => import('./views/AuthView.vue'), meta: { title: '注册' } },
      { path: '/studio/:projectId?', component: () => import('./views/StudioView.vue'), meta: { title: '代码实验室' } },
      { path: '/explore', component: () => import('./views/ExploreView.vue'), meta: { title: '算法探索' } },
      { path: '/explore/:id', component: () => import('./views/AlgorithmView.vue'), meta: { title: '算法详情' } },
      { path: '/projects', component: () => import('./views/ProjectsView.vue'), meta: { title: '我的项目', auth: true } },
      { path: '/history', component: () => import('./views/HistoryView.vue'), meta: { title: '演示记录', auth: true } },
      { path: '/compare', component: () => import('./views/CompareView.vue'), meta: { title: '算法对比' } },
      { path: '/learn', component: () => import('./views/LearnView.vue'), meta: { title: '学习帮助' } },
      { path: '/profile', component: () => import('./views/ProfileView.vue'), meta: { title: '个人中心', auth: true } },
      { path: '/settings', component: () => import('./views/SettingsView.vue'), meta: { title: '设置' } },
      { path: '/admin', component: () => import('./views/AdminView.vue'), meta: { title: '管理后台', auth: true, admin: true } },
      { path: '/:pathMatch(.*)*', component: () => import('./views/StatusView.vue'), meta: { title: '页面不存在' } },
    ],
  })
  router.beforeEach(async to => {
    const auth = useAuth(pinia)
    if (!auth.ready) await auth.refresh()
    if ((to.meta.auth || to.params.projectId || to.path === '/studio' && to.query.record) && !auth.user) {
      return { path: '/login', query: { next: to.fullPath } }
    }
    if (to.meta.admin && auth.user?.role !== 'admin') return { path: '/404', query: { denied: '1' } }
  })
  router.afterEach(to => { document.title = String(to.meta.title ?? '代码生命体') + ' · Code Alive' })
  return router
}

