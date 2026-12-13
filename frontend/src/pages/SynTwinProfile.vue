<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { syntwinAccount, syntwinApi, type Account, type StudentProfile } from '../services/syntwinAuth'

const router = useRouter()
const route = useRoute()
const account = computed(() => syntwinAccount.value!)
const profile = reactive<StudentProfile>({
  nickname: '', studentId: '', faculty: '', avatar: '', tagline: '', bio: '',
  ...account.value.profile,
})
const signer = ref('')
const accepted = ref(false)
const pending = ref(false)
const readingAvatar = ref(false)
const avatarInput = ref<HTMLInputElement>()
const error = ref('')
const saved = ref(false)

async function selectAvatar(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  if (!['image/jpeg', 'image/png'].includes(file.type) || file.size > 256 * 1024) {
    error.value = 'Choose a PNG or JPEG image under 256 KB.'
    input.value = ''
    return
  }
  error.value = ''
  readingAvatar.value = true
  try {
    profile.avatar = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result))
      reader.onerror = reject
      reader.readAsDataURL(file)
    })
  } catch {
    error.value = 'Could not read this image.'
  } finally {
    readingAvatar.value = false
  }
}

async function save() {
  pending.value = true
  saved.value = false
  error.value = ''
  try {
    syntwinAccount.value = await syntwinApi<Account>('profile', {
      ...profile, signer: signer.value, accepted: accepted.value, version: account.value.agreementVersion,
    })
    if (route.query.next === 'admin2223') await router.replace('/admin2223')
    else if (route.query.next === 'booking') await router.replace({ path: '/syntwin/workspace', hash: '#booking' })
    else saved.value = true
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : 'Unable to save your profile.'
  } finally {
    pending.value = false
  }
}

</script>

<template>
  <section class="profile-shell" aria-labelledby="profile-heading">
    <h1 id="profile-heading">{{ 'My profile' }}</h1>
    <p class="lede">{{ (account.ready ? 'Manage the details associated with your account.' : 'Complete your profile and acknowledge the agreement when you are ready to book.') }}</p>
      <form @submit.prevent="save">
        <section aria-labelledby="profile-title">
          <h2 id="profile-title">{{ 'Personal information' }}</h2>
          <p>{{ 'Nickname, student ID and faculty are required.' }}</p>
          <div class="fields">
            <label>{{ 'Account email' }}<input :value="account.email" type="email" readonly /></label>
            <label>{{ 'Nickname' }}<input v-model.trim="profile.nickname" maxlength="60" required /></label>
            <label>{{ 'Student ID' }}<input v-model.trim="profile.studentId" maxlength="30" pattern="[A-Za-z0-9\-]+" required /></label>
            <label>{{ 'Faculty' }}<input v-model.trim="profile.faculty" maxlength="100" required /></label>
            <div class="wide avatar-picker">
              <strong>Avatar</strong><small>Optional · PNG or JPEG, up to 256 KB</small>
              <input ref="avatarInput" type="file" accept="image/png,image/jpeg" hidden :disabled="pending" @change="selectAvatar" />
              <button type="button" :disabled="pending || readingAvatar" @click="avatarInput?.click()">Choose image</button>
            </div>
            <div v-if="profile.avatar" class="wide avatar"><img :src="profile.avatar" alt="Profile avatar preview" width="56" height="56" /><button type="button" :disabled="pending" @click="profile.avatar = ''">{{ 'Remove avatar' }}</button></div>
            <label class="wide">{{ 'Profile signature' }} <small>Optional · a short line about you</small><input v-model.trim="profile.tagline" maxlength="120" /></label>
            <label class="wide">{{ 'Bio' }} <small>{{ 'Optional' }}</small><textarea v-model.trim="profile.bio" rows="3" maxlength="500"></textarea></label>
          </div>
        </section>
        <section aria-labelledby="agreement-title">
          <h2 id="agreement-title">{{ 'User agreement and disclaimer' }}</h2>
          <p>Version {{ account.agreementVersion }}</p>
          <dl>
            <dt>{{ 'Acceptable use' }}</dt>
            <dd>{{ 'Use SynTwin for the classroom booking demonstration. Provide accurate profile details, keep your account credentials private and do not use someone else\'s account.' }}</dd>
            <dt>{{ 'Course prototype disclaimer' }}</dt>
            <dd>{{ 'Classroom layouts and base schedules are examples. Requests and approvals in SynTwin do not reserve UTM facilities.' }}</dd>
            <dt>{{ 'Account data' }}</dt>
            <dd>SynTwin stores your profile and agreement acknowledgement with your account. Booking requests and staff decisions are stored on the server with your account. See <RouterLink to="/#cookies" target="_blank">{{ 'Cookies and browser storage' }}</RouterLink>.</dd>
          </dl>
          <template v-if="!account.agreement">
            <label class="agreement-check"><input v-model="accepted" type="checkbox" required /> {{ 'I have read and agree to the user agreement and acknowledge the disclaimer.' }}</label>
            <label>{{ 'Type your full name to sign' }}<input v-model.trim="signer" autocomplete="name" maxlength="100" required /></label>
          </template>
          <p v-else>Acknowledged by {{ account.agreement.signer }} on {{ new Date(account.agreement.acceptedAt).toLocaleDateString('en-GB', { timeZone: 'Asia/Kuala_Lumpur' }) }}.</p>
        </section>
        <p v-if="error" class="error" role="alert">{{ error }}</p>
        <p v-if="saved" class="saved" role="status">{{ 'Profile saved.' }}</p>
        <div class="form-actions">
          <RouterLink to="/syntwin/workspace#overview">{{ 'Back to workspace' }}</RouterLink>
          <button class="primary" type="submit" :disabled="pending || readingAvatar">{{ pending ? 'Saving…' : account.ready ? 'Save profile' : 'Agree and save' }}</button>
        </div>
      </form>
  </section>
