export interface CookiePreferences {
  necessary: true
  analytics: boolean
  updatedAt: string
}

const CONSENT_COOKIE = 'synora_cookie_consent'
const CONSENT_MAX_AGE = 60 * 60 * 24 * 180
const OPEN_SETTINGS_EVENT = 'synora:open-cookie-preferences'

export function readCookiePreferences(): CookiePreferences | null {
  const entry = document.cookie
    .split('; ')
    .find((cookie) => cookie.startsWith(`${CONSENT_COOKIE}=`))
  if (!entry) return null

  try {
    const preferences = JSON.parse(decodeURIComponent(entry.slice(CONSENT_COOKIE.length + 1))) as Partial<CookiePreferences>
    if (preferences.necessary !== true || typeof preferences.analytics !== 'boolean') return null
    return {
      necessary: true,
      analytics: preferences.analytics,
      updatedAt: typeof preferences.updatedAt === 'string' ? preferences.updatedAt : '',
    }
  } catch {
    return null
  }
}

export function saveCookiePreferences(analytics: boolean): void {
  const value = encodeURIComponent(JSON.stringify({
    necessary: true,
    analytics,
    updatedAt: new Date().toISOString(),
  } satisfies CookiePreferences))
  const secure = window.location.protocol === 'https:' ? '; Secure' : ''
  document.cookie = `${CONSENT_COOKIE}=${value}; Path=/; Max-Age=${CONSENT_MAX_AGE}; SameSite=Lax${secure}`
}

export function openCookiePreferences(): void {
  window.dispatchEvent(new Event(OPEN_SETTINGS_EVENT))
}

export const cookiePreferencesEvent = OPEN_SETTINGS_EVENT
