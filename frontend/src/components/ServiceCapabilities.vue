<script setup lang="ts">
import { t } from '../services/i18n'
import type { Catalog } from '../services/cloud'
defineProps<{network?:Catalog['network']}>()
</script>
<template><section v-if="network" class="console-panel service-capabilities"><h2>{{t('网络与产品类型')}}</h2><p>{{t('上行带宽')}} {{network.upload_mbps}} Mbps · {{t('下行带宽')}} {{network.download_mbps}} Mbps</p><p v-if="!network.bandwidth_available" class="cloud-error">{{t('独立上下行限速控制器尚未配置，暂不能开通此带宽套餐')}}</p><ul><li v-for="mode in network.modes" :key="mode.id"><strong>{{t(mode.name)}}</strong><span>{{t(mode.available?'可用':'待配置')}}</span><small v-if="mode.reason">{{t(mode.reason)}}</small></li></ul></section></template>
<style scoped>
.service-capabilities{padding:20px;margin-bottom:20px}.service-capabilities h2{font-size:15px}.service-capabilities p{font-size:12px;margin:12px 0;color:var(--cloud-muted)}.service-capabilities ul{padding:0;list-style:none}.service-capabilities li{display:flex;align-items:center;flex-wrap:wrap;gap:12px;padding:10px 0;border-top:1px solid var(--cloud-line);font-size:12px}.service-capabilities strong{font-weight:500}.service-capabilities span,.service-capabilities small{color:var(--cloud-muted)}
</style>
