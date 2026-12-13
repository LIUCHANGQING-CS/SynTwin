<script setup lang="ts">
import { t } from "../services/i18n"
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import QRCode from 'qrcode'
import { ArrowRight, ExternalLink, RefreshCw, ScanFace, ShieldCheck, LockKeyhole, Check, Clock3 } from 'lucide-vue-next'
import { cloudApi, getApiError, date } from '../services/cloud'
const emit=defineEmits<{verified:[]}>()
const route=useRoute()
interface Attempt{id:string;status:string;masked_name:string;masked_document:string;authorization_url:string|null;expires_at:string;verified_at:string|null}
const identity=ref<any>(null),attempt=ref<Attempt|null>(null),qr=ref(''),loading=ref(false),busy=ref(false),error=ref('')
const legalName=ref(''),documentNo=ref(''),consent=ref(false)
const state=computed(()=>identity.value?.status||'unverified')
const names:Record<string,string>={unverified:'未实名认证',initializing:'正在发起认证',pending:'等待支付宝扫脸',verified:'实名认证已通过',expired:'认证链接已过期',needs_review:'认证初始化待核查'}
const active=computed(()=>['pending','initializing','needs_review'].includes(state.value))
const next=computed(()=>typeof route.query.next==='string'&&route.query.next.startsWith('/console/')&&!route.query.next.startsWith('/console/identity')?route.query.next:'/console/account')
async function setAttempt(value:Attempt){attempt.value=value;qr.value=value.authorization_url?await QRCode.toDataURL(value.authorization_url,{width:280,margin:2,errorCorrectionLevel:'M'}):''}
async function load(){
  loading.value=true
  try{
    identity.value=(await cloudApi.get('/identity/status')).data
    if(identity.value.attempt){const r=await cloudApi.get(`/identity/attempts/${identity.value.attempt.id}`);await setAttempt(r.data)}
  }catch(e){error.value=getApiError(e)}finally{loading.value=false}
}
async function begin(){
  if(busy.value||!consent.value)return
  busy.value=true;error.value=''
  try{const {data}=await cloudApi.post('/identity/attempts',{legal_name:legalName.value.trim(),document_no:documentNo.value.trim().toUpperCase(),consent:true,consent_version:'alipay-face-v1'});legalName.value='';documentNo.value='';consent.value=false;identity.value={...identity.value,status:data.status};await setAttempt(data)}catch(e){error.value=getApiError(e)}finally{busy.value=false}
}
async function refresh(silent=false){
  if(busy.value||!attempt.value||attempt.value.status!=='pending')return
  busy.value=true;if(!silent)error.value=''
  try{const {data}=await cloudApi.post(`/identity/attempts/${attempt.value.id}/refresh`);attempt.value={...attempt.value,...data};identity.value={...identity.value,status:data.status,verified_at:data.verified_at};if(data.status==='verified'){qr.value='';emit('verified')}if(data.status==='expired')qr.value=''}catch(e){if(!silent)error.value=getApiError(e)}finally{busy.value=false}
}
let timer:ReturnType<typeof setInterval>|undefined
onMounted(async()=>{await load();if(route.query.attempt&&attempt.value?.status==='pending')await refresh();timer=setInterval(()=>{if(!document.hidden&&state.value==='pending')refresh(true)},10000)})
onUnmounted(()=>{if(timer)clearInterval(timer)})
</script>
<template><div class="identity-layout"><section class="console-panel identity-main"><div class="console-panel-header"><h2>{{t("个人实名认证")}}</h2><span>ALIPAY FACE VERIFICATION</span></div><div v-if="loading" class="identity-content"><p class="muted">{{t("正在读取认证状态…")}}</p></div><div v-else class="identity-content"><div class="identity-status" :class="{verified:state==='verified'}"><div class="identity-state-icon"><Check v-if="state==='verified'" :size="25" /><ScanFace v-else :size="25" /></div><div><h3>{{t(names[state]||'未实名认证')}}</h3><p>{{t(state==='verified'?'认证结果已保存，可返回个人门户查看服务开通条件。':active?'请使用本人支付宝继续认证，结果由服务器向支付宝核验。':'使用本人身份信息，前往支付宝完成身份核验与人脸验证。')}}</p></div></div><div v-if="error" class="cloud-error" role="alert">{{t(error)}}</div>
<template v-if="state==='verified'"><dl class="identity-details"><div><dt>{{t("认证方式")}}</dt><dd>{{t("支付宝扫脸认证")}}</dd></div><div v-if="attempt"><dt>{{t("姓名")}}</dt><dd>{{t(attempt.masked_name)}}</dd></div><div v-if="attempt"><dt>{{t("证件号码")}}</dt><dd>{{t(attempt.masked_document)}}</dd></div><div><dt>{{t("认证时间")}}</dt><dd>{{t(date(identity?.verified_at))}}</dd></div></dl><RouterLink :to="next" class="cloud-btn primary">{{t("返回个人门户")}} <ArrowRight :size="16" /></RouterLink></template>
<template v-else-if="state==='pending'&&attempt"><div class="identity-scan"><div class="identity-qr"><img v-if="qr" :src="qr" :alt="t('支付宝实名认证二维码')" /><ScanFace v-else :size="60" /></div><div><span class="alipay-brand">{{t("支")}} <b>{{t("支付宝实名认证")}}</b></span><h3>{{t("打开支付宝，扫一扫。")}}</h3><p>{{t("在支付宝内确认身份并完成扫脸。")}}<br>{{t("本页面会自动更新结果，也可手动刷新。")}}</p><a v-if="attempt.authorization_url" :href="attempt.authorization_url" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer" class="cloud-btn primary">{{t("手机上打开认证")}} <ExternalLink :size="14" /></a><button type="button" class="identity-refresh" @click="refresh()" :disabled="busy"><RefreshCw :size="14" />{{t(busy?'正在核验…':'我已完成，刷新结果')}}</button></div></div><p class="field-help">{{t("本次认证：")}}{{t(attempt.masked_name)}} · {{t(attempt.masked_document)}}<br>{{t("有效期至")}} {{t(date(attempt.expires_at))}}{{t("。未完成或未通过时不会标记为已认证。")}}</p></template>
<template v-else-if="active"><div class="identity-wait"><Clock3 :size="32" /><p>{{t("认证请求正在处理或需要运营核查，请保留认证编号。为避免重复发起，请等待状态确认或链接过期后再试。")}}</p><code>{{t(attempt?.id)}}</code><button class="cloud-btn" @click="load()" :disabled="loading">{{t("重新读取状态")}}</button></div></template>
<form v-else @submit.prevent="begin" class="identity-form"><div v-if="!identity?.enabled" class="notice"><span>{{t("待配置")}}</span>{{t("支付宝实名认证暂未开放，请稍后再试。请勿向非官方渠道发送身份证或人脸照片。")}}</div><label>{{t("真实姓名")}}<input v-model="legalName" required minlength="2" maxlength="60" autocomplete="off" :placeholder="t('与本人身份证一致的姓名')" :disabled="!identity?.enabled" /></label><label>{{t("身份证号码")}}<input v-model="documentNo" required pattern="[1-9][0-9]{16}[0-9Xx]" maxlength="18" autocomplete="off" :placeholder="t('18 位中国大陆居民身份证号码')" :disabled="!identity?.enabled" /></label><label class="form-checkbox identity-consent"><input v-model="consent" type="checkbox" required :disabled="!identity?.enabled" /><span>{{t("我同意将本次填写的姓名、身份证号码提供给支付宝，用于本人身份核验与人脸验证。扫脸由支付宝处理；Synora Cloud 不采集人脸照片，仅保存脱敏身份信息、认证记录和结果。此授权仅用于本次实名认证。")}}</span></label><button class="cloud-btn primary" :disabled="busy||!identity?.enabled||!consent">{{t(busy?'正在创建认证…':'前往支付宝扫脸认证')}}<ArrowRight :size="16" /></button></form></div></section><aside class="identity-guide"><div class="product-symbol"><ShieldCheck /></div><h3>{{t("实名认证")}}</h3><p>{{t("注册账号后，实名认证与登录凭据分开管理。")}}</p><ol><li><span>01</span><div><b>{{t("填写本人信息")}}</b><p>{{t("核对姓名与身份证号码。")}}</p></div></li><li><span>02</span><div><b>{{t("支付宝扫码扫脸")}}</b><p>{{t("在支付宝官方页面完成验证。")}}</p></div></li><li><span>03</span><div><b>{{t("获取认证结果")}}</b><p>{{t("服务器查证通过后更新状态。")}}</p></div></li></ol><div class="identity-privacy"><LockKeyhole :size="17" /><p>{{t("无需上传身份证照片或人脸照片到本站。认证二维码请勿转发给他人。")}}</p></div><RouterLink to="/console/support" class="text-link">{{t("认证遇到问题？联系支持 ↗")}}</RouterLink></aside></div></template>
