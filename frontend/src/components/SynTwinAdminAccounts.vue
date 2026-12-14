<script setup lang="ts">
import { Ban, CheckCircle2, ChevronLeft, ChevronRight, Search, ShieldCheck, UserRound, X } from 'lucide-vue-next'
import { computed, onMounted, ref } from 'vue'
import { syntwinApi } from '../services/syntwinAuth'

type DirectoryAccount = {
  id: number
  email: string
  nickname: string | null
  passwordLogin: boolean
  googleLogin: boolean
  protected: boolean
  banned: boolean
  revision: number
}
type AuditEvent = { id: number; action: string; actorEmail: string; reason: string; createdAt: string }
type AccountDetail = DirectoryAccount & { events: AuditEvent[] }
type DirectoryPage = { items: DirectoryAccount[]; total: number; pageSize: number }

const props = defineProps<{ dark: boolean }>()
const directory = ref<DirectoryPage | null>(null)
const search = ref('')
const appliedSearch = ref('')
const status = ref('all')
const page = ref(1)
const loading = ref(false)
const listError = ref('')
const notice = ref('')
const dialog = ref<HTMLDialogElement>()
const selected = ref<AccountDetail | null>(null)
const selectedId = ref<number | null>(null)
const detailLoading = ref(false)
const detailError = ref('')
const saving = ref(false)
const confirming = ref(false)
const reason = ref('')
const pageCount = computed(() => directory.value ? Math.max(1, Math.ceil(directory.value.total / directory.value.pageSize)) : 1)
const dateFormat = new Intl.DateTimeFormat('en-MY', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kuala_Lumpur',
})
let listSequence = 0
let detailSequence = 0

function errorText(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback
}

async function loadAccounts() {
  const sequence = ++listSequence
  loading.value = true
  listError.value = ''
  const query = new URLSearchParams({ search: appliedSearch.value, status: status.value, page: String(page.value) })
  try {
    const result = await syntwinApi<DirectoryPage>('admin/accounts?' + query)
    if (sequence !== listSequence) return
    directory.value = result
    if (page.value > pageCount.value) {
      page.value = pageCount.value
      await loadAccounts()
    }
  } catch (error) {
    if (sequence === listSequence) listError.value = errorText(error, 'The directory could not be loaded.')
  } finally {
    if (sequence === listSequence) loading.value = false
  }
}

function applyFilters() {
  appliedSearch.value = search.value.trim()
  page.value = 1
  void loadAccounts()
}

function movePage(direction: number) {
  page.value += direction
  void loadAccounts()
}

async function loadDetail(id: number) {
  const sequence = ++detailSequence
  selectedId.value = id
  selected.value = null
  confirming.value = false
  reason.value = ''
  detailLoading.value = true
  detailError.value = ''
  try {
    const details = await syntwinApi<AccountDetail>('admin/accounts/' + id)
    if (sequence === detailSequence) selected.value = details
  } catch (error) {
    if (sequence === detailSequence) detailError.value = errorText(error, 'Account details could not be loaded.')
  } finally {
    if (sequence === detailSequence) detailLoading.value = false
  }
}

function openDetail(id: number) {
  notice.value = ''
  dialog.value?.showModal()
  void loadDetail(id)
}

function closeDetail() {
  detailSequence++
  selectedId.value = null
}

async function saveModeration() {
  const account = selected.value
  if (!account || saving.value || account.protected || !reason.value.trim()) return
  saving.value = true
  detailError.value = ''
  try {
    const updated = await syntwinApi<AccountDetail>('admin/accounts/' + account.id + '/moderation', {
      banned: !account.banned, reason: reason.value.trim(), revision: account.revision,
    })
    selected.value = updated
    confirming.value = false
    reason.value = ''
    notice.value = updated.banned ? 'Account banned. Active sessions were revoked.' : 'Account unbanned. Sign-in is available again.'
    void loadAccounts()
  } catch (error) {
    detailError.value = errorText(error, 'The account could not be updated.')
  } finally {
    saving.value = false
  }
}

