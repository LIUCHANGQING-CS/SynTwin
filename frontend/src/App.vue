<template>
  <router-view />
  <SynTwinCookieNotice />
</template>

<script setup lang="ts">
import SynTwinCookieNotice from './components/SynTwinCookieNotice.vue'
import './cloud.css'
import './themes.css'
import './engineering.css'

document.documentElement.dataset.pageSurface = 'syntwin'
document.documentElement.lang = 'en'
document.documentElement.dir = 'ltr'
</script>
