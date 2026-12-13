<script setup lang="ts">
import { t } from "../services/i18n"
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ArrowLeft, ArrowRight, Mail, Smartphone, ShieldCheck } from 'lucide-vue-next'
import DisplayPreferences from '../components/DisplayPreferences.vue'
import CloudBrand from '../components/CloudBrand.vue'
import { cloudApi, CLOUD_TOKEN_KEY, getApiError } from '../services/cloud'
const route=useRoute(),router=useRouter()
const registering=computed(()=>route.path==='/register')
const channel=ref<'phone'|'email'>('phone'),identifier=ref(''),password=ref(''),name=ref(''),code=ref(''),challenge=ref('')
const busy=ref(false),sending=ref(false),error=ref(''),notice=ref(''),remaining=ref(0)
const capabilities=ref({phone_available:false,email_available:false,development:false})
const deliveryReady=computed(()=>channel.value==='phone'?capabilities.value.phone_available:capabilities.value.email_available)
const identifierLabel=computed(()=>registering.value?(channel.value==='phone'?'手机号码':'邮箱地址'):'手机号或邮箱')
let timer:ReturnType<typeof setInterval>|undefined
watch(identifier,()=>{challenge.value='';code.value='';notice.value=''})
watch(channel,()=>{identifier.value='';error.value='';notice.value=''})
watch(registering,()=>{error.value='';notice.value='';code.value='';challenge.value=''})
onMounted(async()=>{try{capabilities.value=(await cloudApi.get('/auth/capabilities')).data}catch{};timer=setInterval(()=>{if(remaining.value>0)remaining.value--},1000)})
onUnmounted(()=>{if(timer)clearInterval(timer)})
async function sendCode(){
  if(sending.value||remaining.value||!identifier.value)return
  const target=identifier.value;const targetChannel=channel.value
  sending.value=true;error.value='';notice.value=''
  try{const {data}=await cloudApi.post('/auth/contact-code',{identifier:target});if(identifier.value!==target||channel.value!==targetChannel)return;challenge.value=data.challenge_id;remaining.value=data.retry_after;notice.value=data.development_code?`仅本地开发验证码：${data.development_code}`:'验证码已发送，请检查短信或邮箱。'}catch(e){error.value=getApiError(e)}finally{sending.value=false}
}
async function submit(){
  if(busy.value)return
  error.value='';busy.value=true
  try{
    const {data}=await cloudApi.post(registering.value?'/auth/register':'/auth/login',{identifier:identifier.value,password:password.value,...(registering.value?{name:name.value,code:code.value,challenge_id:challenge.value}:{})})
    sessionStorage.setItem(CLOUD_TOKEN_KEY,data.access_token)
    const next=typeof route.query.redirect==='string'&&route.query.redirect.startsWith('/console/')?route.query.redirect:'/console/instances'
    await router.push(registering.value?'/console/account':next)
  }catch(e){error.value=getApiError(e,'暂时无法登录，请稍后重试。')}finally{busy.value=false}
}
</script>
<template><div class="cloud-auth"><aside class="auth-story"><CloudBrand /><div><div class="eyebrow">SYNORA CLOUD</div><h1>{{t("Synora 云服务器")}}</h1><p>{{t("手机号或邮箱，随你选择。")}}<br>{{t("注册后进入个人门户，验证信息可稍后完成。")}}</p><div class="auth-security-note"><ShieldCheck :size="18" /><span>{{t("支付宝实人认证 · 人脸信息由支付宝处理")}}</span></div></div><span>SYNORA CLOUD</span><i class="auth-circle"></i></aside><main class="auth-form-wrap"><div class="auth-preferences"><DisplayPreferences /></div><form class="auth-form" @submit.prevent="submit"><div class="eyebrow">WELCOME TO SYNORA CLOUD</div><h2>{{t(registering?'创建你的云账号':'欢迎回来')}}</h2><p>{{t(registering?'验证手机号或邮箱，开始使用 Synora Cloud。':'使用已注册的手机号或邮箱登录控制台。')}}</p><div v-if="registering" class="auth-methods" :aria-label="t('注册方式')"><button type="button" :class="{active:channel==='phone'}" @click="channel='phone'"><Smartphone :size="16" />{{t("手机号注册")}}</button><button type="button" :class="{active:channel==='email'}" @click="channel='email'"><Mail :size="16" />{{t("邮箱注册")}}</button></div><div v-if="error" role="alert" class="cloud-error">{{t(error)}}</div><div v-if="notice" class="cloud-success" role="status">{{t(notice)}}</div><label v-if="registering">{{t("姓名或团队名称")}}<input v-model="name" autocomplete="name" required maxlength="80" :placeholder="t('如何称呼你')" /></label><label>{{t(identifierLabel)}}<input v-model="identifier" :type="registering&&channel==='email'?'email':'text'" :inputmode="registering&&channel==='phone'?'tel':'text'" :autocomplete="registering?(channel==='phone'?'tel':'email'):'username'" required maxlength="254" :placeholder="t(registering?(channel==='phone'?'中国大陆手机号（+86）':'you@example.com'):'请输入手机号或邮箱')" /></label><label v-if="registering">{{t("验证码")}}<div class="code-input-row"><input v-model="code" inputmode="numeric" autocomplete="one-time-code" required pattern="[0-9]{6}" maxlength="6" :placeholder="t('6 位验证码')" /><button type="button" class="cloud-btn" :disabled="sending||remaining>0||!identifier||!deliveryReady" @click="sendCode">{{t(sending?'发送中…':remaining>0?`${remaining} 秒后重发`:'获取验证码')}}</button></div><p v-if="!deliveryReady" class="field-help">{{t(channel==='phone'?'短信':'邮件')}}{{t("服务待配置，暂不能发送验证码。")}}</p></label><label>{{t("密码")}}<input v-model="password" type="password" :autocomplete="registering?'new-password':'current-password'" minlength="12" maxlength="128" required :placeholder="t('至少 12 位，建议使用独立密码')" /></label><p v-if="registering" class="field-help">{{t("注册不要求实名认证。进入个人门户后，可选择手机验证和实名认证；开通服务前需完成这两项验证。")}}</p><button class="cloud-btn primary full" :disabled="busy||(registering&&!challenge)">{{t(busy?'请稍候…':registering?'创建账号并进入门户':'登录控制台')}}<ArrowRight :size="16" /></button><div class="auth-switch">{{t(registering?'已经有账号？':'还没有账号？')}} <RouterLink :to="{path:registering?'/login':'/register',query:route.query}">{{t(registering?'前往登录':'创建云账号')}}</RouterLink></div><RouterLink to="/" class="auth-back"><ArrowLeft :size="14" />{{t("返回 Synora Cloud")}}</RouterLink></form></main></div></template>