function loginMethods(account: DirectoryAccount) {
  return [account.passwordLogin && 'Email and password', account.googleLogin && 'Google'].filter(Boolean).join(' · ') || 'Unavailable'
}

onMounted(loadAccounts)
</script>

<template>
  <section class="directory" aria-labelledby="directory-heading">
    <header class="directory-header">
      <h2 id="directory-heading">Accounts</h2>
      <p>Review registered accounts, suspend access and view moderation history.</p>
    </header>
    <p v-if="notice" class="notice" role="status">{{ notice }}</p>
    <section class="surface" aria-label="Account directory">
      <form class="directory-filters" @submit.prevent="applyFilters">
        <label><span>Search accounts</span><input v-model="search" type="search" maxlength="120" placeholder="Email or display name" /></label>
        <label><span>Status</span><select v-model="status" @change="applyFilters">
          <option value="all">All statuses</option><option value="active">Active</option><option value="banned">Banned</option>
        </select></label>
        <button class="primary-control" type="submit"><Search :size="16" aria-hidden="true" /> Search</button>
      </form>
      <div class="directory-results" :aria-busy="loading">
        <p v-if="loading" class="empty" role="status">Loading accounts…</p>
        <div v-else-if="listError" class="empty" role="alert">{{ listError }} <button type="button" @click="loadAccounts">Retry</button></div>
        <p v-else-if="!directory?.items.length" class="empty">No accounts match these filters.</p>
        <template v-else>
          <table>
            <thead><tr><th scope="col">Account</th><th scope="col">Sign-in method</th><th scope="col">Status</th><th scope="col">Action</th></tr></thead>
            <tbody>
              <tr v-for="account in directory.items" :key="account.id">
                <th scope="row">
                  <div class="identity"><span class="account-icon"><UserRound :size="17" aria-hidden="true" /></span>
                    <div><strong>{{ account.nickname || account.email }}</strong><small v-if="account.nickname">{{ account.email }}</small>
                    <small v-if="account.protected" class="protection"><ShieldCheck :size="14" aria-hidden="true" /> Protected administrator</small></div>
                  </div>
                  <small class="mobile-method">{{ loginMethods(account) }}</small>
                </th>
                <td>{{ loginMethods(account) }}</td>
                <td><span class="account-state" :data-banned="account.banned"><Ban v-if="account.banned" :size="14" aria-hidden="true" /><CheckCircle2 v-else :size="14" aria-hidden="true" /> {{ account.banned ? 'Banned' : 'Active' }}</span></td>
                <td><button type="button" :aria-label="'Manage ' + account.email" @click="openDetail(account.id)">Manage</button></td>
              </tr>
            </tbody>
          </table>
          <footer class="directory-footer">
            <span role="status">{{ directory.total }} {{ directory.total === 1 ? 'account' : 'accounts' }} · Page {{ page }} of {{ pageCount }}</span>
            <div class="pager" v-if="pageCount > 1">
              <button type="button" aria-label="Previous page" :disabled="page <= 1" @click="movePage(-1)"><ChevronLeft :size="18" aria-hidden="true" /></button>
              <button type="button" aria-label="Next page" :disabled="page >= pageCount" @click="movePage(1)"><ChevronRight :size="18" aria-hidden="true" /></button>
            </div>
          </footer>
        </template>
      </div>
    </section>

    <dialog ref="dialog" class="account-drawer" :class="{ dark: props.dark }" aria-labelledby="account-drawer-title" @close="closeDetail" @cancel="saving && $event.preventDefault()">
      <header class="drawer-top"><h2 id="account-drawer-title">Account details</h2><button autofocus type="button" aria-label="Close account details" :disabled="saving" @click="dialog?.close()"><X :size="20" aria-hidden="true" /></button></header>
      <div class="drawer-content" :aria-busy="detailLoading || saving">
        <p v-if="detailLoading" role="status">Loading account details…</p>
        <p v-if="detailError" class="error" role="alert">{{ detailError }} <button v-if="selectedId !== null" type="button" @click="loadDetail(selectedId)">Reload details</button></p>
        <template v-if="selected">
          <div class="drawer-identity">
            <div><h3>{{ selected.nickname || selected.email }}</h3><p v-if="selected.nickname">{{ selected.email }}</p></div>
            <span class="account-state" :data-banned="selected.banned">{{ selected.banned ? 'Banned' : 'Active' }}</span>
          </div>
          <dl><div><dt>Account ID</dt><dd>{{ selected.id }}</dd></div><div><dt>Sign-in method</dt><dd>{{ loginMethods(selected) }}</dd></div></dl>
          <section class="drawer-section" aria-labelledby="moderation-title">
            <h3 id="moderation-title">Account access</h3>
            <p v-if="selected.protected">Administrator accounts are protected from moderation here.</p>
            <template v-else>
              <p>{{ selected.banned ? 'Restore sign-in for this account.' : 'Ban this account to block sign-in and revoke active sessions. Existing booking records are retained.' }}</p>
              <button v-if="!confirming" type="button" :class="{ danger: !selected.banned }" @click="confirming = true">{{ selected.banned ? 'Unban account' : 'Ban account' }}</button>
              <form v-else class="moderation-form" @submit.prevent="saveModeration">
                <label><span>Reason <span class="required">(required)</span></span><textarea v-model="reason" maxlength="500" rows="3" required :disabled="saving" /></label>
                <div class="form-buttons">
                  <button type="button" :disabled="saving" @click="confirming = false; reason = ''; detailError = ''">Cancel</button>
                  <button type="submit" :class="selected.banned ? 'primary-control' : 'danger-fill'" :disabled="saving || !reason.trim()">{{ saving ? 'Saving…' : selected.banned ? 'Confirm unban' : 'Confirm ban' }}</button>
                </div>
              </form>
            </template>
            <p v-if="notice" class="notice" role="status">{{ notice }}</p>
          </section>
          <section class="drawer-section" aria-labelledby="audit-title">
            <h3 id="audit-title">Moderation history</h3>
            <p v-if="!selected.events.length">No moderation actions recorded.</p>
            <ol v-else class="audit">
              <li v-for="event in selected.events" :key="event.id">
                <div><strong>{{ event.action }}</strong><time :datetime="event.createdAt">{{ dateFormat.format(new Date(event.createdAt)) }} MYT</time></div>
                <p>{{ event.reason }}</p><small>{{ event.actorEmail }}</small>
              </li>
            </ol>
          </section>
        </template>
      </div>
    </dialog>
  </section>
