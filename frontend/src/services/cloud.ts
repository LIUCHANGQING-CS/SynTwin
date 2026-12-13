import axios from 'axios'
import { t,uiLocale } from './i18n'
import { language } from './preferences'
import { getApiError as baseApiError } from './api'
export const CLOUD_TOKEN_KEY = 'synora_cloud_token'
export const cloudApi = axios.create({ baseURL: (import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000').replace(/\/$/, '') + '/cloud', timeout: 15000 })
cloudApi.interceptors.request.use(config => {
  const token = sessionStorage.getItem(CLOUD_TOKEN_KEY)
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})
export function getApiError(error:any,fallback?:string){const raw=baseApiError(error,fallback);const translated=t(raw);const message=language.value==='en'&&/[\u3400-\u9fff]/.test(translated)?'Request failed. Check your details and try again.':translated;const id=error?.response?.headers?.['x-request-id']||error?.response?.data?.request_id;return error?.response?.status>=500&&typeof id==='string'&&/^[a-f0-9]{32}$/.test(id)?`${message} ${t('请求编号')}: ${id}`:message}
export interface Plan { id: string; name: string; family: string; vcpus: number; memory_gib: number; disk_gib: number; monthly_cents: number }
export interface Catalog { network?:{upload_mbps:number;download_mbps:number;bandwidth_available:boolean;mode:string;modes:{id:string;name:string;available:boolean;reason?:string}[]}; plans: Plan[]; images: {id: string; name: string}[]; regions: {id: string; name: string; available: boolean}[]; currency: string; sales_enabled: boolean; placeholder: boolean; payment_method: string; notice: string }
export const placeholderCatalog: Catalog = {
  plans: [
    {id:'general-2', name:'通用型 S2', family:'通用型', vcpus:2, memory_gib:4, disk_gib:40, monthly_cents:3900},
    {id:'general-4', name:'通用型 S4', family:'通用型', vcpus:4, memory_gib:8, disk_gib:80, monthly_cents:7900},
    {id:'compute-8', name:'计算型 C8', family:'计算型', vcpus:8, memory_gib:16, disk_gib:160, monthly_cents:15900},
    {id:'memory-8', name:'内存型 M8', family:'内存型', vcpus:8, memory_gib:32, disk_gib:200, monthly_cents:25900},
  ], images:[{id:'ubuntu-2404',name:'Ubuntu 24.04 LTS'},{id:'debian-12',name:'Debian 12'}],
  regions:[{id:'region-placeholder',name:'地域待配置',available:false}], currency:'CNY', sales_enabled:false, placeholder:true,
  payment_method:'支付渠道待配置', notice:'示例价格与地域仅用于配置预览，尚未开放销售。',
}
export const money = (cents: number, currency = 'CNY') => `${currency === 'CNY' ? '¥' : currency === 'XXX' ? '¤' : currency + ' '}${(cents/100).toFixed(2)}`
export const statusLabel: Record<string,string> = {awaiting_payment:'待支付',cancelled:'已取消',payment_expired:'支付已超时',provisioning:'开通中',active:'服务中',queued:'排队中',running:'运行中',stopped:'已关机',pending:'操作中',completed:'已完成',waiting:'执行中',dispatching:'执行中',needs_review:'需人工核查',expired:'已到期',expiring:'到期停机中',deleting:'回收中',deleted:'已删除',unverified:'未实名认证',verified:'实名认证通过',verification_required:'等待账号验证'}
export const date = (value: string | null) => value ? new Date(value).toLocaleString(uiLocale(), {hour12:false}) : '—'

export interface CloudInstance {
  id:string; name:string; status:string; created_at:string; expires_at:string|null
  lifecycle?:{stage:string;restore_until:string|null;delete_at:string|null;can_renew:boolean;overdue_fee_cents?:number|null}
  labels?:Record<string,string>;notes?:string;metadata_version?:number
  specification:{network?:{mode:string;upload_mbps:number;download_mbps:number};plan_name:string;plan_id:string;region_id:string;image_name:string;vcpus:number;memory_gib:number;disk_gib:number}
  billing:{amount_cents:number;currency:string;period_days:number;auto_renew:boolean;renewal_quote?:{amount_cents:number;discount_cents:number;coupon_code:string|null}}|null
}
export interface RuntimeMetrics {
  power_state:string;uptime_seconds:number|null;cpu_usage_percent:number|null
  memory_used_bytes:number|null;memory_total_bytes:number|null;disk_total_bytes:number|null
  network_received_bytes:number|null;network_sent_bytes:number|null
}
export interface InstanceDetails extends CloudInstance {
  runtime:{connection:string;checked_at:string;metrics:RuntimeMetrics|null;hardware:{cpu_model:string|null;cores:number|null;sockets:number|null;memory_mib:number|null}|null;addresses:{address:string;version:number;scope:string}[];agent_available:boolean|null}
  recent_jobs:{id:string;action:string;status:string;created_at:string}[]
}
