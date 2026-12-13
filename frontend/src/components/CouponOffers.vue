<script setup lang="ts">
import { t } from "../services/i18n"
import { onMounted, ref } from 'vue'
import { ArrowUpRight, Tag, Copy, Check } from 'lucide-vue-next'
import { cloudApi, money, date, getApiError } from '../services/cloud'
defineProps<{compact?:boolean}>()
const items=ref<any[]>([]),error=ref(''),copied=ref(''),loaded=ref(false)
const kinds:Record<string,string>={fixed_once:'首付立减',percent_once:'首付折扣',percent_recurring:'持续续费折扣'}
async function load(){error.value='';try{items.value=(await cloudApi.get('/activities')).data;loaded.value=true}catch(e){error.value=getApiError(e,'活动暂时无法加载')}}
async function copy(code:string){try{await navigator.clipboard.writeText(code);copied.value=code;setTimeout(()=>copied.value='',2000)}catch{error.value='复制失败，请手动复制优惠码。'}}
onMounted(load)
</script>
<template><section :class="['activity-center',{'cloud-container':true,'section-space':!compact}]"><div class="activity-heading"><div><div class="eyebrow">OFFERS & EVENTS</div><h2>{{t("优惠码活动")}}</h2><p>{{t("查看优惠码、有效期和使用规则。")}}</p></div><RouterLink v-if="compact" to="/activities" class="text-link">{{t("全部活动")}} <ArrowUpRight :size="16" /></RouterLink></div><p v-if="error" class="cloud-error" role="alert">{{t(error)}} <button class="text-link" @click="load">{{t("重试")}}</button></p><div v-if="items.length" class="offer-grid"><article v-for="c in compact?items.slice(0,3):items" :key="c.id" class="offer-card"><div class="offer-kind"><Tag :size="15" />{{t(kinds[c.kind])}}</div><h3>{{c.title}}</h3><strong>{{t(c.kind==='fixed_once'?`减 ${money(c.value,'CNY')}`:`${c.value/1000} 折`)}}</strong><p>{{t(c.kind==='percent_recurring'?'首付及续费均享折扣，优惠码到期或被删除后恢复原价。':'仅限新购订单首次付款使用，续费恢复原价。')}}</p><p>{{t(c.plan_ids.length?'适用于指定套餐':'适用于全部套餐')}} {{t("· 每个账户限新购使用一次")}}</p><small>{{t("有效至")}} {{t(date(c.expires_at))}}</small><button class="offer-code" @click="copy(c.code)"><code>{{c.code}}</code><Check v-if="copied===c.code" :size="15" /><Copy v-else :size="15" /></button><RouterLink :to="{path:'/console/create',query:{coupon:c.code,plan:c.plan_ids[0]||undefined}}" class="text-link">{{t("使用优惠选购")}} <ArrowUpRight :size="15" /></RouterLink></article></div><div v-else-if="loaded&&!error" class="offer-empty"><Tag :size="24" /><div><h3>{{t("新的活动正在准备中")}}</h3><p>{{t("已持有优惠码？可在创建服务器订单时输入并核对优惠金额。")}}</p></div><RouterLink to="/pricing" class="text-link">{{t("查看常规套餐")}} <ArrowUpRight :size="15" /></RouterLink></div></section></template>
