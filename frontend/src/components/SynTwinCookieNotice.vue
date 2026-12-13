<script setup lang="ts">
import { nextTick, onMounted, onUnmounted, ref } from 'vue'

const storageKey = 'syntwin-cookie-choice-v1'
function hasChoice() {
  try {
    const choice = localStorage.getItem(storageKey) ?? localStorage.getItem(storageKey.replace('syntwin', 'scdt'))
    return choice === 'all' || choice === 'essential'
  } catch {
    return false
  }
}

const visible = ref(!hasChoice())
const essentials = ref<HTMLButtonElement>()
let trigger: HTMLElement | null = null

async function reopenPreferences() {
  trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null
  visible.value = true
  await nextTick()
  essentials.value?.focus()
}

onMounted(() => window.addEventListener('syntwin:cookie-preferences', reopenPreferences))
onUnmounted(() => window.removeEventListener('syntwin:cookie-preferences', reopenPreferences))

function saveChoice(choice: 'all' | 'essential') {
  try {
    localStorage.setItem(storageKey, choice)
  } catch {
    // The choice still dismisses the notice if browser storage is disabled.
  }
  visible.value = false
  trigger?.focus()
  trigger = null
}
</script>

<template>
  <section v-if="visible" class="notice" aria-labelledby="syntwin-cookie-title">
    <div class="notice-inner">
      <div>
        <h2 id="syntwin-cookie-title">{{ 'Your cookie choices' }}</h2>
        <p>{{ 'SynTwin uses a session cookie to keep you signed in. No analytics cookies are currently used.' }}</p>
        <RouterLink to="/#cookies">{{ 'Read about cookies and browser storage' }}</RouterLink>
      </div>
      <div class="actions">
        <button ref="essentials" type="button" @click="saveChoice('essential')">{{ 'Essentials only' }}</button>
        <button type="button" class="accept" @click="saveChoice('all')">{{ 'Accept all' }}</button>
      </div>
    </div>
  </section>
</template>

<style scoped>
.notice{position:fixed;inset:auto 0 0;z-index:100;background:#fff;color:#172338;border-top:1px solid #dce4ed;box-shadow:0 -4px 18px #15253a12;padding:16px 24px;font:14px/1.55 system-ui,sans-serif}
.notice-inner{max-width:1160px;margin:auto;display:flex;align-items:center;justify-content:space-between;gap:16px}
.notice h2{font-size:16px;font-weight:700;margin:0}.notice p{margin:4px 0;color:#4d5f75}.notice a{color:#1c55b5;text-decoration:underline}
.actions{display:flex;gap:8px;flex-wrap:wrap;flex-shrink:0}.actions button{border:1px solid #8194ad;border-radius:6px;padding:8px 12px;font-weight:650;cursor:pointer}.actions .accept{color:white;background:#1c55b5;border-color:#1c55b5}
.notice :is(button,a):focus-visible{outline:3px solid #6186d0;outline-offset:3px}
@media(max-width:700px){.notice-inner{align-items:flex-start;flex-direction:column}}
</style>
