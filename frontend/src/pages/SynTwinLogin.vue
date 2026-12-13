<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import SynTwinBrand from '../components/SynTwinBrand.vue'
import { syntwinApi } from '../services/syntwinAuth'

type GoogleIdentity = {
  initialize(config: { client_id: string; callback: (result: { credential: string }) => void }): void
  renderButton(element: HTMLElement, options: { theme: string; size: string; locale: string }): void
}
const router = useRouter()
const route = useRoute()
const registering = ref(false)
const email = ref('')
const password = ref('')
const emailCode = ref('')
const emailInput = ref<HTMLInputElement>()
const deliveryConfigured = ref(false)
const sentEmail = ref('')
const registrationMessage = ref('')

function sendCode() {
  if (emailInput.value?.reportValidity()) void submit('register/send-code', { email: email.value })
}
const busy = ref(false)
const error = ref('')
const googleMessage = ref('')
const googleButton = ref<HTMLElement>()
const challenge = ref<HTMLElement>()
const token = ref('')
const securityMessage = ref('')
type Turnstile = {
  render(element: HTMLElement, options: Record<string, unknown>): string
  reset(id: string): void
  remove(id: string): void
}
const turnstile = () => (window as Window & { turnstile?: Turnstile }).turnstile
let widget: string | undefined
let scriptLoad: Promise<void> | undefined

async function setupTurnstile(sitekey: string) {
  if (!sitekey) {
    securityMessage.value = 'Security verification is not configured.'
    return
  }
  try {
    if (!turnstile()) {
      scriptLoad ??= new Promise<void>((resolve, reject) => {
        const script = document.createElement('script')
        script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
        script.onload = () => resolve()
        script.onerror = reject
        document.head.appendChild(script)
      })
      await scriptLoad
    }
    if (!challenge.value) return
    const api = turnstile()
    if (!api) throw new Error('Turnstile unavailable')
    widget = api.render(challenge.value, {
        sitekey, action: 'syntwin_auth', size: 'flexible', language: 'en',
        callback: (value: string) => { token.value = value; securityMessage.value = '' },
        'expired-callback': () => { token.value = ''; if (widget) api.reset(widget) },
        'error-callback': (code: string) => {
          token.value = ''
          securityMessage.value = code === '110200'
            ? 'Cloudflare does not allow this hostname. Open SynTwin on an authorized hostname.'
            : 'Cloudflare verification failed (' + code + '). Refresh to try again.'
        },
    })
  } catch {
    securityMessage.value = 'Security verification failed to load. Refresh to try again.'
  }
}

onUnmounted(() => { if (widget) turnstile()?.remove(widget); widget = undefined })

async function submit(path: string, data: object) {
  if (busy.value) return
  if (!token.value) {
    error.value = 'Complete the security verification first.'
    return
  }
  const turnstileToken = token.value
  token.value = ''
  busy.value = true
  error.value = ''
  try {
    await syntwinApi(path, { ...data, turnstileToken })
    if (path === 'register/send-code') {
      sentEmail.value = String((data as { email: string }).email)
      registrationMessage.value = 'Code sent. Check your inbox and spam folder.'
    } else {
      await router.replace(route.query.next === 'admin2223' ? '/admin2223' : '/syntwin/workspace')
    }
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : 'Sign-in failed.'
  } finally {
    busy.value = false
    if (widget) turnstile()?.reset(widget)
  }
}

onMounted(async () => {
  try {
    const { googleClientId, turnstileSiteKey, emailDeliveryConfigured } = await syntwinApi<{ googleClientId: string; turnstileSiteKey: string; emailDeliveryConfigured: boolean }>('config')
    deliveryConfigured.value = emailDeliveryConfigured
    void setupTurnstile(turnstileSiteKey)
    if (!googleClientId) {
      googleMessage.value = 'Google sign-in is not configured on this instance.'
      return
    }
    const google = () => (window as Window & { google?: { accounts: { id: GoogleIdentity } } }).google?.accounts.id
    if (!google()) {
      await new Promise<void>((resolve, reject) => {
        const script = document.createElement('script')
        script.src = 'https://accounts.google.com/gsi/client?hl=en'
        script.onload = () => resolve()
        script.onerror = reject
        document.head.appendChild(script)
      })
    }
    const identity = google()
    if (!identity) throw new Error('Google Identity unavailable')
    identity.initialize({ client_id: googleClientId, callback: ({ credential }) => void submit('google', { credential }) })
    if (googleButton.value) identity.renderButton(googleButton.value, { theme: 'outline', size: 'large', locale: 'en' })
  } catch {
    googleMessage.value = 'Google sign-in is currently unavailable.'
    if (!challenge.value?.childElementCount && !token.value) securityMessage.value = 'Security verification is unavailable. Refresh to try again.'
  }
})
</script>

