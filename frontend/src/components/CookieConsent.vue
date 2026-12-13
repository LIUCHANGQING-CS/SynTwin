<template>
  <div class="cookie-consent" :class="{ 'cookie-dark': darkSurface }">
  <section
    v-if="showBanner && !showSettings"
    class="fixed inset-x-0 bottom-0 z-[100] border-t border-gray-200 bg-white/95 p-4 shadow-[0_-8px_30px_rgba(15,23,42,0.12)] backdrop-blur sm:p-6"
    :aria-label="t('Cookie 首选项')"
  >
    <div class="mx-auto flex max-w-6xl flex-col gap-4 md:flex-row md:items-center md:justify-between">
      <div class="max-w-3xl">
        <h2 class="text-base font-semibold text-gray-900">{{t("Cookie 首选项")}}</h2>
        <p class="mt-1 text-sm leading-6 text-gray-600">
          {{t("必要 Cookie 用于保存你的隐私选择。登录会话保存在当前浏览器标签页中；当前未启用统计脚本。")}}
        </p>
      </div>
      <div class="flex shrink-0 flex-wrap gap-2">
        <button type="button" class="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50" @click="openSettings">
          {{t("设置偏好")}}
        </button>
        <button type="button" class="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50" @click="rejectOptional">
          {{t("仅必要 Cookie")}}
        </button>
        <button type="button" class="rounded-lg bg-[#0051c3] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0043a5]" @click="acceptAll">
          {{t("全部同意")}}
        </button>
      </div>
    </div>
  </section>

  <div v-if="showSettings" class="fixed inset-0 z-[110] flex items-center justify-center bg-gray-950/50 p-4" @click.self="closeSettings">
    <section class="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl" role="dialog" aria-modal="true" aria-labelledby="cookie-settings-title">
      <div class="flex items-start justify-between gap-4">
        <div>
          <h2 id="cookie-settings-title" class="text-lg font-semibold text-gray-900">{{t("Cookie 设置")}}</h2>
          <p class="mt-2 text-sm leading-6 text-gray-600">{{t("选择允许使用的 Cookie 类型。你之后可以通过页面底部的“Cookie 首选项”随时更改。")}}</p>
        </div>
        <button type="button" class="rounded-md p-1 text-gray-500 hover:bg-gray-100 hover:text-gray-900" :aria-label="t('关闭')" @click="closeSettings">✕</button>
      </div>

      <div class="mt-6 space-y-4">
        <div class="rounded-xl border border-gray-200 p-4">
          <div class="flex items-center justify-between gap-4">
            <div>
              <h3 class="text-sm font-semibold text-gray-900">{{t("必要 Cookie")}}</h3>
              <p class="mt-1 text-xs leading-5 text-gray-500">{{t("用于保存你的 Cookie 选择，始终启用。")}}</p>
            </div>
            <span class="shrink-0 text-xs font-semibold text-emerald-700">{{t("始终开启")}}</span>
          </div>
        </div>

        <label class="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-gray-200 p-4">
          <span>
            <span class="block text-sm font-semibold text-gray-900">{{t("统计 Cookie")}}</span>
            <span class="mt-1 block text-xs leading-5 text-gray-500">{{t("允许收集匿名使用情况，帮助改进网站。当前未接入统计服务。")}}</span>
          </span>
          <input v-model="analytics" type="checkbox" class="h-5 w-5 accent-[#0051c3]" />
        </label>
      </div>

      <div class="mt-6 flex flex-col-reverse justify-end gap-2 sm:flex-row">
        <button type="button" class="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50" @click="rejectOptional">
          {{t("拒绝可选 Cookie")}}
        </button>
        <button type="button" class="rounded-lg bg-[#0051c3] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0043a5]" @click="savePreferences">
          {{t("保存我的选择")}}
        </button>
      </div>
    </section>
  </div>
  </div>
</template>

<script setup lang="ts">
import { t } from "../services/i18n"
import { theme } from "../services/preferences"
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { cookiePreferencesEvent, readCookiePreferences, saveCookiePreferences } from '../services/cookieConsent'

const darkSurface = computed(() => theme.value === 'dark')
const showBanner = ref(false)
const showSettings = ref(false)
const analytics = ref(false)

function openSettings() {
  analytics.value = readCookiePreferences()?.analytics ?? false
  showSettings.value = true
}

function closeSettings() {
  showSettings.value = false
  showBanner.value = !readCookiePreferences()
}

function savePreferences() {
  saveCookiePreferences(analytics.value)
  showSettings.value = false
  showBanner.value = false
}

function rejectOptional() {
  analytics.value = false
  savePreferences()
}

function acceptAll() {
  analytics.value = true
  savePreferences()
}

onMounted(() => {
  showBanner.value = !readCookiePreferences()
  window.addEventListener(cookiePreferencesEvent, openSettings)
})

onBeforeUnmount(() => window.removeEventListener(cookiePreferencesEvent, openSettings))
</script>

<style scoped>
.cookie-dark { color-scheme: dark; }
.cookie-dark > section { background: rgb(17 17 17 / 97%); border-color: var(--ui-border-303030,#303030); box-shadow: 0 -8px 30px rgb(0 0 0 / 20%); }
.cookie-dark [role="dialog"] { background: var(--ui-bg-181818,#181818) !important; border: 1px solid var(--ui-border-333,#333); }
.cookie-dark .text-gray-900 { color: var(--ui-text-f5f5f5,#f5f5f5); }
.cookie-dark .text-gray-600 { color: var(--ui-text-aaa,#aaa); }
.cookie-dark .text-gray-500 { color: var(--ui-text-999,#999); }
.cookie-dark .text-gray-700 { color: var(--ui-text-ddd,#ddd); }
.cookie-dark .border-gray-300, .cookie-dark .border-gray-200 { border-color: var(--ui-border-3a3a3a,#3a3a3a) !important; }
.cookie-dark button.border:hover, .cookie-dark button[aria-label="关闭"]:hover { background: var(--ui-bg-292929,#292929); color: var(--ui-text-fff,#fff); }
.cookie-dark .text-emerald-700 { color: var(--ui-text-6ee7b7,#6ee7b7); }
.cookie-consent button { transition: background-color 150ms, border-color 150ms; }
</style>