</template>

<style scoped>
.directory,.account-drawer{--surface:var(--dark-surface,#fff);--subtle:var(--dark-raised,#f4f7fb);--ink:var(--dark-ink,#172738);--muted-ink:var(--muted,#47586f);--border:var(--line,#dce3ed);--accent:var(--dark-link,#174b92);--danger:var(--admin-danger,#9d2834);--danger-bg:var(--admin-danger-bg,#fbecef);--good:var(--admin-good,#176043);--good-bg:var(--admin-good-bg,#e8f5ef);color:var(--ink)}
.directory-header{margin:0 0 24px}.directory-header h2,.drawer-top h2,.drawer-identity h3,.drawer-section h3{margin:0;line-height:1.25}
.directory-header h2{font-size:1.5rem}.directory-header p,.drawer-content p{margin:8px 0;color:var(--muted-ink)}
.surface,.account-drawer{background:var(--surface);border:1px solid var(--border);border-radius:8px}
.directory-filters{display:grid;grid-template-columns:minmax(180px,2fr) minmax(116px,1fr) auto;gap:12px;align-items:end;padding:16px;border-bottom:1px solid var(--border)}
label{display:grid;gap:4px;font-size:.875rem;font-weight:600;min-width:0}
input,select,textarea,button{color:var(--ink);background:var(--surface);border:1px solid var(--border);border-radius:6px;font:inherit}
input,select,textarea{min-height:44px;padding:8px 12px;width:100%;box-sizing:border-box}textarea{resize:vertical}
button{cursor:pointer;min-height:44px;padding:8px 12px;display:inline-flex;align-items:center;justify-content:center;gap:8px;font-size:.875rem;font-weight:650}
button:hover:not(:disabled){background:var(--subtle)}button:disabled{opacity:.55;cursor:not-allowed}
:where(button,input,select,textarea):focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.primary-control,.primary-control:hover:not(:disabled){background:#174b92;color:white;border-color:#174b92}.primary-control:hover:not(:disabled){background:#123d77}
.danger{color:var(--danger)}.danger-fill,.danger-fill:hover:not(:disabled){background:#a22b39;color:#fff;border-color:#a22b39}.danger-fill:hover:not(:disabled){background:#842231}
table{border-collapse:collapse;width:100%;text-align:left;font-size:.875rem}thead{background:var(--subtle);color:var(--muted-ink)}
th,td{padding:12px 16px;vertical-align:middle;border-bottom:1px solid var(--border)}tbody tr:hover{background:var(--subtle)}
.identity{display:flex;gap:12px;align-items:flex-start}.identity div,.drawer-identity div{min-width:0;overflow-wrap:anywhere}
.account-icon{padding:8px;background:var(--subtle);border:1px solid var(--border);border-radius:6px;color:var(--accent);display:grid;place-items:center;flex:none}
small{display:block;color:var(--muted-ink);font-weight:400;font-size:.8rem}.protection{display:flex;align-items:center;gap:4px;margin-top:4px}
.mobile-method{display:none}.account-state{display:inline-flex;align-items:center;gap:4px;border-radius:4px;padding:4px 8px;background:var(--good-bg);color:var(--good);font-size:.8rem;font-weight:650;white-space:nowrap}
.account-state[data-banned=true]{background:var(--danger-bg);color:var(--danger)}
.directory-footer,.pager,.form-buttons{display:flex;gap:8px;align-items:center}.directory-footer{justify-content:space-between;padding:12px 16px;color:var(--muted-ink);font-size:.875rem}
.empty,.notice,.error{padding:12px 16px}.notice{color:var(--good)!important;background:var(--good-bg);border-radius:6px}.error{color:var(--danger)!important;background:var(--danger-bg);border-radius:6px}.error button{margin-inline-start:8px}
.account-drawer{position:fixed;inset:0 0 0 auto;margin:0;width:min(100%,520px);max-width:100%;height:100dvh;max-height:none;box-sizing:border-box;padding:0;border-radius:0;overflow:auto}
.account-drawer::backdrop{background:#0f1b2f80}.drawer-top,.drawer-identity,.audit li>div{display:flex;align-items:center;justify-content:space-between;gap:12px}
.drawer-top{position:sticky;top:0;background:var(--surface);padding:12px 24px;border-bottom:1px solid var(--border);z-index:1}
.drawer-top button,.pager button{width:44px;padding:0}.drawer-content{padding:24px}.drawer-section,dl{margin:16px 0 0;padding-top:16px;border-top:1px solid var(--border)}
dl div{display:flex;justify-content:space-between;gap:12px;margin-bottom:8px}dt,.required{color:var(--muted-ink)}dd{margin:0;text-align:right}
.moderation-form{display:grid;gap:12px}.form-buttons{justify-content:flex-end}.audit{list-style:none;padding:0}.audit li{border-inline-start:2px solid var(--border);padding:4px 12px;margin-bottom:12px}.audit time{font-size:.8rem;color:var(--muted-ink)}.audit p{white-space:pre-wrap;overflow-wrap:anywhere}
.dark{color-scheme:dark;--surface:#182332;--subtle:#202e40;--ink:#edf3fa;--muted-ink:#b9c9dc;--border:#41526a;--accent:#a9caff}
.dark,:global([data-appearance=dark]) .directory{--admin-danger:#ffd0da;--admin-danger-bg:#452c37;--admin-good:#a5e4c7;--admin-good-bg:#193d34}
@media(max-width:640px){.directory-filters{grid-template-columns:minmax(0,1fr) auto}.directory-filters label:first-child{grid-column:1/-1}th,td{padding:8px}th:nth-child(2),td:nth-child(2),.account-icon{display:none}.mobile-method{display:block;margin-top:4px}.drawer-content,.drawer-top{padding:16px}.audit li>div{flex-wrap:wrap}}
</style>