<template>
  <div class="auth-shell">
    <header class="auth-header"><div class="auth-bar"><div class="auth-brand"><SynTwinBrand /><span>{{ 'Account portal' }}</span></div><RouterLink to="/">{{ 'Back to website' }} <span aria-hidden="true">↗</span></RouterLink></div></header>
    <main class="auth-main">
      <aside class="auth-intro" aria-labelledby="auth-intro-title">
        <p>{{ 'UTM Faculty of Computing' }}</p>
        <h2 id="auth-intro-title">Smart Classroom<br />Digital Twin</h2>
        <p>Find classroom availability, submit booking requests and track their progress in your student workspace.</p>
      </aside>
      <div class="auth-pane">
    <section class="auth-card rounded-xl border border-slate-200 bg-white p-7" aria-labelledby="login-title">
      <h1 id="login-title" class="mb-5 text-2xl font-semibold">{{ registering ? 'Create your SynTwin account' : 'Sign in to SynTwin' }}</h1>
      <form class="grid gap-4" @submit.prevent="submit(registering ? 'register' : 'login', registering ? { email, password, emailCode } : { email, password })">
        <label class="grid gap-1 text-sm font-medium">{{ 'Email' }}
          <input ref="emailInput" v-model="email" @input="sentEmail = ''; emailCode = ''; registrationMessage = ''" class="rounded-md border border-slate-300 p-2" type="email" autocomplete="username" maxlength="254" required />
        </label>
        <div v-if="registering" class="grid gap-2">
          <label class="grid gap-1 text-sm font-medium">{{ 'Email verification code' }}
            <input v-model="emailCode" class="rounded-md border border-slate-300 p-2" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}" required />
          </label>
          <button type="button" class="justify-self-start rounded-md border border-slate-300 px-3 py-2 text-sm font-medium text-blue-800 disabled:opacity-50" :disabled="!deliveryConfigured || !token || busy" @click="sendCode">{{ sentEmail === email ? 'Resend code' : 'Send verification code' }}</button>
          <p class="text-sm text-slate-600" role="status">{{ deliveryConfigured ? registrationMessage : 'Email verification is not available yet.' }}</p>
        </div>
        <label class="grid gap-1 text-sm font-medium">{{ 'Password' }}
          <input v-model="password" class="rounded-md border border-slate-300 p-2" type="password" :autocomplete="registering ? 'new-password' : 'current-password'" :minlength="registering ? 12 : undefined" maxlength="128" required />
          <small v-if="registering" class="text-slate-600">{{ 'Use at least 12 characters.' }}</small>
        </label>
        <div ref="challenge" aria-label="Cloudflare security verification"></div>
        <p v-if="securityMessage" class="text-sm text-slate-600" role="status">{{ (securityMessage) }}</p>
        <button type="submit" class="rounded-md bg-blue-700 p-2.5 font-medium text-white disabled:opacity-50" :disabled="busy || !token || (registering && (!deliveryConfigured || !sentEmail || sentEmail !== email))">{{ registering ? 'Create account' : 'Sign in' }}</button>
      </form>
      <p v-if="error" class="mt-3 text-sm text-red-700" role="alert">{{ (error) }}</p>
      <div class="my-5 border-t border-slate-200 pt-4">
        <div v-show="token && !busy" ref="googleButton"></div>
        <p v-if="googleMessage" class="text-sm text-slate-600">{{ googleMessage }}</p>
      </div>
      <button type="button" class="text-sm font-medium text-blue-700" @click="registering = !registering; password = ''; error = ''">{{ registering ? 'Already registered? Sign in' : 'New to SynTwin? Create an account' }}</button>
    </section>
      </div>
    </main>
    <footer class="auth-footer"><div class="auth-bar">
      <span>SynTwin</span>
      <nav aria-label="Footer"><RouterLink to="/#disclaimer">{{ 'Disclaimer' }}</RouterLink><RouterLink to="/#cookies">{{ 'Cookies' }}</RouterLink><a href="mailto:changqing.se@gmail.com">{{ 'Contact' }}</a></nav>
    </div></footer>
  </div>
</template>

<style scoped>
.auth-shell{min-height:100vh;display:flex;flex-direction:column;color:#172338;background:#f5f7fa;font-family:system-ui,sans-serif}
.auth-header,.auth-footer{background:#fff;border-bottom:1px solid #dfe5ed}
.auth-bar{max-width:1320px;margin:auto;min-height:66px;padding:12px clamp(20px,4vw,56px);display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap;font-size:14px}
.auth-brand,.auth-bar nav{display:flex;align-items:center;gap:20px}
.auth-brand>span{padding-left:18px;border-left:1px solid #dfe5ed;color:#526479}
.auth-bar a{color:#314661}.auth-bar a:hover{text-decoration:underline}
.auth-footer{color:#526479;border-top:1px solid #dfe5ed;border-bottom:0}
.auth-main{flex:1;display:grid;grid-template-columns:minmax(300px, 42%) minmax(0,1fr)}
.auth-intro{display:flex;flex-direction:column;justify-content:center;align-items:flex-start;padding:clamp(32px,6vw,96px);color:#fff;background:#12253c}
.auth-intro p:first-child{color:#b5c8e0;font-size:14px;margin-bottom:18px}
.auth-intro h2{font-size:clamp(31px,4vw,60px);font-weight:650;letter-spacing:-.045em;line-height:1.1;margin:0}
.auth-intro p:last-child{max-width:33ch;color:#cbd8e8;margin:20px 0 0;line-height:1.65}
.auth-pane{display:grid;place-items:center;padding:clamp(28px,5vw,72px) 20px}
.auth-card{width:min(100%,460px);border-radius:8px;box-shadow:0 2px 6px #243c600a}
@media(max-width:760px){.auth-main{grid-template-columns:1fr}.auth-intro{padding:26px 20px}.auth-intro h2 br{display:none}.auth-intro p:last-child{margin-top:12px;max-width:52ch}}
@media(max-width:400px){.auth-brand>span{display:none}}
</style>
