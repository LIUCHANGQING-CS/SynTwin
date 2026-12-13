<template><router-view /><SynTwinCookieNotice v-if="isSynTwin" /><CookieConsent v-else /></template>
<script setup lang="ts">
import { computed, watchEffect } from 'vue'
import { useRoute } from 'vue-router'
import SynTwinCookieNotice from './components/SynTwinCookieNotice.vue'
import CookieConsent from './components/CookieConsent.vue'
import { t } from './services/i18n'
import './cloud.css'
import './themes.css'
import './engineering.css'
const route = useRoute()
const isSynTwin = computed(() => route.path === '/' || route.path.startsWith('/syntwin/') || route.path === '/admin2223')
watchEffect(() => {
  const isHome = isSynTwin.value
  document.documentElement.dataset.pageSurface = isHome ? 'syntwin' : 'cloud'
  document.documentElement.lang = isHome ? 'en' : 'zh-CN'
  document.documentElement.dir = 'ltr'
  if (isHome) {
    document.title = 'SynTwin · ' + 'Smart Classroom Digital Twin'
    document.querySelector('meta[name=description]')?.setAttribute('content', 'Explore the classroom layout and availability preview for Bilik Kuliah 3 at UTM.')
    return
  }
  const titles: Record<string,string> = {'/':'云服务器','/products':'云服务器','/pricing':'定价与配置','/solutions':'解决方案','/resources':'文档与资源','/contact':'联系销售','/activities':'活动中心','/login':'登录','/register':'创建账号'}
  const description=document.querySelector('meta[name=description]')
  description?.setAttribute('content',t('选择云服务器配置，管理服务器、订单和费用。'))
  document.title = `${t(titles[route.path] || '云控制台')} · Synora Cloud`
})
</script>
