import axios from 'axios'
export function getApiError(error: unknown, fallback = '请求失败，请稍后重试。'): string {
  if (axios.isAxiosError(error)) {
    const detail = error.response?.data?.detail
    if (typeof detail === 'string') return detail
    if (Array.isArray(detail)) return detail.map(item => `${item.loc?.slice(1).join('.') || '输入'}: ${item.msg || '格式不正确'}`).join('；')
    if (error.code === 'ECONNABORTED') return '服务器响应超时，请稍后重试。'
    if (!error.response) return '暂时无法连接云平台 API，请稍后重试。'
  }
  return fallback
}