</template>

<style scoped>
.profile-shell{color:#15253a}.profile-shell>form{margin:0}
h1{font-size:clamp(25px,4vw,32px);line-height:1.15;font-weight:750;margin:0}h2{font-size:21px;font-weight:700;margin:0}.lede,section p,small,dd{color:#4d5f75}.lede{margin:10px 0 24px}
form{display:grid;gap:16px}form>section{background:white;border:1px solid #dce4ed;border-radius:8px;padding:clamp(16px,4vw,28px)}section p{margin:4px 0 14px}.fields{display:grid;grid-template-columns:1fr 1fr;gap:16px}.wide{grid-column:1/-1}label{display:grid;gap:5px;font-size:14px;font-weight:650}small{font-weight:400}
input:not([type=checkbox]),textarea{border:1px solid #b6c5d8;border-radius:5px;padding:8px 10px;width:100%;font-weight:400}input[readonly]{background:#f1f5f9}.avatar,.form-actions,.agreement-check{display:flex;align-items:center;gap:12px}.avatar img{object-fit:cover;border-radius:50%}.agreement-check{margin:17px 0;align-items:flex-start}.agreement-check input{margin-top:4px}dt{font-weight:700}dd{margin:4px 0 12px}
button,.profile-shell a{color:#174ab9}button{cursor:pointer}.primary{background:#174ab9;color:#fff;border-radius:6px;padding:10px 16px;font-weight:650}.primary:disabled{opacity:.6}.form-actions{justify-content:flex-end;flex-wrap:wrap}.saved{color:#20533c;margin:0}.error{color:#a12336;margin:0}
.avatar-picker{display:grid;justify-items:start;gap:4px;font-size:14px}.avatar-picker button{min-height:44px;border:1px solid currentColor;border-radius:5px;padding:6px 12px;background:transparent;font-weight:650}
@media(max-width:580px){.fields{grid-template-columns:1fr}}
</style>
