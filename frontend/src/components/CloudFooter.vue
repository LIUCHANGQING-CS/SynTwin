<script setup lang="ts">
import { t } from "../services/i18n"
import CloudBrand from './CloudBrand.vue'
import { openCookiePreferences } from '../services/cookieConsent'
</script>
<template><footer class="cloud-footer"><div class="footer-main"><div><CloudBrand /><p>{{t("云服务器购买与管理。")}}</p><span class="footer-tag">SYNORA CLOUD</span></div><div><b>{{t("产品与服务")}}</b><RouterLink to="/products">{{t("云服务器")}}</RouterLink><RouterLink to="/pricing">{{t("实例规格与定价")}}</RouterLink><RouterLink to="/console/instances">{{t("资源管理")}}</RouterLink></div><div><b>{{t("构建与支持")}}</b><RouterLink to="/resources">{{t("快速入门")}}</RouterLink><RouterLink to="/resources#api">{{t("API 文档")}}</RouterLink><RouterLink to="/console/support">{{t("支持中心")}}</RouterLink></div><div><b>{{t("我的云")}}</b><RouterLink to="/register">{{t("创建账号")}}</RouterLink><RouterLink to="/console/orders">{{t("订单中心")}}</RouterLink><RouterLink to="/console/activity">{{t("操作审计")}}</RouterLink></div></div><div class="footer-bottom"><span>© {{t(new Date().getFullYear())}} Synora Cloud</span><span>{{t("人民币计费 · 服务地域及销售渠道待配置")}}</span><button @click="openCookiePreferences">{{t("Cookie 首选项")}}</button></div></footer></template>
