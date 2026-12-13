import { loadSynTwinAccount, syntwinAccount } from '../services/syntwinAuth'
import { createRouter, createWebHistory } from 'vue-router'
import SynTwinHome from '../pages/SynTwinHome.vue'

const router = createRouter({
  history: createWebHistory(),
  scrollBehavior(to, from) { if(to.hash)return {el:to.hash,top:110}; return to.path !== from.path ? { top: 0 } : undefined },
  routes: [
    { path: '/', component: SynTwinHome },
    { path: '/syntwin/booking-options', component: SynTwinHome },
    { path: '/syntwin/how-it-works', component: SynTwinHome },
    { path: '/syntwin/about', component: SynTwinHome },
    { path: '/syntwin/help', component: SynTwinHome },
    { path: '/syntwin', redirect: '/syntwin/login' },
    { path: '/:legacy(scdt|myreds)/:section?', redirect: to => ({
      path: '/syntwin' + (to.params.section ? '/' + to.params.section : ''), query: to.query, hash: to.hash,
    }) },
    { path: '/syntwin/login', component: () => import('../pages/SynTwinLogin.vue') },
    { path: '/syntwin/profile', redirect: to => ({ path: '/syntwin/workspace', hash: '#profile', query: to.query }) },
    { path: '/admin2223', component: () => import('../pages/SynTwinWorkspace.vue'), meta: { syntwinAuth: true, reviewDemo: true } },
    { path: '/syntwin/workspace', component: () => import('../pages/SynTwinWorkspace.vue'), meta: { syntwinAuth: true } },
    { path: '/login', redirect: '/syntwin/login' },
    { path: '/register', redirect: '/syntwin/login' },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
})
router.beforeEach(async to => {
  if (to.meta.syntwinAuth) {
    try { await loadSynTwinAccount() }
    catch { return to.meta.reviewDemo ? { path: '/syntwin/login', query: { next: 'admin2223' } } : '/syntwin/login' }
    if (to.meta.reviewDemo && !syntwinAccount.value?.canReview) return '/syntwin/workspace'
    if (to.meta.reviewDemo && !syntwinAccount.value?.ready) {
      return { path: '/syntwin/workspace', hash: '#profile', query: { next: 'admin2223' } }
    }
  }
  return true
})
export default router
