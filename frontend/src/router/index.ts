import { loadSynTwinAccount, syntwinAccount } from '../services/syntwinAuth'
import { createRouter, createWebHistory } from 'vue-router'
import SynTwinHome from '../pages/SynTwinHome.vue'
import CloudSite from '../pages/CloudSite.vue'
import CloudAuth from '../pages/CloudAuth.vue'
import { cloudApi, CLOUD_TOKEN_KEY } from '../services/cloud'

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
    ...['/products', '/solutions', '/pricing', '/resources', '/contact', '/activities'].map(path => ({ path, component: CloudSite })),
    { path: '/login', component: CloudAuth },
    { path: '/register', component: CloudAuth },
    { path: '/console', redirect: '/console/instances' },
    { path: '/console/overview', redirect: '/console/instances' },
    { path: '/console/:section?', component: () => import('../pages/CloudConsole.vue'), meta: { cloudAuth: true } },
    { path: '/admin', redirect: '/console/admin' },
    { path: '/portal/:pathMatch(.*)*', redirect: '/console/instances' },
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
  if (!to.meta.cloudAuth) return true
  if (!sessionStorage.getItem(CLOUD_TOKEN_KEY)) return { path: '/login', query: { redirect: to.fullPath } }
  try { await cloudApi.get('/me'); return true }
  catch (error: any) {
    if (error.response?.status === 401) {
      sessionStorage.removeItem(CLOUD_TOKEN_KEY)
      return { path: '/login', query: { redirect: to.fullPath } }
    }
    return true // The console displays transient service errors without deleting a valid session.
  }
})
export default router
