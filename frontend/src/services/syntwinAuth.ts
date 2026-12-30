import { shallowRef } from 'vue'

export type StudentProfile = { nickname: string; studentId: string; faculty: string; avatar: string; tagline: string; bio: string }
export type Account = {
  id: number
  email: string
  ready: boolean
  canReview: boolean
  profile: StudentProfile | null
  agreement: { signer: string; acceptedAt: string } | null
  agreementVersion: string
}
export const syntwinAccount = shallowRef<Account | null>(null)

export async function syntwinApi<T>(path: string, body?: object): Promise<T> {
  const response = await fetch('/syntwin-api/' + path, body ? {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  } : { cache: 'no-store' })
  const data = await response.json().catch(() => null)
  if (!response.ok || data === null) {
    const fallback = response.status >= 500 || data === null
      ? 'SynTwin is temporarily unavailable. Please try again.'
      : 'Please check your details and try again.'
    throw new Error(typeof data?.detail === 'string' ? data.detail : fallback)
  }
  return data as T
}

export async function loadSynTwinAccount() {
  syntwinAccount.value = await syntwinApi<Account>('me')
}
