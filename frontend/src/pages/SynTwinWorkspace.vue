<script setup lang="ts">
import SynTwinAdminAccounts from '../components/SynTwinAdminAccounts.vue'
import SynTwinProfile from './SynTwinProfile.vue'
import SynTwinScheduleCalendar from '../components/SynTwinScheduleCalendar.vue'
import SynTwinSpatialMap from '../components/SynTwinSpatialMap.vue'
import SynTwinSchedulePlayback from '../components/SynTwinSchedulePlayback.vue'
import SynTwinSeatMap from '../components/SynTwinSeatMap.vue'
import { syntwinAccount, syntwinApi } from '../services/syntwinAuth'
import SynTwinBrand from '../components/SynTwinBrand.vue'
import { useRoute, useRouter } from 'vue-router'
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { ArrowRight, CalendarDays, CalendarCheck, CalendarX, Ban, CheckCheck, ClipboardList, LayoutDashboard, LifeBuoy, UserRound, PanelLeftClose, PanelLeftOpen, Check, X, Armchair, Building2, Map as MapIcon, Bell, Settings, MessageSquare, CalendarRange, Plus, SlidersHorizontal, Maximize2, Clock3, Sun, Moon, Monitor, UsersRound, ArrowLeft } from 'lucide-vue-next'

type Mode = 'room' | 'seat'
type Status = 'Pending' | 'Approved' | 'Declined' | 'Cancelled'
type Reservation = { id: string; room: string; date: string; time: string; seat: number | null; status: Status; revision: number; canManage: boolean; canDecide?: boolean; roomName: string; building: string; created_at: string; reviewed_at: string | null; reviewed_status?: Status; cancelled_at?: string | null; original_date?: string | null; original_time?: string | null; requester?: string }
type Room = { id: string; name: string; building: string; seats: number; floor?: string; facilities?: string[] }
type Slot = { room: string; time: string; blocked: boolean; shared: boolean; occupied: number[]; demoReserved?: number[]; reason?: string | null }
type FacilityNotice = { id: string; title: string; message: string }
type Availability = { rooms: Room[]; times: string[]; slots: Slot[]; announcements?: FacilityNotice[] }
const announcements = ref<FacilityNotice[]>([])
const rooms = ref<Room[]>([])
const times = ref<string[]>([])
const slots = ref<Slot[]>([])
const roomId = ref('')
const building = ref('')
const query = ref('')
const confirming = ref(false)
const buildings = computed(() => [...new Set(rooms.value.map(item => item.building))])
// The current catalog represents one illustrative floor; no measured floor plan is available.
const visibleRooms = computed(() => rooms.value.filter(item =>
  (!building.value || item.building === building.value) &&
  item.name.toLowerCase().includes(query.value.trim().toLowerCase())))

const room = computed(() => rooms.value.find(item => item.id === roomId.value))
const roomSeats = computed(() => Array.from({ length: room.value?.seats ?? 0 }, (_, index) => index + 1))
const route = useRoute()
const showReview = computed(() => Boolean(route.meta.reviewDemo))
const showAdminAccounts = computed(() => showReview.value && route.hash === '#accounts')
const availabilityInterrupted = ref(false)
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
const mode = ref<Mode>('room')
const date = ref(today)
const time = ref('')
const seat = ref<number | null>(null)
const message = ref('')
const bookingError = ref('')
const receipt = ref<Reservation | null>(null)
const bookingHeading = ref<HTMLElement>()
const reviewHeading = ref<HTMLElement>()
const receiptHeading = ref<HTMLElement>()
const bookingSteps = ['Select space', 'Review', 'Confirmation'] as const
const bookingStep = computed(() => receipt.value ? 2 : confirming.value ? 1 : 0)
async function focusBooking(element: typeof bookingHeading) {
  await nextTick()
  element.value?.focus()
}
function backToSelection() {
  confirming.value = false
  void focusBooking(bookingHeading)
}
function startAnotherBooking() {
  receipt.value = null
  bookingError.value = ''
  void focusBooking(bookingHeading)
}

const reservations = ref<Reservation[]>([])
const requestsLoaded = ref(false)
const loading = ref(false)
const pending = ref(false)
const lastLoadedDay = ref('')
const availabilityUpdated = ref<Date>()
const requestsError = ref('')
const dateValid = computed(() => Boolean(date.value && date.value >= today))
let availabilityRequest = 0
let listRequest = 0

function slotStatus(slot: string, candidate = room.value) {
  const entry = slots.value.find(item => item.room === candidate?.id && item.time === slot)
  return { locked: entry?.blocked ?? true, occupied: new Set(entry?.occupied), shared: entry?.shared }
}

function slotAvailable(slot: string, candidate = room.value) {
  const { locked, occupied, shared } = slotStatus(slot, candidate)
  return !availabilityInterrupted.value && lastLoadedDay.value === date.value && dateValid.value &&
    !locked && Boolean(candidate) && (mode.value === 'room'
      ? shared === false && occupied.size === 0
      : shared === true && occupied.size < (candidate?.seats ?? 0))
}

const selectedStatus = computed(() => slotStatus(time.value))
const canBook = computed(() => !!time.value && slotAvailable(time.value) &&
  (mode.value === 'room' || (seat.value !== null && !selectedStatus.value.occupied.has(seat.value))))
function timeRange(slot: string) {
  if (!slot) return ''
  const hour = Number(slot.split(':')[0])
  return `${slot}–${String(hour + 2).padStart(2, '0')}:00`
}

const selectedTime = computed(() => timeRange(time.value))
const selectionConflict = computed(() => Boolean(time.value &&
  lastLoadedDay.value === date.value && !availabilityInterrupted.value &&
  (!slotAvailable(time.value) || (seat.value !== null && selectedStatus.value.occupied.has(seat.value)))))

const slotReasonLabels: Record<string, string> = {
  class_in_progress: 'Class in progress',
  class_scheduled: 'Class scheduled',
  elapsed: 'Time passed',
  reserved: 'Reserved',
  pending_hold: 'Pending hold',
  approved_reservation: 'Approved reservation',
}
function unavailableLabel(slot?: Slot) {
  return ((slot?.reason && slotReasonLabels[slot.reason]) || 'Unavailable')
}

function describeSlot(slot: string) {
  if (lastLoadedDay.value !== date.value || availabilityInterrupted.value) return 'Unknown'
  const { locked, shared, occupied } = slotStatus(slot)
  if (locked) return unavailableLabel(slots.value.find(item => item.room === roomId.value && item.time === slot))
  if (mode.value === 'seat' && !shared) return 'Whole classroom only'
  if (mode.value === 'room' && shared) return 'Individual seat only'
  if (!slotAvailable(slot)) return 'Unavailable'
  return mode.value === 'room' ? 'Available' : `${(room.value?.seats ?? 0) - occupied.size} seats available`
}

watch([mode, date, roomId], () => { time.value = ''; seat.value = null; bookingError.value = '' })

watch([mode, date, roomId, time, seat], () => { confirming.value = false })

function roomAvailability(candidate: Room) {
  if (availabilityInterrupted.value || lastLoadedDay.value !== date.value) return 'Unknown'
  return times.value.some(slot => slotAvailable(slot, candidate)) ? 'Available' : 'Unavailable'
}

function chooseTime(slot: string) {
  if (time.value === slot) return
  time.value = slot
  seat.value = null
  bookingError.value = ''
}

async function refreshAvailability() {
  const sequence = ++availabilityRequest
  const day = date.value
  if (!dateValid.value) return
  loading.value = true
  try {
    const result = await syntwinApi<Availability>('bookings/availability?day=' + encodeURIComponent(day))
    if (sequence !== availabilityRequest || day !== date.value) return
    rooms.value = result.rooms
    times.value = result.times
    slots.value = result.slots
    announcements.value = result.announcements ?? []
    if (!result.rooms.some(item => item.id === roomId.value)) roomId.value = result.rooms[0]?.id ?? ''
    lastLoadedDay.value = day
    availabilityUpdated.value = new Date()
    availabilityInterrupted.value = false
  } catch {
    if (sequence === availabilityRequest) availabilityInterrupted.value = true
  } finally {
    if (sequence === availabilityRequest) loading.value = false
  }
}

async function refreshRequests() {
  const sequence = ++listRequest
  const reviewMode = showReview.value
  try {
    const result = await syntwinApi<Reservation[]>('bookings' + (reviewMode ? '?review=true' : ''))
    if (sequence !== listRequest || reviewMode !== showReview.value) return
    const previous = activeRequest.value
    reservations.value = result
    if (receipt.value) receipt.value = result.find(item => item.id === receipt.value?.id) ?? receipt.value
    requestsLoaded.value = true
    requestsError.value = ''
    const current = activeRequest.value
    if (!pending.value && previous && current &&
        (previous.revision !== current.revision || previous.status !== current.status)) {
      if (previous.revision !== current.revision && action.value) {
        action.value = ''
        actionMessage.value = 'This booking changed in another session. Review the updated details before continuing.'
      }
      void loadDetails(current.id)
    }
  } catch {
    if (sequence === listRequest) requestsError.value = 'Requests could not be refreshed. Try again.'
  }
}

async function review(entry: Reservation, status: 'Approved' | 'Declined') {
  if (pending.value) return
  pending.value = true
  try {
    await syntwinApi('bookings/' + entry.id + '/decision', { status, revision: entry.revision })
    message.value = 'Decision saved.'
  } catch (error) {
    message.value = error instanceof Error ? error.message : 'Could not save the decision.'
  } finally {
    await refreshRequests()
    pending.value = false
  }
}

type BookingActivity = { type: string; at: string; previousDate?: string; previousTime?: string }
type BookingDetails = Reservation & { activity?: BookingActivity[]; rejectionReason?: string }
const bookingStatuses: Status[] = ['Pending', 'Approved', 'Declined', 'Cancelled']
const statusIcons = { Pending: Clock3, Approved: Check, Declined: X, Cancelled: X }
const bookingSearch = ref('')
const bookingStatus = ref<Status | ''>('')
const bookingSort = ref<'newest' | 'oldest'>('newest')
const bookingCounts = computed(() => Object.fromEntries(bookingStatuses.map(status =>
  [status, reservations.value.filter(item => item.status === status).length])))
const filteredBookings = computed(() => {
  const query = bookingSearch.value.trim().toLowerCase()
  return reservations.value.filter(item =>
    (!bookingStatus.value || bookingStatus.value === item.status) &&
    (!query || [item.roomName, item.building, item.id, item.date, bookingType(item), item.requester].join(' ').toLowerCase().includes(query)))
    .sort((a, b) => {
      const order = (a.date + a.time).localeCompare(b.date + b.time) || a.id.localeCompare(b.id)
      return bookingSort.value === 'newest' ? -order : order
    })
})
function bookingType(item: Reservation) {
  return item.seat === null ? 'Whole classroom' : `${'Individual seat'} · ${'Seat'} ${item.seat}`
}
function bookingDate(value: string) {
  return new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: 'Asia/Kuala_Lumpur' }).format(new Date(value + 'T12:00:00+08:00'))
}
function activityTime(value: string) {
  return new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kuala_Lumpur' }).format(new Date(value.replace(' ', 'T') + 'Z'))
}
const bookingDrawer = ref<HTMLDialogElement>()
const bookingDetails = ref<BookingDetails | null>(null)
const detailsLoading = ref(false)
const detailsError = ref('')
let detailSequence = 0
let drawerTrigger: HTMLElement | null = null
async function loadDetails(id: string) {
  const sequence = ++detailSequence
  detailsError.value = ''
  detailsLoading.value = true
  try {
    const result = await syntwinApi<BookingDetails>('bookings/' + id)
    if (sequence === detailSequence) bookingDetails.value = result
  } catch (error) {
    if (sequence === detailSequence) detailsError.value = error instanceof Error ? error.message : 'Booking details unavailable.'
  } finally {
    if (sequence === detailSequence) detailsLoading.value = false
  }
}
function closeBookingDrawer() {
  ++detailSequence
  openRequest.value = ''
  bookingDetails.value = null
  action.value = ''
  actionMessage.value = ''
  if (drawerTrigger?.isConnected) drawerTrigger.focus()
  else if (currentPanel.value === 'notifications') unreadFilterButton.value?.focus()
  drawerTrigger = null
}
const openRequest = ref('')
const action = ref<'cancel' | 'move' | ''>('')
const actionMessage = ref('')
const moveDate = ref('')
const moveTime = ref('')
const moveSlots = ref<Slot[]>([])
const moveLoading = ref(false)
const activeRequest = computed(() => reservations.value.find(item => item.id === openRequest.value))
const manageableDates = computed(() => moveDate.value && moveDate.value >= today)
const moveChoices = computed(() => {
  const entry = activeRequest.value
  if (!entry) return []
  return moveSlots.value.filter(slot => slot.room === entry.room && !slot.blocked &&
    (slot.shared === (entry.seat !== null)) &&
    (entry.seat === null ? !slot.occupied.length : !slot.occupied.includes(entry.seat)) &&
    (moveDate.value !== entry.date || slot.time !== entry.time))
})

async function toggleDetails(entry: Reservation) {
  if (pending.value) return
  drawerTrigger = document.activeElement instanceof HTMLElement ? document.activeElement : null
  openRequest.value = entry.id
  bookingDetails.value = null
  action.value = ''
  actionMessage.value = ''
  await nextTick()
  if (bookingDrawer.value && !bookingDrawer.value.open) bookingDrawer.value.showModal()
  await loadDetails(entry.id)
}

function beginMove(entry: Reservation) {
  actionMessage.value = ''
  moveDate.value = entry.date
  moveTime.value = ''
  action.value = 'move'
}

watch([moveDate, action, openRequest], async (_, __, onCleanup) => {
  let obsolete = false
  onCleanup(() => { obsolete = true })
  moveTime.value = ''
  moveSlots.value = []
  moveLoading.value = false
  if (action.value !== 'move' || !manageableDates.value) return
  actionMessage.value = ''
  moveLoading.value = true
  try {
    const result = await syntwinApi<Availability>('bookings/availability?day=' + encodeURIComponent(moveDate.value))
    if (!obsolete) moveSlots.value = result.slots
  } catch {
    if (!obsolete) actionMessage.value = 'Could not load available times. Select another date or reopen rescheduling to retry.'
  } finally {
    if (!obsolete) moveLoading.value = false
  }
})

async function changeBooking(entry: Reservation) {
  if (pending.value || !entry.canManage || !action.value) return
  const moving = action.value === 'move'
  if (moving && !moveChoices.value.some(slot => slot.time === moveTime.value)) return
  pending.value = true
  const data = moving
    ? { revision: entry.revision, date: moveDate.value, time: moveTime.value }
    : { revision: entry.revision }
  try {
    const updated = await syntwinApi<Reservation>('bookings/' + entry.id + (moving ? '/reschedule' : '/cancel'), data)
    reservations.value = reservations.value.map(item => item.id === updated.id ? updated : item)
    bookingDetails.value = null
    actionMessage.value = moving ? 'Booking rescheduled and sent for review.' : 'Booking cancelled.'
    action.value = ''
  } catch (error) {
    actionMessage.value = error instanceof Error ? error.message : 'Could not update this booking.'
  } finally {
    await Promise.all([refreshAvailability(), refreshRequests(), loadDetails(entry.id)])
    pending.value = false
  }
}

async function book() {
  if (pending.value || receipt.value || !canBook.value) return
  if (!confirming.value) {
    confirming.value = true
    await focusBooking(reviewHeading)
    return
  }
  if (!syntwinAccount.value?.ready) return
  pending.value = true
  bookingError.value = ''
  try {
    receipt.value = await syntwinApi<Reservation>('bookings', {
      room: roomId.value, date: date.value, time: time.value,
      seat: mode.value === 'seat' ? seat.value : null,
    })
    confirming.value = false
    time.value = ''
    seat.value = null
    await focusBooking(receiptHeading)
  } catch (error) {
    confirming.value = false
    bookingError.value = error instanceof Error ? error.message : 'Could not submit the request.'
    await focusBooking(bookingHeading)
  } finally {
    await Promise.all([refreshAvailability(), refreshRequests()])
    pending.value = false
  }
}

function refreshWorkspace() {
  if (document.visibilityState !== 'visible' || pending.value) return
  if (!showReview.value && !loading.value && !availabilityInterrupted.value) void refreshAvailability()
  void refreshRequests()
}

const router = useRouter()
const sidebarCollapsed = ref(false)
function openCookiePreferences() {
  window.dispatchEvent(new Event('syntwin:cookie-preferences'))
}
const groups = [
  { label: 'Workspace', items: [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'digital-twin', label: 'Digital Twin', icon: MapIcon },
  ] },
  { label: 'Reservations', items: [
    { id: 'booking', label: 'New booking', icon: CalendarDays },
    { id: 'requests', label: 'My bookings', icon: ClipboardList },
    { id: 'schedule', label: 'My schedule', icon: CalendarRange },
  ] },
  { label: 'Account', items: [
    { id: 'notifications', label: 'Notifications', icon: Bell },
    { id: 'profile', label: 'My profile', icon: UserRound },
    { id: 'settings', label: 'Settings', icon: Settings },
  ] },
  { label: 'Support', items: [
    { id: 'help', label: 'Help center', icon: LifeBuoy, path: '/syntwin/help' },
    { id: 'feedback', label: 'Feedback', icon: MessageSquare },
  ] },
]
const currentPanel = computed(() => {
  const panel = route.hash.slice(1)
  return groups.some(group => group.items.some(item => item.id === panel && !('path' in item)))
    ? panel
    : 'overview'
})
watch(() => route.hash, hash => {
  if (!showReview.value && hash === '#classrooms') void router.replace({ hash: '#digital-twin' })
  if (!showReview.value && hash === '#find-room') void router.replace({ hash: '#overview' })
}, { immediate: true })
const accountKey = computed(() => `syntwin-workspace-${syntwinAccount.value?.id}`)
type WorkspaceAppearance = 'light' | 'dark' | 'system'
const appearanceChoices = [
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
  { value: 'system', label: 'System', icon: Monitor },
] as const
const preferences = ref({ appearance: 'light' as WorkspaceAppearance, compact: false, showBadge: true, seen: [] as string[] })
const systemAppearance = window.matchMedia('(prefers-color-scheme: dark)')
const systemDark = ref(systemAppearance.matches)
const darkWorkspace = computed(() => preferences.value.appearance === 'dark' ||
  (preferences.value.appearance === 'system' && systemDark.value))
function updateSystemAppearance(event: MediaQueryListEvent) { systemDark.value = event.matches }
function toggleWorkspaceAppearance() { preferences.value.appearance = darkWorkspace.value ? 'light' : 'dark' }
try {
  const saved = localStorage.getItem(accountKey.value) ?? localStorage.getItem(accountKey.value.replace('syntwin', 'scdt'))
  if (saved) preferences.value = { ...preferences.value, ...JSON.parse(saved) }
} catch { /* Defaults remain available when browser storage is disabled. */ }
watch(preferences, value => {
  try { localStorage.setItem(accountKey.value, JSON.stringify(value)) } catch { /* Keep session preferences. */ }
}, { deep: true })
const todaySchedule = computed(() => reservations.value
  .filter(item => item.date === today && ['Pending', 'Approved'].includes(item.status))
  .sort((a, b) => a.time.localeCompare(b.time)))
const overviewReady = computed(() => lastLoadedDay.value === date.value && !availabilityInterrupted.value)
const floor = ref('')
const floorOptions = computed(() => [...new Set(rooms.value.map(item => item.floor).filter(Boolean))])
const facilityRows = computed(() => rooms.value.map(candidate => {
  const open = slots.value.filter(slot => slot.room === candidate.id && !slot.blocked)
  return {
    ...candidate,
    whole: open.filter(slot => !slot.shared && !slot.occupied.length),
    shared: open.filter(slot => slot.shared && slot.occupied.length < candidate.seats),
  }
}))
const mapRooms = computed(() => facilityRows.value.filter(item => !floor.value || item.floor === floor.value))
const previewRoom = computed(() => mapRooms.value.find(item => item.id === roomId.value) ?? mapRooms.value[0])
const facilityCounts = computed(() => ({
  whole: facilityRows.value.filter(item => item.whole.length).length,
  shared: facilityRows.value.filter(item => item.shared.length).length,
  closed: facilityRows.value.filter(item => !item.whole.length && !item.shared.length).length,
}))
async function openPreviewMap() {
  if (previewRoom.value) {
    roomId.value = previewRoom.value.id
    twinBuilding.value = previewRoom.value.building
    twinFloor.value = previewRoom.value.floor ?? ''
    twinMode.value = 'map'
    twinTime.value = (previewRoom.value.whole[0] ?? previewRoom.value.shared[0])?.time ?? times.value[0] ?? ''
  }
  await router.push({ hash: '#digital-twin' })
}

async function openRecentBooking(item: Reservation) {
  await router.push({ hash: '#requests' })
  if (openRequest.value !== item.id) toggleDetails(item)
}
const scheduleDate = ref(today)
const scheduleEvents = computed(() => reservations.value.flatMap(item => {
  if (item.status !== 'Pending' && item.status !== 'Approved') return []
  return [{
    id: item.id, date: item.date, start: item.time, end: timeRange(item.time).split('–')[1]!,
    room: item.roomName, building: item.building, type: bookingType(item), status: item.status,
  }]
}))
function openScheduleBooking(id: string) {
  const entry = reservations.value.find(item => item.id === id)
  if (entry) void toggleDetails(entry)
}
async function newFromSchedule() {
  receipt.value = null
  await router.push({ hash: '#booking' })
}
const noticeFilter = ref<'all' | 'unread'>('all')
const allNoticesButton = ref<HTMLButtonElement>()
const unreadFilterButton = ref<HTMLButtonElement>()
const noticeTypes = {
  Pending: { title: 'Booking request submitted', description: 'Your request was submitted for approval.', icon: Clock3 },
  Approved: { title: 'Booking approved', description: 'Your booking request has been approved.', icon: CalendarCheck },
  Declined: { title: 'Booking declined', description: 'Your booking request was declined.', icon: CalendarX },
  Cancelled: { title: 'Booking cancelled', description: 'Your booking has been cancelled.', icon: Ban },
}
type BookingNotice = { key: string; booking: Reservation; status: Status; at: string; date: string; time: string }
const notices = computed(() => {
  const events = new Map<string, BookingNotice>()
  for (const booking of reservations.value) {
    const add = (status: Status, at: string | null | undefined, date = booking.date, time = booking.time) => {
      if (!at) return
      const key = `${booking.id}:${status}:${at}`
      events.set(key, { key, booking, status, at, date, time })
    }
    add('Pending', booking.created_at, booking.original_date ?? booking.date, booking.original_time ?? booking.time)
    const reviewed = booking.reviewed_status ?? booking.status
    if (reviewed === 'Approved' || reviewed === 'Declined') add(reviewed, booking.reviewed_at)
    add('Cancelled', booking.cancelled_at)
  }
  const rank = { Pending: 0, Approved: 1, Declined: 1, Cancelled: 2 }
  return [...events.values()].sort((a, b) => b.at.localeCompare(a.at) || rank[b.status] - rank[a.status] || b.key.localeCompare(a.key))
})
const seenNotices = computed(() => new Set(preferences.value.seen))
function noticeUnread(item: BookingNotice) {
  const previousKey = `${item.booking.id}:${item.booking.status}:${item.booking.revision}`
  return !seenNotices.value.has(item.key) && !(item.booking.status === item.status && seenNotices.value.has(previousKey))
}
const unreadNotices = computed(() => notices.value.filter(noticeUnread))
const unread = computed(() => unreadNotices.value.length)
const visibleNotices = computed(() => noticeFilter.value === 'unread' ? unreadNotices.value : notices.value)
function markNoticesRead(items: BookingNotice[]) {
  preferences.value.seen = [...new Set([...preferences.value.seen, ...items.map(item => item.key)])]
}
async function markFromNotificationList(items: BookingNotice[]) {
  const trigger = document.activeElement
  markNoticesRead(items)
  await nextTick()
  if (trigger instanceof HTMLButtonElement && (!trigger.isConnected || trigger.disabled) &&
    (document.activeElement === trigger || document.activeElement === document.body)) {
    (noticeFilter.value === 'unread' ? unreadFilterButton.value : allNoticesButton.value)?.focus()
  }
}
async function openNotice(item: BookingNotice) {
  if (pending.value) return
  await toggleDetails(item.booking)
  markNoticesRead([item])
}
function syncNotificationReadState(event: StorageEvent) {
  if (event.key !== accountKey.value || !event.newValue) return
  try {
    const value = JSON.parse(event.newValue)
    if (Array.isArray(value.seen)) preferences.value.seen = [...new Set([...preferences.value.seen, ...value.seen])]
    if (appearanceChoices.some(item => item.value === value.appearance)) preferences.value.appearance = value.appearance
  } catch { /* Ignore invalid stored preferences. */ }
}
const twinTime = ref('')
const twinBuilding = ref('')
const twinFloor = ref('')
const twinMode = ref<'map' | 'room'>('map')
const twinSeat = ref<number | null>(null)
const twinMessage = ref('')
const twinPlayback = ref<InstanceType<typeof SynTwinSchedulePlayback>>()
const explorerBuilding = computed(() => twinBuilding.value || room.value?.building || buildings.value[0] || '')
const explorerFloors = computed(() => [...new Set(rooms.value
  .filter(item => item.building === explorerBuilding.value)
  .flatMap(item => item.floor ? [item.floor] : []))])
const explorerRooms = computed(() => rooms.value.filter(item =>
  item.building === explorerBuilding.value && (!twinFloor.value || item.floor === twinFloor.value)))
const explorerRoom = computed(() => explorerRooms.value.find(item => item.id === roomId.value) ?? explorerRooms.value[0])

function twinBookable(slot: Slot | undefined, candidate: Room) {
  return Boolean(slot && !slot.blocked && (slot.shared ? slot.occupied.length < candidate.seats : !slot.occupied.length))
}

const explorerRegions = computed(() => explorerRooms.value.map(item => {
  if (!overviewReady.value) return { id: item.id, name: item.name, seats: item.seats, bookable: false, status: 'Availability unknown' }
  const slot = slots.value.find(slot => slot.room === item.id && slot.time === twinTime.value)
  const bookable = twinBookable(slot, item)
  return {
    id: item.id, name: item.name, seats: item.seats, bookable,
    status: bookable ? (slot?.shared ? 'Shared seats' : 'Whole room') : roomSlotStatus(slot, item),
    freeSeats: slot?.shared && !slot.blocked ? Math.max(0, item.seats - slot.occupied.length) : undefined,
    occupied: slot?.shared ? slot.occupied : [],
    demoReserved: slot?.shared ? slot.demoReserved : [],
  }
}))
function roomSlotStatus(slot: Slot | undefined, candidate: Room) {
  if (slot && !slot.blocked && slot.shared) {
    const remaining = Math.max(0, candidate.seats - slot.occupied.length)
    return remaining === 0 ? 'No seats left' : remaining + (remaining === 1 ? ' seat available' : ' seats available')
  }
  if (slot && twinBookable(slot, candidate)) return 'Whole room available'
  return unavailableLabel(slot)
}

const twinSchedule = computed(() => {
  const lookup = new Map(slots.value.map(slot => [slot.room + '/' + slot.time, slot]))
  return explorerRooms.value.map(classroom => ({
    classroom,
    sessions: times.value.map(time => {
      const slot = lookup.get(classroom.id + '/' + time)
      return { time, open: twinBookable(slot, classroom), label: roomSlotStatus(slot, classroom) }
    }),
  }))
})

const playbackSessions = computed(() => times.value.map((time, index) => ({
  time, label: timeRange(time), bookable: twinSchedule.value.filter(row => row.sessions[index]?.open).length,
})))

const twinAlternatives = computed(() => {
  const current = explorerRoom.value?.id
  const time = twinTime.value
  return twinSchedule.value.flatMap(({ classroom, sessions }) =>
    sessions.filter(session => session.open && !(classroom.id === current && session.time === time))
      .map(session => ({ ...session, classroom })),
  ).sort((left, right) =>
    Number(right.time === time) - Number(left.time === time) ||
    Number(right.classroom.id === current) - Number(left.classroom.id === current) ||
    left.time.localeCompare(right.time),
  ).slice(0, 3)
})

function chooseTwinSession(id: string, time: string) {
  twinPlayback.value?.stop()
  roomId.value = id
  twinTime.value = time
}

function selectTwinSeat(number: number) {
  twinPlayback.value?.stop()
  twinSeat.value = number
  twinMessage.value = ''
}

const scheduleTimeFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kuala_Lumpur', hour: '2-digit', minute: '2-digit', second: '2-digit',
})
const updatedLabel = computed(() => availabilityUpdated.value ? scheduleTimeFormat.format(availabilityUpdated.value) : '')
const dailyTwinSlots = computed(() => times.value.map(value => ({
  time: value,
  slot: slots.value.find(item => item.room === explorerRoom.value?.id && item.time === value),
})))
const twinSlot = computed(() => dailyTwinSlots.value.find(item => item.time === twinTime.value)?.slot)
const twinSeatMetrics = computed(() => {
  const slot = twinSlot.value
  const candidate = explorerRoom.value
  if (!candidate || !slot?.shared || slot.blocked) return null
  const held = new Set(slot.occupied)
  const sample = (slot.demoReserved ?? []).filter(seat => held.has(seat)).length
  return {
    capacity: candidate.seats, available: Math.max(0, candidate.seats - held.size),
    reserved: held.size - sample, sample,
  }
})
const twinCanBook = computed(() => Boolean(overviewReady.value && explorerRoom.value && twinBookable(twinSlot.value, explorerRoom.value)))
const twinSeatAvailable = computed(() => twinSeat.value !== null && twinCanBook.value &&
  Boolean(twinSlot.value?.shared && !twinSlot.value.occupied.includes(twinSeat.value)))

function changeTwinBuilding() {
  twinFloor.value = ''
  twinMode.value = 'map'
}
watch([date, twinTime, () => explorerRoom.value?.id], () => {
  twinSeat.value = null
  twinMessage.value = ''
})
watch(slots, value => {
  if (!twinTime.value && value.length) {
    const selected = explorerRoom.value
    twinTime.value = (selected && dailyTwinSlots.value.find(entry => twinBookable(entry.slot, selected))?.time) ?? times.value[0] ?? ''
  }
})

async function openBooking(id: string, type: Mode = 'room', slot = '', preferredSeat: number | null = null) {
  if (pending.value) return
  receipt.value = null
  confirming.value = false
  bookingError.value = ''
  roomId.value = id
  mode.value = type
  await router.push({ hash: '#booking' })
  if (slot && slotAvailable(slot)) {
    chooseTime(slot)
    seat.value = type === 'seat' && preferredSeat !== null && roomSeats.value.includes(preferredSeat) &&
      !selectedStatus.value.occupied.has(preferredSeat) ? preferredSeat : null
  } else {
    time.value = ''
    seat.value = null
    if (slot) bookingError.value = 'This time is no longer available. Choose another time to continue.'
  }
  await focusBooking(bookingHeading)
}

async function continueFromTwin() {
  twinPlayback.value?.stop()
  const candidate = explorerRoom.value
  const session = twinSlot.value
  if (!candidate || !session || !twinCanBook.value) return
  if (session.shared && !twinSeatAvailable.value) {
    twinMode.value = 'room'
    twinMessage.value = 'Choose an available seat to continue.'
    await nextTick()
    document.querySelector<HTMLElement>('#digital-twin .seat-controls button:not(:disabled)')?.focus()
    return
  }
  await openBooking(candidate.id, session.shared ? 'seat' : 'room', session.time, twinSeat.value)
}

const feedback = ref('')
const feedbackLink = computed(() => 'mailto:changqing.se@gmail.com?subject=SynTwin%20workspace%20feedback&body=' + encodeURIComponent(feedback.value.trim()))
let refreshTimer: ReturnType<typeof setInterval>
watch(date, () => { loading.value = false; void refreshAvailability() })
watch(showReview, () => {
  reservations.value = []
  requestsLoaded.value = false
  message.value = ''
  void refreshRequests()
  if (!showReview.value) void refreshAvailability()
})
onMounted(() => {
  void refreshRequests()
  if (!showReview.value) void refreshAvailability()
  refreshTimer = setInterval(refreshWorkspace, 15000)
  document.addEventListener('visibilitychange', refreshWorkspace)
  window.addEventListener('storage', syncNotificationReadState)
  systemAppearance.addEventListener('change', updateSystemAppearance)
})
onUnmounted(() => {
  clearInterval(refreshTimer)
  document.removeEventListener('visibilitychange', refreshWorkspace)
  window.removeEventListener('storage', syncNotificationReadState)
  systemAppearance.removeEventListener('change', updateSystemAppearance)
})
async function signOut() {
  try {
    await syntwinApi('logout', {})
    syntwinAccount.value = null
    await router.replace('/')
  } catch {
    message.value = 'Could not sign out. Please try again.'
  }
}
</script>

<template>
<div class="syntwin" :class="{ 'compact-footer': sidebarCollapsed }" :data-appearance="darkWorkspace ? 'dark' : 'light'">
  <header class="site-header"><div class="wrap navigation">
    <div class="brand"><SynTwinBrand /><span class="workspace-label">{{ showReview ? 'Administration' : 'Student workspace' }}</span></div>
    <div class="workspace-actions">
      <button class="review-toggle workspace-theme-toggle" type="button" :aria-label="darkWorkspace ? 'Switch to light mode' : 'Switch to dark mode'"
        :title="darkWorkspace ? 'Switch to light mode' : 'Switch to dark mode'" @click="toggleWorkspaceAppearance">
        <Sun v-if="darkWorkspace" :size="19" aria-hidden="true" /><Moon v-else :size="19" aria-hidden="true" />
      </button>
      <RouterLink v-if="!showReview" class="header-notifications" :to="{ hash: '#notifications' }" :aria-label="'Notifications' + (preferences.showBadge && unread ? ' · ' + unread + ' ' + 'Unread' : '')">
        <Bell :size="19" aria-hidden="true" /><span v-if="preferences.showBadge && unread" class="header-unread" aria-hidden="true">{{ unread }}</span>
      </RouterLink><span class="account-email">{{ syntwinAccount?.profile?.nickname || syntwinAccount?.email }}</span><button type="button" class="review-toggle" @click="signOut">{{ 'Sign out' }}</button></div>
  </div></header>
  <div class="workspace" :class="{ 'sidebar-collapsed': sidebarCollapsed, compact: preferences.compact }">
    <aside class="workspace-sidebar">
      <nav id="workspace-navigation" aria-label="Workspace navigation">
        <template v-if="!showReview">
          <div v-for="group in groups" :key="group.label" class="workspace-group">
            <p v-if="!sidebarCollapsed">{{ (group.label) }}</p>
            <RouterLink v-for="item in group.items" :key="item.id" :to="item.path ?? { hash: '#' + item.id }"
              :aria-current="item.id === currentPanel ? 'page' : undefined" :aria-label="(item.label)" :title="(item.label)">
              <component :is="item.icon" :size="20" aria-hidden="true" /><span v-if="!sidebarCollapsed">{{ (item.label) }}</span>
              <span v-if="item.id === 'notifications' && preferences.showBadge && unread" class="nav-count">{{ unread }}</span>
            </RouterLink>
          </div>
        </template>
        <div v-else class="workspace-group">
          <p v-if="!sidebarCollapsed">Administration</p>
          <RouterLink to="/admin2223" aria-label="Booking review" title="Booking review" :aria-current="!showAdminAccounts ? 'page' : undefined">
            <ClipboardList :size="20" aria-hidden="true" /><span v-if="!sidebarCollapsed">Booking review</span>
          </RouterLink>
          <RouterLink to="/admin2223#accounts" aria-label="Accounts" title="Accounts" :aria-current="showAdminAccounts ? 'page' : undefined">
            <UsersRound :size="20" aria-hidden="true" /><span v-if="!sidebarCollapsed">Accounts</span>
          </RouterLink>
          <RouterLink to="/syntwin/workspace" aria-label="Student workspace" title="Student workspace">
            <ArrowLeft :size="20" aria-hidden="true" /><span v-if="!sidebarCollapsed">Student workspace</span>
          </RouterLink>
        </div>
      </nav>
    </aside>
    <main>
      <header v-if="showReview" class="admin-workspace-heading">
        <div><p>SynTwin Administration</p><h1>Management console</h1></div>
      </header>
      <SynTwinAdminAccounts v-if="showAdminAccounts" :dark="darkWorkspace" />
      <section v-if="!showReview" v-show="currentPanel === 'overview'" id="overview" class="workspace-overview overview-v2" aria-labelledby="overview-heading">
        <header class="overview-header">
          <div>
            <p class="overview-context">UTM · Building N28</p>
            <h1 id="overview-heading">{{ 'Workspace overview' }}</h1>
            <p>Find available classrooms and manage your bookings.</p>
          </div>
          <div class="overview-links">
            <RouterLink class="primary" :to="{ hash: '#booking' }">{{ 'New booking' }} <ArrowRight :size="16" /></RouterLink>
            <RouterLink class="review-toggle" :to="{ hash: '#digital-twin' }">Digital Twin</RouterLink>
          </div>
        </header>
        <aside v-if="!syntwinAccount?.ready" class="module-panel profile-prompt">
          <div><strong>{{ 'Complete your profile' }}</strong><p>{{ 'You can explore the workspace now. Add your student details and acknowledge the agreement before making a booking.' }}</p></div>
          <RouterLink class="review-toggle" :to="{ hash: '#profile' }">{{ 'My profile' }}</RouterLink>
        </aside>
        <section id="availability" class="overview-panel availability-panel" :aria-busy="loading">
          <div class="overview-panel-heading">
            <div>
              <h2>{{ 'Classroom availability' }}</h2>
              <p><template v-if="buildings.length">{{ buildings.join(' · ') }} · </template>{{ 'Scheduled availability' }} (MYT)</p>
            </div>
            <div class="overview-date">
              <label><span class="sr-only">{{ 'Availability date' }}</span><input v-model="date" type="date" :min="today" /></label>
              <button class="review-toggle" :disabled="loading || !dateValid" @click="refreshAvailability">{{ (loading ? 'Loading availability…' : 'Refresh') }}</button>
            </div>
          </div>
          <p v-if="availabilityInterrupted" role="alert">{{ 'Classroom availability could not be refreshed. Use Refresh to try again.' }}</p>
          <p v-else-if="!dateValid" role="status">{{ 'Choose today or a future date.' }}</p>
          <p v-else-if="!overviewReady" role="status">{{ 'Loading availability…' }}</p>
          <dl class="overview-totals">
            <div><dt><span class="metric-icon"><Building2 :size="16" aria-hidden="true" /></span>{{ 'Total classrooms' }}</dt><dd>{{ overviewReady ? rooms.length : '—' }}</dd></div>
            <div><dt><span class="metric-icon"><CalendarDays :size="16" aria-hidden="true" /></span>{{ 'Whole room available' }}</dt><dd>{{ overviewReady ? facilityCounts.whole : '—' }}</dd></div>
            <div><dt><span class="metric-icon"><Armchair :size="16" aria-hidden="true" /></span>{{ 'Classrooms with free seats' }}</dt><dd>{{ overviewReady ? facilityCounts.shared : '—' }}</dd></div>
            <div><dt><span class="metric-icon"><Clock3 :size="16" aria-hidden="true" /></span>{{ 'No bookable slots' }}</dt><dd>{{ overviewReady ? facilityCounts.closed : '—' }}</dd></div>
          </dl>
          <p class="availability-note">{{ 'Counts show remaining bookable slots on the selected date. A classroom may support both booking types. Live occupancy is unavailable.' }}</p>
        </section>
        <section v-if="overviewReady && announcements.length" class="overview-panel">
          <h2>{{ 'Facility announcements' }}</h2>
          <ul class="module-list"><li v-for="notice in announcements" :key="notice.id"><div><strong>{{ notice.title }}</strong><p>{{ notice.message }}</p></div></li></ul>
        </section>
        <div class="overview-split">
          <section class="overview-panel">
            <div class="overview-panel-heading">
              <h2>{{ 'Digital Twin preview' }}</h2>
              <button class="review-toggle" @click="openPreviewMap"><Maximize2 :size="14" aria-hidden="true" /> {{ 'Open full map' }}</button>
            </div>
            <div v-if="floorOptions.length" class="overview-date">
              <label>{{ 'Floor' }}
                <select v-model="floor">
                  <option value="">{{ 'All floors' }}</option>
                  <option v-for="item in floorOptions" :key="item">{{ item }}</option>
                </select>
              </label>
            </div>
            <template v-if="overviewReady && previewRoom">
              <SynTwinSpatialMap v-if="currentPanel === 'overview'" compact :building="previewRoom.building"
                :regions="mapRooms.map(item => ({
                  id: item.id, name: item.name, seats: item.seats,
                  bookable: !!(item.whole.length || item.shared.length),
                  status: item.whole.length || item.shared.length ? 'Bookable' : 'No bookable slots',
                }))" :selected="previewRoom.id" :context="date + ' · Daily availability'" @select="roomId = $event" />
              <div class="preview-room" aria-live="polite">
                <strong>{{ previewRoom.name }}</strong> · {{ previewRoom.seats }} {{ 'seats' }}
                <p v-if="previewRoom.whole.length">{{ 'Whole classroom' }} · {{ previewRoom.whole.map(slot => timeRange(slot.time)).join(', ') }} MYT</p>
                <p v-if="previewRoom.shared.length">{{ 'Individual seat' }} · {{ previewRoom.shared.map(slot => timeRange(slot.time)).join(', ') }} MYT</p>
                <p v-if="!previewRoom.whole.length && !previewRoom.shared.length">{{ 'No bookable slots' }}</p>
              </div>
            </template>
            <p v-else>{{ 'Availability is currently unknown.' }}</p>
          </section>
          <section class="overview-panel">
            <div class="overview-panel-heading"><h2>Today's schedule</h2><RouterLink :to="{ hash: '#schedule' }" @click="scheduleDate = today">Full schedule</RouterLink></div>
            <p>{{ new Intl.DateTimeFormat('en-GB', { dateStyle: 'full', timeZone: 'Asia/Kuala_Lumpur' }).format(new Date(today + 'T12:00:00+08:00')) }}</p>
            <p v-if="requestsError" role="alert">{{ requestsError }} <button class="review-toggle" @click="refreshRequests">Retry</button></p>
            <p v-else-if="!requestsLoaded" role="status">Loading schedule…</p>
            <p v-else-if="!todaySchedule.length" class="overview-empty"><CalendarDays :size="18" aria-hidden="true" /> No pending or confirmed bookings today.</p>
            <ol v-else class="schedule-timeline">
              <li v-for="item in todaySchedule" :key="item.id">
                <small>{{ timeRange(item.time) }} MYT</small>
                <strong>{{ item.roomName }}<span v-if="item.seat"> · {{ 'Seat' }} {{ item.seat }}</span></strong>
                <span class="status" :data-status="item.status">{{ (item.status === 'Approved' ? 'Confirmed reservation' : 'Pending request') }}</span>
              </li>
            </ol>
          </section>
        </div>
        <section class="overview-panel">
          <div class="overview-panel-heading"><h2>{{ 'Recent bookings' }}</h2><RouterLink :to="{ hash: '#requests' }">{{ 'My bookings' }}</RouterLink></div>
          <p v-if="requestsError" role="alert">{{ requestsError }}</p>
          <p v-else-if="!requestsLoaded" role="status">Loading bookings…</p>
          <p v-else-if="!reservations.length" class="overview-empty"><ClipboardList :size="18" aria-hidden="true" /> Your recent bookings will appear here.</p>
          <div v-else class="overview-table" tabindex="0" :aria-label="'Recent bookings'"><table>
            <thead><tr><th scope="col">Classroom</th><th scope="col">Date and time (MYT)</th><th scope="col">Type</th><th scope="col">{{ 'Status' }}</th><th scope="col">{{ 'Details' }}</th></tr></thead>
            <tbody><tr v-for="item in reservations.slice(0, 5)" :key="item.id">
              <th scope="row">{{ item.roomName }}</th><td>{{ item.date }} · {{ timeRange(item.time) }}</td><td>{{ item.seat === null ? 'Whole classroom' : 'Seat' + ' ' + item.seat }}</td><td><span class="status" :data-status="item.status">{{ (item.status) }}</span></td><td><button class="review-toggle" @click="openRecentBooking(item)">{{ 'View details' }}</button></td>
            </tr></tbody>
          </table></div>
        </section>
      </section>
      <section v-if="!showReview && currentPanel === 'digital-twin'" id="digital-twin" class="digital-explorer" :aria-busy="loading">
        <header class="explorer-heading">
          <div><p class="twin-location">Facilities / {{ explorerBuilding || 'Campus' }}</p><h1>3D Digital Twin</h1>
            <p>Inspect classrooms and manage scheduled availability.</p></div>
          <span v-if="explorerBuilding" class="explorer-building"><Building2 :size="16" aria-hidden="true" /> {{ explorerBuilding }}</span>
        </header>
        <div class="explorer-toolbar">
          <label v-if="buildings.length > 1">{{ 'Building' }}
            <select :value="explorerBuilding" @change="twinBuilding = ($event.target as HTMLSelectElement).value; changeTwinBuilding()">
              <option v-for="item in buildings" :key="item">{{ item }}</option>
            </select>
          </label>
          <label v-if="explorerFloors.length">{{ 'Floor' }}
            <select v-model="twinFloor"><option value="">{{ 'All floors' }}</option><option v-for="item in explorerFloors" :key="item">{{ item }}</option></select>
          </label>
          <label>{{ 'Date' }} <input v-model="date" type="date" :min="today" /></label>
          <label>{{ 'Time' }} (MYT)
            <select v-model="twinTime" :disabled="!overviewReady || !times.length" @change="twinPlayback?.stop()">
              <option v-for="slot in times" :key="slot" :value="slot">{{ timeRange(slot) }}</option>
            </select>
          </label>
          <button class="review-toggle" type="button" :disabled="loading || !dateValid" @click="refreshAvailability">{{ loading ? 'Refreshing…' : 'Refresh' }}</button>
          <p v-if="overviewReady && updatedLabel" class="availability-sync"><Clock3 :size="14" aria-hidden="true" /> Updated {{ updatedLabel }} MYT</p>
        </div>
        <p v-if="availabilityInterrupted" class="explorer-state" role="alert">{{ 'Classroom availability could not be refreshed. Use Refresh to try again.' }}</p>
        <p v-else-if="!dateValid" class="explorer-state" role="status">{{ 'Choose today or a future date.' }}</p>
        <p v-else-if="!overviewReady" class="explorer-state" role="status">{{ 'Loading availability…' }}</p>
        <p v-else-if="!explorerRoom" class="explorer-state" role="status">{{ 'No classrooms are available in this view.' }}</p>
        <template v-if="explorerRoom">
          <dl v-if="overviewReady" class="explorer-counts">
            <div><dt><Building2 :size="16" aria-hidden="true" /> {{ 'Total classrooms' }}</dt><dd>{{ explorerRegions.length }}</dd></div>
            <div><dt><Check :size="16" aria-hidden="true" /> {{ 'Bookable' }}</dt><dd>{{ explorerRegions.filter(item => item.bookable).length }}</dd></div>
            <div><dt><X :size="16" aria-hidden="true" /> {{ 'Unavailable' }}</dt><dd>{{ explorerRegions.filter(item => !item.bookable).length }}</dd></div>
          </dl>
          <SynTwinSchedulePlayback v-if="overviewReady" ref="twinPlayback" :sessions="playbackSessions" :selected="twinTime" :date="date"
            :room-count="explorerRooms.length" :ready="overviewReady" @change="twinTime = $event" />
          <div class="explorer-grid">
            <section class="module-panel explorer-map-panel">
              <div class="explorer-section-head">
                <h2>Building explorer</h2>
                <div class="explorer-switch">
                  <button class="review-toggle" :aria-pressed="twinMode === 'map'" @click="twinMode = 'map'">3D projection</button>
                  <button class="review-toggle" :aria-pressed="twinMode === 'room'" @click="twinPlayback?.stop(); twinMode = 'room'">{{ 'Room view' }}</button>
                </div>
              </div>
              <SynTwinSpatialMap v-if="twinMode === 'map'" :building="explorerBuilding" :regions="explorerRegions"
                :selected="explorerRoom.id" :selected-seat="twinSeat" :context="date + ' · ' + timeRange(twinTime) + ' MYT'" room-action
                @select="twinPlayback?.stop(); roomId = $event" @seat="selectTwinSeat" @inspect="twinPlayback?.stop()" @reserve="continueFromTwin"
                @open="twinPlayback?.stop(); roomId = $event; twinMode = 'room'" />
              <template v-else>
                <div class="room-view-toolbar">
                  <label>{{ 'Classroom' }} <select :value="explorerRoom.id" @change="roomId = ($event.target as HTMLSelectElement).value">
                    <option v-for="item in explorerRooms" :key="item.id" :value="item.id">{{ item.name }}</option>
                  </select></label>
                  <span>{{ timeRange(twinTime) }} MYT</span>
                </div>
                <p v-if="overviewReady && !twinSlot?.shared">{{ 'Seats can be selected during shared booking times.' }}</p>
                <SynTwinSeatMap v-if="overviewReady" :capacity="explorerRoom.seats" :unavailable="twinSlot?.occupied ?? []"
                  :demo-reserved="twinSlot?.demoReserved ?? []" :selected="twinSeat" :can-select="twinCanBook && !!twinSlot?.shared" @select="selectTwinSeat" />
                <p v-if="twinMessage" role="status">{{ twinMessage }}</p>
                <p v-if="twinSeat !== null && !twinSeatAvailable" role="alert">{{ 'This seat is no longer available. Choose another seat.' }}</p>
              </template>
            </section>
            <section class="module-panel explorer-inspector">
              <p class="explorer-caption">{{ 'Selected classroom' }}</p>
              <h2>{{ explorerRoom.name }}</h2>
              <p>{{ explorerRoom.building }}<template v-if="explorerRoom.floor"> · {{ explorerRoom.floor }}</template> · {{ explorerRoom.id.toUpperCase() }} · {{ explorerRoom.seats }} {{ 'seats' }}</p>
              <p v-if="explorerRoom.facilities?.length">{{ explorerRoom.facilities.join(' · ') }}</p>
              <div v-if="overviewReady && twinSeatMetrics" class="twin-capacity">
                <div class="twin-capacity-heading">
                  <h3>Shared seat allocation</h3><strong>{{ twinSeatMetrics.available }} / {{ twinSeatMetrics.capacity }}</strong>
                </div>
                <div class="capacity-track" aria-hidden="true">
                  <span v-if="twinSeatMetrics.available" :style="{ flexGrow: twinSeatMetrics.available }"></span>
                  <span v-if="twinSeatMetrics.reserved" :style="{ flexGrow: twinSeatMetrics.reserved }" data-kind="reserved"></span>
                  <span v-if="twinSeatMetrics.sample" :style="{ flexGrow: twinSeatMetrics.sample }" data-kind="sample"></span>
                </div>
                <ul class="capacity-legend">
                  <li>{{ twinSeatMetrics.available }} available</li><li data-kind="reserved">{{ twinSeatMetrics.reserved }} reserved</li>
                  <li v-if="twinSeatMetrics.sample" data-kind="sample">{{ twinSeatMetrics.sample }} demo holds</li>
                </ul>
              </div>
              <div v-if="overviewReady" class="explorer-booking" aria-live="polite">
                <template v-if="twinCanBook">
                  <template v-if="twinSlot?.shared && twinSeatAvailable">
                    <div class="selected-seat-heading"><Armchair :size="20" aria-hidden="true" /><div><small>{{ 'Selected seat' }}</small><strong>{{ 'Seat' }} {{ String(twinSeat).padStart(2, '0') }}</strong></div></div>
                    <dl class="selected-seat-details">
                      <div><dt>{{ 'Classroom' }}</dt><dd>{{ explorerRoom.name }} · {{ explorerRoom.id.toUpperCase() }}</dd></div>
                      <div><dt>{{ 'Date' }}</dt><dd>{{ date }}</dd></div>
                      <div><dt>{{ 'Time' }}</dt><dd>{{ timeRange(twinTime) }} MYT</dd></div>
                      <div><dt>{{ 'Booking type' }}</dt><dd>{{ 'Individual seat' }}</dd></div>
                    </dl>
                  </template>
                  <template v-else>
                    <strong>{{ (twinSlot?.shared ? 'Individual seat' : 'Whole classroom') }}</strong>
                    <p>{{ timeRange(twinTime) }} MYT</p>
                  </template>
                  <p>{{ 'New bookings are submitted for approval.' }}</p>
                  <button class="primary" @click="continueFromTwin">{{ twinSeatAvailable ? 'Continue with seat' + ' ' + String(twinSeat).padStart(2, '0') : (twinSlot?.shared ? 'Choose a seat' : 'Continue to booking') }} <ArrowRight :size="16" aria-hidden="true" /></button>
                </template>
                <template v-else>
                  <strong class="schedule-unavailable">{{ roomSlotStatus(twinSlot, explorerRoom) }} · {{ timeRange(twinTime) }}</strong>
                  <p v-if="!twinAlternatives.length">No bookable sessions remain on this date.</p>
                </template>
              </div>
              <div v-if="overviewReady && twinAlternatives.length" class="twin-alternatives">
                <h3>Other available sessions</h3>
                <button v-for="alternative in twinAlternatives" :key="alternative.classroom.id + alternative.time"
                  type="button" class="review-toggle" @click="chooseTwinSession(alternative.classroom.id, alternative.time)">
                  <span><strong>{{ alternative.classroom.name }} · {{ timeRange(alternative.time) }}</strong><small>{{ alternative.label }}</small></span>
                  <ArrowRight :size="15" aria-hidden="true" />
                </button>
              </div>
            </section>
          </div>
          <section v-if="overviewReady" class="module-panel twin-schedule" aria-labelledby="twin-schedule-title">
            <header class="explorer-heading">
              <div><h2 id="twin-schedule-title">Classroom schedule</h2><p>Choose a session to load it in the model.</p></div>
              <span>{{ date }} · MYT</span>
            </header>
            <div class="schedule-scroll" role="region" aria-label="Classroom schedule by time" tabindex="0">
              <table>
                <thead><tr><th scope="col">Classroom</th><th v-for="entry in times" :key="entry" scope="col">{{ timeRange(entry) }}</th></tr></thead>
                <tbody><tr v-for="{ classroom, sessions } in twinSchedule" :key="classroom.id">
                  <th scope="row">{{ classroom.name }}</th>
                  <td v-for="session in sessions" :key="session.time">
                    <button type="button" :data-open="session.open" :aria-pressed="explorerRoom.id === classroom.id && twinTime === session.time"
                      :aria-label="classroom.name + ', ' + timeRange(session.time) + ', ' + session.label"
                      @click="chooseTwinSession(classroom.id, session.time)">{{ session.label }}</button>
                  </td>
                </tr></tbody>
              </table>
            </div>
            <p class="explorer-caption">Availability reflects scheduled classes, pending requests and approved bookings.</p>
          </section>
          <section v-if="explorerBuilding === 'N28'" class="module-panel campus-reference" aria-labelledby="twin-campus-heading">
            <h2 id="twin-campus-heading">{{ 'Building information' }}</h2>
            <div class="campus-reference-grid">
              <div class="campus-reference-photos">
                <img src="/assets/utm-n28-exterior.png" :alt="'Exterior of UTM Building N28'" width="1132" height="756" loading="lazy" decoding="async" />
                <img src="/assets/utm-computing-sign.png" :alt="'Faculty of Computing entrance sign'" width="1112" height="686" loading="lazy" decoding="async" />
              </div>
              <div class="campus-reference-data">
                <h3>{{ 'Building' }} N28</h3>
                <p>{{ 'UTM Faculty of Computing' }} · UTM Johor Bahru</p>
                <dl class="building-totals">
                  <div><dt>{{ 'Registered classrooms' }}</dt><dd>{{ rooms.filter(item => item.building === 'N28').length }}</dd></div>
                  <div><dt>{{ 'Registered seats' }}</dt><dd>{{ rooms.filter(item => item.building === 'N28').reduce((sum, item) => sum + item.seats, 0) }}</dd></div>
                </dl>
              </div>
            </div>
          </section>
        </template>
      </section>
      <SynTwinScheduleCalendar v-if="!showReview && currentPanel === 'schedule'" id="schedule"
        v-model="scheduleDate" :today="today" :events="scheduleEvents" :loaded="requestsLoaded" :error="requestsError"
        @details="openScheduleBooking" @retry="refreshRequests" @new-booking="newFromSchedule" />
      <section v-if="!showReview && currentPanel === 'notifications'" id="notifications" class="notification-page" aria-labelledby="notification-heading">
        <header class="new-booking-header">
          <div><h1 id="notification-heading">{{ 'Notifications' }}</h1><p>{{ 'Stay updated on your booking requests.' }}</p></div>
          <button type="button" class="review-toggle notification-read-all" :disabled="!unread || !!requestsError" @click="markFromNotificationList(unreadNotices)">
            <CheckCheck :size="17" aria-hidden="true" /> {{ 'Mark all as read' }}
          </button>
        </header>
        <section class="module-panel notification-panel" :aria-busy="!requestsLoaded && !requestsError">
          <div class="notification-filters" role="group" :aria-label="'Filter notifications'">
            <button type="button" ref="allNoticesButton" class="review-toggle" :aria-pressed="noticeFilter === 'all'" @click="noticeFilter = 'all'">{{ 'All' }}</button>
            <button type="button" ref="unreadFilterButton" class="review-toggle" :aria-pressed="noticeFilter === 'unread'" @click="noticeFilter = 'unread'">{{ 'Unread' }} ({{ unread }})</button>
          </div>
          <p v-if="requestsError" class="outage" role="alert">{{ requestsError }} <button class="review-toggle" @click="refreshRequests">{{ 'Retry' }}</button></p>
          <p v-else-if="!requestsLoaded" class="notification-state" role="status">{{ 'Loading notifications…' }}</p>
          <p v-else-if="!visibleNotices.length" class="notification-state" role="status"><Bell :size="18" aria-hidden="true" /> {{ (noticeFilter === 'unread' ? 'You are all caught up.' : 'No booking updates yet.') }}</p>
          <ul v-else class="notification-list">
            <li v-for="item in visibleNotices" :key="item.key" :data-unread="noticeUnread(item)">
              <span class="notification-icon" :data-status="item.status"><component :is="noticeTypes[item.status].icon" :size="20" aria-hidden="true" /></span>
              <div class="notification-body">
                <div class="notification-item-head">
                  <h2>{{ (noticeTypes[item.status].title) }} <span v-if="noticeUnread(item)" class="unread-dot"><span class="sr-only">{{ 'Unread' }}</span></span></h2>
                  <time :datetime="item.at.replace(' ', 'T') + 'Z'">{{ activityTime(item.at) }} MYT</time>
                </div>
                <p>{{ (noticeTypes[item.status].description) }}</p>
                <p class="notification-booking">{{ item.booking.roomName }} · {{ item.booking.building }} · {{ bookingDate(item.date) }} · {{ timeRange(item.time) }} MYT</p>
                <div class="notification-actions">
                  <button type="button" class="review-toggle" :disabled="pending" @click="openNotice(item)">{{ 'View booking' }} <ArrowRight :size="15" aria-hidden="true" /></button>
                  <button v-if="noticeUnread(item)" type="button" class="review-toggle" @click="markFromNotificationList([item])">{{ 'Mark as read' }}</button>
                </div>
              </div>
            </li>
          </ul>
        </section>
      </section>
      <SynTwinProfile v-if="!showReview && currentPanel === 'profile' && syntwinAccount" id="profile" />
      <section v-if="!showReview && currentPanel === 'settings'" id="settings" class="workspace-settings" aria-labelledby="settings-heading">
        <header class="new-booking-header">
          <div><h1 id="settings-heading">Settings</h1><p>Your workspace preferences are saved in this browser.</p></div>
        </header>
        <section class="module-panel settings-panel" aria-labelledby="appearance-heading">
          <h2 id="appearance-heading">Appearance</h2>
          <p>Choose a theme for your workspace.</p>
          <div class="appearance-choices" role="group" aria-labelledby="appearance-heading">
            <button v-for="item in appearanceChoices" :key="item.value" type="button" class="review-toggle"
              :aria-pressed="preferences.appearance === item.value" @click="preferences.appearance = item.value">
              <component :is="item.icon" :size="19" aria-hidden="true" /> {{ item.label }}
              <Check v-if="preferences.appearance === item.value" :size="16" aria-hidden="true" />
            </button>
          </div>
        </section>
        <section class="module-panel settings-panel" aria-labelledby="display-heading">
          <h2 id="display-heading">Display and notifications</h2>
          <label class="settings-row">
            <span><strong>Compact navigation</strong><small>Reduce spacing between sidebar groups.</small></span>
            <input v-model="preferences.compact" type="checkbox" />
          </label>
          <label class="settings-row">
            <span><strong>Unread notification count</strong><small>Show the count on the header bell and sidebar.</small></span>
            <input v-model="preferences.showBadge" type="checkbox" />
          </label>
        </section>
        <section class="module-panel settings-panel" aria-labelledby="privacy-heading">
          <h2 id="privacy-heading">Privacy</h2>
          <div class="settings-row">
            <span><strong>Cookie preferences</strong><small>Review or change your cookie choice.</small></span>
            <button class="review-toggle" type="button" @click="openCookiePreferences">Manage cookies</button>
          </div>
        </section>
      </section>
      <section v-if="!showReview && currentPanel === 'feedback'" id="feedback" class="module-panel">
        <h1>Feedback</h1>
        <p>Describe the issue or suggestion. Continue in your email app to send it to the project owner.</p>
        <label class="feedback-editor">Your feedback <textarea v-model="feedback" rows="6" maxlength="2000"></textarea></label>
        <a v-if="feedback.trim()" class="primary" :href="feedbackLink">Open email draft</a>
      </section>
      <section v-if="!showReview" v-show="currentPanel === 'booking'" id="booking" class="new-booking" aria-labelledby="booking-heading">
        <header class="new-booking-header">
          <div><h1 id="booking-heading" ref="bookingHeading" tabindex="-1">{{ 'New booking' }}</h1>
            <p>{{ 'Reserve a classroom or an individual seat.' }}</p></div>
          <button v-if="!receipt" class="review-toggle" type="button" :disabled="loading || pending || !dateValid" @click="refreshAvailability">{{ 'Refresh availability' }}</button>
        </header>
        <ol class="booking-progress" :aria-label="'Booking progress'">
          <li v-for="(step, index) in bookingSteps" :key="step" :aria-current="bookingStep === index ? 'step' : undefined" :data-complete="bookingStep > index">
            <span aria-hidden="true"><Check v-if="bookingStep > index" :size="14" />{{ bookingStep > index ? '' : index + 1 }}</span>{{ (step) }}
          </li>
        </ol>
        <section v-if="receipt" class="module-panel booking-receipt">
          <h2 ref="receiptHeading" tabindex="-1"><Check :size="22" aria-hidden="true" /> {{ 'Booking request submitted' }}</h2>
          <p>{{ 'Your booking will be confirmed after approval.' }}</p>
          <dl class="booking-facts">
            <div><dt>{{ 'Reference' }}</dt><dd>{{ receipt.id }}</dd></div>
            <div><dt>{{ 'Classroom' }}</dt><dd>{{ receipt.roomName }} · {{ receipt.building }}</dd></div>
            <div><dt>{{ 'Date and time' }}</dt><dd>{{ receipt.date }} · {{ timeRange(receipt.time) }} MYT</dd></div>
            <div><dt>{{ 'Booking type' }}</dt><dd>{{ receipt.seat === null ? 'Whole classroom' : 'Individual seat' + ' · ' + receipt.seat }}</dd></div>
            <div><dt>{{ 'Approval status' }}</dt><dd><span class="status" :data-status="receipt.status">{{ (receipt.status) }}</span></dd></div>
          </dl>
          <div class="booking-receipt-actions">
            <RouterLink class="primary" :to="{ hash: '#requests' }" @click="receipt = null">{{ 'My bookings' }} <ArrowRight :size="16" /></RouterLink>
            <button class="review-toggle" :disabled="pending" @click="startAnotherBooking">{{ 'New booking' }}</button>
          </div>
        </section>
        <template v-else>
          <div v-if="availabilityInterrupted" class="outage" role="alert">
            <div><strong>{{ 'Availability could not be refreshed' }}</strong><p>{{ 'Retry to continue with your current selection.' }}</p></div>
            <button class="review-toggle" type="button" @click="refreshAvailability" :disabled="loading">{{ 'Retry' }}</button>
          </div>
          <p v-if="bookingError" class="outage" role="alert">{{ bookingError }}</p>
          <form class="new-booking-grid" :aria-busy="pending" @submit.prevent="book">
            <section v-if="confirming" class="module-panel booking-review">
              <h2 ref="reviewHeading" tabindex="-1">{{ 'Review booking details' }}</h2>
              <p>{{ 'Check the classroom, date and time before submitting your request.' }}</p>
              <p v-if="!canBook" class="outage" role="alert">{{ 'Availability changed. Return to selection to choose another time or seat.' }}</p>
              <button type="button" class="review-toggle" :disabled="pending" @click="backToSelection">{{ 'Back to selection' }}</button>
            </section>
            <div v-else class="module-panel booking-controls">
              <fieldset class="booking-inputs" :disabled="pending">
                <fieldset class="booking-choice">
                  <legend>{{ 'Booking type' }}</legend>
                  <div class="booking-choice-grid">
                    <label :data-active="mode === 'room'"><input v-model="mode" type="radio" value="room" /><Building2 :size="18" aria-hidden="true" /><strong>{{ 'Whole classroom' }}</strong></label>
                    <label :data-active="mode === 'seat'"><input v-model="mode" type="radio" value="seat" /><Armchair :size="18" aria-hidden="true" /><strong>{{ 'Individual seat' }}</strong></label>
                  </div>
                </fieldset>
                <fieldset class="booking-choice">
                  <legend>{{ 'Select classroom' }}</legend>
                  <div v-if="buildings.length > 1 || rooms.length > 6 || query" class="twin-filters booking-filters">
                    <label v-if="buildings.length > 1">{{ 'Building' }}<select v-model="building"><option value="">{{ 'All buildings' }}</option><option v-for="item in buildings" :key="item">{{ item }}</option></select></label>
                    <label v-if="rooms.length > 6 || query">{{ 'Search classrooms' }}<input v-model="query" type="search" /></label>
                  </div>
                  <div v-if="visibleRooms.length" class="booking-choice-grid">
                    <button v-for="candidate in visibleRooms" :key="candidate.id" type="button" :aria-pressed="roomId === candidate.id" @click="roomId = candidate.id">
                      <Building2 :size="17" aria-hidden="true" /><strong>{{ candidate.name }}</strong>
                      <small>{{ candidate.building }} · {{ candidate.seats }} {{ 'seats' }}</small>
                      <span class="room-status" :data-state="roomAvailability(candidate)">{{ (roomAvailability(candidate)) }}</span>
                    </button>
                  </div>
                  <p v-else role="status">{{ (loading ? 'Loading classroom availability…' : availabilityInterrupted ? 'Classroom data is unavailable.' : 'No classrooms match your filters.') }}</p>
                </fieldset>
                <fieldset class="booking-choice">
                  <legend>{{ 'Select time slot' }} · MYT</legend>
                  <label class="date-label">{{ 'Date' }} <input v-model="date" type="date" :min="today" required /></label>
                  <p v-if="!dateValid" role="status">{{ 'Choose today or a future date.' }}</p>
                  <p v-else-if="lastLoadedDay !== date && !availabilityInterrupted" role="status">{{ 'Loading availability…' }}</p>
                  <div v-else-if="!availabilityInterrupted && room" class="schedule-list booking-slots">
                    <button v-for="slot in times" :key="slot" type="button" :disabled="!slotAvailable(slot)" :aria-pressed="time === slot" @click="chooseTime(slot)">
                      <component :is="time === slot && slotAvailable(slot) ? Check : slotAvailable(slot) ? CalendarDays : X" :size="17" aria-hidden="true" />
                      <span><strong>{{ timeRange(slot) }}</strong><small>{{ describeSlot(slot) }}</small></span>
                    </button>
                  </div>
                </fieldset>
                <p v-if="selectionConflict" class="outage" role="status">{{ 'Availability changed. Choose another time or seat.' }}</p>
                <fieldset v-if="mode === 'seat' && time && room" class="booking-choice">
                  <legend>{{ 'Choose your seat' }}</legend>
                  <SynTwinSeatMap :capacity="room.seats" :unavailable="[...selectedStatus.occupied]"
                    :demo-reserved="slots.find(item => item.room === roomId && item.time === time)?.demoReserved ?? []"
                    :selected="seat" :can-select="slotAvailable(time)" @select="seat = $event" />
                </fieldset>
              </fieldset>
            </div>
            <aside class="module-panel booking-summary-panel" aria-labelledby="booking-summary-heading">
              <h2 id="booking-summary-heading">{{ 'Booking summary' }}</h2>
              <dl class="booking-facts">
                <div><dt>{{ 'Classroom' }}</dt><dd>{{ room?.name || '—' }}</dd></div>
                <div><dt>{{ 'Building' }}</dt><dd>{{ room?.building || '—' }}</dd></div>
                <div><dt>{{ 'Booking type' }}</dt><dd>{{ (mode === 'room' ? 'Whole classroom' : 'Individual seat') }}</dd></div>
                <div><dt>{{ 'Date' }}</dt><dd>{{ date || '—' }}</dd></div>
                <div><dt>{{ 'Time' }}</dt><dd>{{ time ? selectedTime + ' MYT' : 'Not selected' }}</dd></div>
                <div v-if="mode === 'seat'"><dt>{{ 'Seat' }}</dt><dd>{{ seat ?? 'Not selected' }}</dd></div>
                <div><dt>{{ 'Approval' }}</dt><dd>{{ 'Required' }}</dd></div>
              </dl>
              <p>{{ 'Your booking will be confirmed after approval.' }}</p>
              <template v-if="confirming && !syntwinAccount?.ready">
                <p>{{ 'Complete your profile and agreement before submitting.' }}</p>
                <RouterLink class="primary" :to="{ hash: '#profile', query: { next: 'booking' } }">{{ 'Complete your profile' }} <ArrowRight :size="17" aria-hidden="true" /></RouterLink>
              </template>
              <button v-else class="primary" type="submit" :disabled="pending || !canBook">{{ (pending ? 'Submitting…' : confirming ? 'Confirm and submit' : 'Review booking') }} <ArrowRight :size="17" aria-hidden="true" /></button>
            </aside>
          </form>
        </template>
      </section>
      <section v-show="(showReview && !showAdminAccounts) || (!showReview && currentPanel === 'requests')" id="requests" class="bookings-page" aria-labelledby="requests-heading">
        <header class="new-booking-header">
          <div><component :is="showReview ? 'h2' : 'h1'" id="requests-heading">{{ showReview ? 'Booking review' : 'My bookings' }}</component>
            <p>{{ (showReview ? 'Review classroom and seat requests.' : 'Manage your reservations and track approval status.') }}</p></div>
          <RouterLink v-if="!showReview" class="primary" :to="{ hash: '#booking' }" @click="receipt = null"><Plus :size="17" aria-hidden="true" /> {{ 'New booking' }}</RouterLink>
        </header>
        <p v-if="showReview && message" class="feedback" role="status">{{ message }}</p>
        <div class="booking-status-filters" role="group" :aria-label="'Filter by status'">
          <button v-for="status in bookingStatuses" :key="status" type="button" :aria-pressed="bookingStatus === status" @click="bookingStatus = bookingStatus === status ? '' : status">
            <span class="status" :data-status="status"><component :is="statusIcons[status]" :size="15" aria-hidden="true" /> {{ (status) }}</span>
            <strong>{{ requestsLoaded && !requestsError ? bookingCounts[status] : '—' }}</strong>
          </button>
        </div>
        <section class="module-panel bookings-history" :aria-busy="!requestsLoaded && !requestsError">
          <div class="overview-panel-heading"><h2>{{ (showReview ? 'Requests' : 'Booking history') }}</h2></div>
          <div class="module-fields bookings-filters">
            <label>{{ 'Search bookings' }} <input v-model="bookingSearch" type="search" :placeholder="showReview ? 'Classroom, requester or reference' : 'Classroom, date or reference'" /></label>
            <label>{{ 'Status' }} <select v-model="bookingStatus"><option value="">{{ 'All statuses' }}</option><option v-for="status in bookingStatuses" :key="status" :value="status">{{ (status) }}</option></select></label>
            <label>{{ 'Sort by date' }} <select v-model="bookingSort"><option value="newest">{{ 'Newest first' }}</option><option value="oldest">{{ 'Oldest first' }}</option></select></label>
          </div>
          <div v-if="requestsError" class="outage" role="alert">{{ requestsError }} <button type="button" class="review-toggle" @click="refreshRequests">{{ 'Retry' }}</button></div>
          <p v-else-if="!requestsLoaded" role="status">{{ 'Loading bookings…' }}</p>
          <p v-else-if="!reservations.length" class="overview-empty">{{ (showReview ? 'No requests to review' : 'No booking requests yet') }}</p>
          <div v-else-if="!filteredBookings.length" class="overview-empty" role="status">{{ 'No bookings match these filters.' }}
            <button class="review-toggle" @click="bookingSearch = ''; bookingStatus = ''">{{ 'Reset filters' }}</button>
          </div>
          <template v-else>
            <div class="bookings-table overview-table" tabindex="0" :aria-label="'Booking history'">
              <table>
                <thead><tr><th scope="col">{{ 'Classroom' }}</th><th scope="col">{{ 'Date and time' }} (MYT)</th><th scope="col">{{ 'Status' }}</th><th scope="col">{{ 'Actions' }}</th></tr></thead>
                <tbody><tr v-for="item in filteredBookings" :key="item.id">
                  <th scope="row">{{ item.roomName }}<small>{{ item.building }} · {{ bookingType(item) }}<template v-if="showReview && item.requester"> · {{ item.requester }}</template></small></th>
                  <td>{{ bookingDate(item.date) }}<small>{{ timeRange(item.time) }} MYT</small></td>
                  <td><span class="status" :data-status="item.status">{{ (item.status) }}</span></td>
                  <td><button class="review-toggle" type="button" :disabled="pending" @click="toggleDetails(item)">{{ 'View details' }}</button></td>
                </tr></tbody>
              </table>
            </div>
            <ul class="bookings-mobile">
              <li v-for="item in filteredBookings" :key="item.id">
                <div class="overview-panel-heading"><strong>{{ item.roomName }}</strong><span class="status" :data-status="item.status">{{ (item.status) }}</span></div>
                <small>{{ item.building }} · {{ bookingType(item) }}<template v-if="showReview && item.requester"> · {{ item.requester }}</template></small>
                <p>{{ bookingDate(item.date) }} · {{ timeRange(item.time) }} MYT</p>
                <button class="review-toggle" type="button" :disabled="pending" @click="toggleDetails(item)">{{ 'View details' }}</button>
              </li>
            </ul>
            <p class="bookings-count" role="status">{{ filteredBookings.length }} / {{ reservations.length }} {{ 'Bookings' }}</p>
          </template>
        </section>
      </section>
      <dialog ref="bookingDrawer" class="booking-drawer" aria-labelledby="drawer-heading" @close="closeBookingDrawer" @cancel="pending && $event.preventDefault()">
        <header class="drawer-header">
          <h2 id="drawer-heading">{{ 'Booking details' }}</h2>
          <button type="button" class="review-toggle" :aria-label="'Close'" :disabled="pending" @click="bookingDrawer?.close()"><X :size="18" aria-hidden="true" /></button>
        </header>
        <div v-if="activeRequest" class="drawer-content">
          <div class="overview-panel-heading"><h3>{{ activeRequest.roomName }}</h3><span class="status" :data-status="activeRequest.status">{{ (activeRequest.status) }}</span></div>
          <dl class="booking-facts">
            <div><dt>{{ 'Reference' }}</dt><dd>{{ activeRequest.id }}</dd></div>
            <div><dt>{{ 'Building' }}</dt><dd>{{ activeRequest.building }}</dd></div>
            <div><dt>{{ 'Booking type' }}</dt><dd>{{ bookingType(activeRequest) }}</dd></div>
            <div><dt>{{ 'Date and time' }}</dt><dd>{{ bookingDate(activeRequest.date) }} · {{ timeRange(activeRequest.time) }} MYT</dd></div>
          </dl>
          <p v-if="bookingDetails?.rejectionReason">{{ 'Rejection reason' }} · {{ bookingDetails.rejectionReason }}</p>
          <h3>{{ 'Booking activity' }}</h3>
          <p v-if="detailsLoading" role="status">{{ 'Loading booking activity…' }}</p>
          <p v-else-if="detailsError" class="outage" role="alert">{{ detailsError }} <button class="review-toggle" @click="loadDetails(activeRequest.id)">{{ 'Retry' }}</button></p>
          <ol v-else-if="bookingDetails?.activity?.length" class="schedule-timeline">
            <li v-for="(event, index) in bookingDetails.activity" :key="index">
              <strong>{{ (event.type) }}</strong><small>{{ activityTime(event.at) }} MYT</small>
              <small v-if="event.previousDate && event.previousTime">{{ 'Previous time' }} · {{ bookingDate(event.previousDate) }} · {{ timeRange(event.previousTime) }} MYT</small>
            </li>
          </ol>
          <div v-if="!showReview && activeRequest.canManage && !action" class="detail-actions">
            <button type="button" class="review-toggle" :disabled="pending" @click="beginMove(activeRequest)">{{ 'Reschedule' }}</button>
            <button type="button" class="review-toggle cancel-action" :disabled="pending" @click="actionMessage = ''; action = 'cancel'">{{ 'Cancel booking' }}</button>
          </div>
          <template v-if="action === 'move' && activeRequest.canManage">
            <p>{{ 'Your classroom and seat stay the same. The new time will require approval.' }}</p>
            <div class="move-fields">
              <label>{{ 'New date' }}<input v-model="moveDate" type="date" :min="today" :disabled="pending" /></label>
              <label>{{ 'New time' }} (MYT)<select v-model="moveTime" :disabled="pending || moveLoading"><option value="">{{ (moveLoading ? 'Loading…' : 'Select an available time') }}</option><option v-for="slot in moveChoices" :key="slot.time" :value="slot.time">{{ timeRange(slot.time) }}</option></select></label>
            </div>
            <p v-if="manageableDates && !moveLoading && !moveChoices.length && !actionMessage" role="status">{{ 'No other times are available on this date.' }}</p>
          </template>
          <p v-if="action === 'cancel' && activeRequest.canManage" class="outage" role="status">{{ 'Cancel this booking and release the reserved classroom or seat?' }}</p>
          <div v-if="action && activeRequest.canManage" class="detail-actions">
            <button type="button" class="review-toggle" :disabled="pending" @click="action = ''; actionMessage = ''">{{ 'Back' }}</button>
            <button type="button" class="review-toggle" :class="{ 'cancel-action': action === 'cancel' }" :disabled="pending || (action === 'move' && (!moveTime || moveLoading))" @click="changeBooking(activeRequest)">{{ (pending ? 'Saving…' : action === 'cancel' ? 'Confirm cancellation' : 'Confirm new time') }}</button>
          </div>
          <p v-if="actionMessage" class="feedback drawer-feedback" role="status">{{ (actionMessage) }}</p>
          <p v-if="showReview && activeRequest.status === 'Pending' && !activeRequest.canDecide">Your own requests require review by another administrator.</p>
          <div v-if="showReview && activeRequest.canDecide" class="detail-actions review-actions">
            <button type="button" :disabled="pending" @click="review(activeRequest, 'Approved'); bookingDrawer?.close()">{{ 'Approve' }}</button>
            <button type="button" :disabled="pending" @click="review(activeRequest, 'Declined'); bookingDrawer?.close()">{{ 'Decline' }}</button>
          </div>
        </div>
      </dialog>
    </main>
  </div>
  <footer class="workspace-footer">
      <div class="sidebar-controls">
        <button type="button" :aria-expanded="!sidebarCollapsed" aria-controls="workspace-navigation" :aria-label="sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'" :title="sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'" @click="sidebarCollapsed = !sidebarCollapsed">
          <PanelLeftOpen v-if="sidebarCollapsed" :size="19" aria-hidden="true" />
          <PanelLeftClose v-else :size="19" aria-hidden="true" />
        </button>
      </div>
    <div class="workspace-footer-inner">
      <nav aria-label="Workspace footer">
        <RouterLink to="/syntwin/help">{{ 'Help center' }}</RouterLink>
        <RouterLink to="/syntwin/workspace#feedback">{{ 'Feedback' }}</RouterLink>
        <RouterLink to="/#disclaimer">{{ 'Disclaimer' }}</RouterLink>
        <button type="button" @click="openCookiePreferences"><SlidersHorizontal :size="15" aria-hidden="true" /> {{ 'Cookie preferences' }}</button>
      </nav>
      <span class="footer-brand">SynTwin</span>
    </div>
  </footer>
</div>
</template>
<style scoped>
.admin-workspace-heading{display:flex;align-items:center;justify-content:space-between;margin-bottom:24px;padding-bottom:16px;border-bottom:1px solid var(--line)}
.admin-workspace-heading h1{margin:0;font-size:clamp(1.5rem,3vw,2rem);font-weight:700;line-height:1.25}
.admin-workspace-heading p{margin:0 0 4px;color:var(--muted);font-size:.875rem;font-weight:600}
.new-booking-header h2{font-size:1.5rem;font-weight:700;margin:0;line-height:1.25}

.syntwin{background:#f6f8fb;color:#101c2b;font:16px/1.55 system-ui,sans-serif;min-height:100vh;--blue:#174ab9;--line:#dce3ed;--muted:#47586f}
.wrap{width:min(1152px,calc(100% - 48px));margin-inline:auto}
.site-header{background:#fff;border-bottom:1px solid var(--line)}
.navigation,.brand,nav,.nav-action,.primary,.footer{display:flex;align-items:center}
.navigation,.footer{justify-content:space-between}
.navigation{min-height:70px;gap:16px}.brand{font-weight:800;font-size:21px;gap:10px;letter-spacing:-.04em}
nav{gap:25px;font-size:14px;font-weight:650}.syntwin a{color:inherit;text-decoration:none}.syntwin a:hover{text-decoration:underline}.nav-action{gap:6px}.syntwin :is(a,button,input):focus-visible{outline:3px solid #638bf2;outline-offset:4px}
.hero{background:#0b192d;color:white}.hero-grid{display:grid;grid-template-columns:1.05fr 1fr;gap:60px;align-items:center;padding-block:76px}
.eyebrow{color:#b4cdfd;font-size:12px;font-weight:750;letter-spacing:.12em;margin:0 0 22px}.eyebrow span{display:inline-block;background:#89aeff;width:8px;height:8px;border-radius:50%;margin-right:8px}
.syntwin h1,.syntwin h2,.syntwin h3{font-weight:780;letter-spacing:-.045em;line-height:1.08;margin:0}
h1{font-size:clamp(48px,6.5vw,89px)}h2{font-size:clamp(32px,4vw,44px)}h3{font-size:25px}
.intro{color:#c6d3e8;max-width:39ch;margin:24px 0 28px;font-size:18px}
.syntwin .primary{display:inline-flex;justify-content:center;gap:10px;background:var(--blue);color:#fff;padding:12px 16px;border:0;border-radius:8px;font-weight:750;cursor:pointer}.hero .primary{background:#e9f0ff;color:#122d64}.primary:disabled{opacity:.55;cursor:not-allowed}
.hero-plan{margin:0;border:1px solid #3b5070;border-radius:14px;padding:18px;background:#111f34}
figcaption,.hero-legend{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;font-size:13px;color:#d6e3f8}figcaption>span:first-child,.hero-legend span,.entry,.location{display:flex;align-items:center;gap:6px}.plan-label{font-size:10px;letter-spacing:.1em;color:#a7bade}
.blueprint{margin-block:15px;padding:18px;border:1px solid #466089;border-radius:8px;background-color:#0d1c31;background-image:linear-gradient(#334a6a55 1px,transparent 1px),linear-gradient(90deg,#334a6a55 1px,transparent 1px);background-size:20px 20px}
.screen,.seat-front{text-align:center;border-radius:5px;padding:6px;background:#223c63;color:#dae7ff;font-size:12px}.hero-seats,.seat-grid{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:10px;margin:20px auto;max-width:420px}.hero-seats span{height:25px;border-radius:4px;background:#215551;border:1px solid #69cdb0}.hero-seats .unavailable{background:#552b43;border-color:#e592ad}
.entry{justify-content:end;color:#b8c9e3;font-size:11px}.hero-legend{justify-content:start;gap:18px}.hero-legend i{width:9px;height:9px;border-radius:50%;background:#69cdb0}.hero-legend span+span i{background:#e592ad}
.options,.booking{padding-block:54px 0;scroll-margin-top:12px}.option-grid{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-top:20px}.option-grid article,.booking-form{background:#fff;border:1px solid var(--line);border-radius:12px;padding:24px}.option-icon{display:grid;place-items:center;background:#eaf0ff;color:var(--blue);width:44px;height:44px;border-radius:9px;margin-bottom:16px}
.option-grid p,.demo-note,.location{color:var(--muted)}.option-grid p{margin:8px 0 16px}.option-grid a{display:inline-flex;align-items:center;gap:7px;color:var(--blue);font-weight:750}
.booking-header{display:flex;justify-content:space-between;align-items:end;flex-wrap:wrap;gap:10px;margin-bottom:18px}.location,.demo-note{margin:0;font-size:14px}.location{margin-bottom:5px}
.booking-form{display:grid;gap:21px}.booking-form fieldset{margin:0;padding:0;border:0;min-width:0}.booking-form legend,.date-label{font-weight:750;margin-bottom:7px}.modes label{display:inline-flex;align-items:center;gap:7px;margin:0 20px 5px 0}.modes input{accent-color:var(--blue)}.date-label{display:grid;gap:6px;justify-self:start}.date-label input{border:1px solid var(--line);border-radius:6px;padding:8px 10px;background:#fff;color:#101c2b}
.slots{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}.slots button,.seat-grid button{border:1px solid #9bd2b9;background:#ebf8f0;color:#17583e;border-radius:7px;padding:8px;cursor:pointer}.slots strong,.slots span{display:block}.slots span{font-size:12px}.slots button:disabled,.seat-grid button:disabled{background:#faedf0;border-color:#eac0cb;color:#8a3448;cursor:not-allowed}.slots button[aria-pressed=true],.seat-grid button[aria-pressed=true]{background:#e7efff;border-color:var(--blue);color:#153f99;box-shadow:inset 0 0 0 1px var(--blue)}
.seat-plan{max-width:500px;background:#f6f8fb;border:1px solid var(--line);padding:14px;border-radius:8px}.seat-front{background:#e5edf9;color:#213c66;margin:0}.seat-grid button{min-height:40px;padding:4px}.seat-legend{display:flex;flex-wrap:wrap;gap:8px;margin:0;font-size:12px}.seat-legend span{padding:3px 7px;border-radius:4px;background:#ebf8f0;color:#17583e}.seat-legend span:nth-child(2){background:#faedf0;color:#8a3448}.seat-legend span:nth-child(3){background:#e7efff;color:#153f99}
.confirm{display:flex;align-items:center;flex-wrap:wrap;gap:12px}.confirm p,.feedback{margin:0}.feedback{background:#edf3ff;color:#173b82;padding:10px 12px;border-radius:7px}.footer{border-top:1px solid var(--line);margin-top:48px;padding-block:20px;gap:12px;color:var(--muted);font-size:13px;flex-wrap:wrap}
@media(max-width:760px){.hero-grid,.option-grid{grid-template-columns:1fr}.hero-grid{gap:32px;padding-block:45px}.wrap{width:calc(100% - 32px)}nav{gap:10px}.slots{grid-template-columns:repeat(2,1fr)}}
@media(max-width:370px){.booking-form{padding:14px}}
.room-list{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,290px),1fr));gap:10px}
.room-list label,.request-list article{display:flex;align-items:center;gap:12px;padding:14px;border:1px solid var(--line);border-radius:8px;background:#fff;flex-wrap:wrap}
.room-list label:has(input:checked){border-color:var(--blue);background:#edf3ff}.room-list label>small{margin-left:auto}.room-list input{accent-color:var(--blue)}
.request-list{display:grid;gap:8px}.request-list small,.room-list small{display:block;color:var(--muted)}.status{margin-left:auto;border-radius:20px;padding:4px 10px;background:#fff0d6;color:#734600;font-size:13px;font-weight:700}.status[data-status=Approved]{background:#ebf8f0;color:#17583e}.status[data-status=Declined]{background:#faedf0;color:#8a3448}
.review-actions{display:flex;gap:6px}.review-actions button,.review-toggle{border:1px solid var(--line);border-radius:6px;padding:6px 10px;color:var(--blue);background:#fff;cursor:pointer}.desk{text-align:center;padding:8px 0;background:#e5edf9;border-radius:5px;font-size:12px;color:#213c66}
.workspace{display:grid;grid-template-columns:190px minmax(0,1fr);gap:28px;padding-block:30px 56px}.workspace nav{display:flex;align-items:stretch;flex-direction:column;gap:4px}.workspace nav a{padding:10px 12px;border-radius:6px}.workspace nav a:hover,.workspace nav a:focus-visible{background:#e7efff}.workspace .wrap{width:100%}.workspace .booking{padding-block:0 28px}.workspace-label{font-size:13px;color:#47586f;font-weight:550;letter-spacing:0;border-left:1px solid #dce3ed;padding-left:10px}@media(max-width:760px){.workspace{grid-template-columns:1fr;gap:16px}.workspace nav{flex-direction:row;flex-wrap:wrap}}
.site-header .navigation{width:auto;margin:0;padding-inline:clamp(14px,3vw,32px)}
.workspace-actions{display:flex;align-items:center;gap:14px}.account-email{color:var(--muted);font-size:13px}
.workspace,.workspace.sidebar-collapsed{display:grid;grid-template-columns:224px minmax(0,1fr);gap:0;padding:0;min-height:calc(100vh - 71px)}
.workspace.sidebar-collapsed{grid-template-columns:64px minmax(0,1fr)}
.workspace-sidebar{background:#fff;border-inline-end:1px solid var(--line);display:flex;flex-direction:column}
.workspace-sidebar nav{position:sticky;top:0;max-height:100vh;padding:16px 10px;overflow:auto}
.workspace-sidebar nav a,.sidebar-controls button{display:flex;align-items:center;gap:10px;padding:10px;border-radius:6px;min-height:40px;text-align:left;white-space:nowrap}
.workspace-sidebar svg{flex:none;color:var(--blue)}
.sidebar-controls{border-top:1px solid var(--line);padding:10px}
.sidebar-controls button{width:100%;border:0;background:transparent;cursor:pointer;color:#314661;font-size:14px}
.sidebar-controls button:hover{background:#e7efff}
.sidebar-collapsed .workspace-sidebar nav a,.sidebar-collapsed .sidebar-controls button{justify-content:center;padding-inline:0}
.workspace main{width:min(100%,1280px);padding:clamp(20px,4vw,48px);margin-inline:auto}
@media(max-width:760px){.workspace{grid-template-columns:minmax(0,1fr)}.workspace.sidebar-collapsed{grid-template-columns:minmax(0,1fr)}.workspace-sidebar{border-inline-end:0;border-bottom:1px solid var(--line);flex-direction:row;align-items:center}.workspace-sidebar nav{position:static;max-height:none;flex-direction:row;padding:6px;gap:2px;flex-wrap:wrap}.workspace-sidebar nav a,.sidebar-controls button{padding:8px}.sidebar-controls{border:0}.sidebar-controls span,.account-email{display:none}.sidebar-collapsed .workspace-sidebar nav a,.sidebar-collapsed .sidebar-controls button{padding-inline:10px}}
.outage{display:flex;align-items:flex-start;justify-content:space-between;flex-wrap:wrap;gap:12px;padding:15px 18px;margin-bottom:14px;background:#fff8e8;border:1px solid #debf83;border-inline-start:4px solid #9b611a;border-radius:6px;color:#583a14}
.outage p{margin:4px 0 0;font-size:14px}.booking-header .demo-note{margin:6px 0 0}
@media(max-width:400px){.booking-header{align-items:flex-start}.seat-grid{gap:4px}.seat-plan{padding:8px}.workspace-label{display:none}.workspace-sidebar nav a{white-space:normal}}
.review-toggle:disabled,.review-actions button:disabled{opacity:.55;cursor:not-allowed}
@media(max-width:400px){.navigation{flex-wrap:wrap;row-gap:8px;padding-block:8px}.workspace-actions{gap:8px}.workspace main{padding-inline:12px}.room-list{grid-template-columns:minmax(0,1fr)}}
.workspace-overview{margin-bottom:32px;scroll-margin-top:16px}
.overview-header{display:flex;align-items:flex-end;justify-content:space-between;gap:16px;padding:24px;background:#12253c;color:#fff;border-radius:8px;border-inline-start:4px solid #84a9dd}
.overview-header h1{margin:2px 0;font-size:clamp(27px,4vw,42px);font-weight:750;line-height:1.15;letter-spacing:-.035em}
.overview-header p{margin:5px 0 0;color:#d1def0}.overview-header .overview-context{margin:0;font-size:13px;font-weight:650}
.overview-header .primary{background:#fff;color:#12253c;white-space:nowrap;flex:none}
.overview-totals{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));margin:14px 0;gap:10px}
.overview-totals>div,.latest-request{border:1px solid var(--line);border-radius:7px;background:#fff;padding:13px 16px}
.overview-totals dt,.latest-actions,.latest-actions a{display:flex;gap:7px;align-items:center}
.overview-totals dt{font-size:13px;color:var(--muted);overflow-wrap:anywhere}.overview-totals dd{margin:3px 0 0;font-size:26px;font-weight:750;font-variant-numeric:tabular-nums}
.overview-dot{height:7px;width:7px;flex:none;border-radius:50%;background:#a96114}.overview-dot[data-status=Approved]{background:#218354}.overview-dot[data-status=Declined]{background:#a74254}
.latest-request{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}.latest-request p{margin:3px 0 0;color:var(--muted);font-size:14px}.latest-actions a{color:var(--blue);font-size:14px;font-weight:650}
@media(max-width:580px){.overview-header{align-items:flex-start;flex-direction:column;padding:17px}.overview-totals>div{padding:9px}.overview-totals{gap:6px}.latest-actions{flex-wrap:wrap}}
.syntwin{background:#f5f6f8;color:#17212d;--line:#dde1e6}
.syntwin h2{font-size:clamp(26px,4vw,32px);font-weight:650}.syntwin .overview-header h1{font-size:clamp(28px,4vw,32px);font-weight:650}
.twin-filters{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
.twin-filters label{display:grid;gap:4px;font-size:14px;font-weight:650}
.twin-filters input,.twin-filters select,.date-label input{width:100%;min-width:0;min-height:44px;border:1px solid var(--line);background:#fff;border-radius:5px;padding:7px 9px}
.available-filter{display:inline-flex;align-items:center;gap:8px;min-height:44px;font-size:14px}
.twin-map{border:1px solid var(--line);border-radius:6px;padding:12px;background:#f5f6f8}.map-caption{margin:0 0 8px;font-size:13px;color:var(--muted)}
.twin-rooms{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,180px),1fr));gap:8px}
.twin-rooms button{text-align:start;display:grid;gap:4px;justify-items:start;padding:12px;min-height:44px;background:white;border:1px solid #aab4c1;border-radius:5px;cursor:pointer}
.twin-rooms button:hover,.twin-rooms button[aria-pressed=true]{border-color:#174ab9;background:#edf3ff}.twin-rooms button[aria-pressed=true]{box-shadow:inset 0 0 0 1px #174ab9}
.twin-rooms button>span,.room-details{font-size:14px}.room-status{padding:2px 8px;border-radius:4px;background:#e9edf2;color:#364455;font-size:13px;font-weight:650}.room-status[data-state=Available]{background:#e7f4eb;color:#17643c}.room-status[data-state=Unavailable]{background:#fae9e9;color:#a22e35}
.map-corridor{margin-top:8px;padding:6px;border-top:1px dashed #aab4c1;color:var(--muted);font-size:13px;text-align:center}.twin-legend{display:flex;gap:8px;flex-wrap:wrap;margin:8px 0}
.room-details,.booking-summary dl{display:flex;gap:12px 24px;flex-wrap:wrap;margin:10px 0 0}.room-details dt,.booking-summary dt{color:var(--muted);font-size:13px}.room-details dd,.booking-summary dd{margin:2px 0 0;font-weight:650}
.booking-summary{padding:16px;border:1px solid var(--line);border-inline-start:3px solid var(--blue);background:#f5f6f8;border-radius:5px}.syntwin .booking-summary h3{font-size:19px;font-weight:650}
.syntwin .review-toggle,.syntwin .primary,.slots button,.review-actions button,.seat-grid button,.workspace-sidebar nav a,.sidebar-controls button{min-height:44px}
@media(max-width:580px){.twin-filters{grid-template-columns:1fr}.twin-rooms button{padding:10px}.confirm{gap:8px}}
.overview-totals{grid-template-columns:repeat(4,minmax(0,1fr))}
.status[data-status=Cancelled]{background:#edf0f4;color:#3f4e61}.overview-dot[data-status=Cancelled]{background:#67788b}
.request-detail{flex:1 0 100%;order:2;border-top:1px solid var(--line);background:#f6f8fb;padding:14px;border-radius:4px}
.request-detail dl{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin:0}.request-detail dt{font-size:13px;color:var(--muted)}.request-detail dd{margin:0;font-weight:650;overflow-wrap:anywhere}
.detail-actions,.move-fields{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0 0}.cancel-action{color:#a22e35}.request-detail p{margin:10px 0 0}.move-fields label{display:grid;gap:4px;font-size:14px}.move-fields :is(input,select){border:1px solid var(--line);background:#fff;border-radius:5px;padding:8px;min-height:44px}.details-toggle{min-height:44px}
@media(max-width:520px){.overview-totals{grid-template-columns:repeat(2,minmax(0,1fr))}.request-detail dl{grid-template-columns:1fr}}
.request-empty{display:flex;align-items:center;flex-wrap:wrap;gap:16px;padding:22px;background:#fff;border:1px solid var(--line);border-inline-start:4px solid #8baad4;border-radius:6px}.request-empty>svg{color:var(--blue);flex:none}.request-empty p{margin:4px 0 0;color:var(--muted);font-size:14px}.request-empty .primary{margin-inline-start:auto}
.latest-request{border-inline-start:4px solid #8baad4}
@media(max-width:580px){.request-empty .primary{margin-inline-start:0}}
/* Booking controls and summary share a single responsive grid. */
.booking-redesign{gap:16px;padding:clamp(12px,3vw,24px)}
.booking-redesign fieldset{min-width:0}
.booking-inputs{display:grid;gap:20px;margin:0;padding:0;border:0}
.booking-config{display:grid;grid-template-columns:minmax(0,2fr) minmax(0,1fr);align-items:end;gap:12px}
.booking-modes label{display:inline-flex;align-items:center;gap:7px;min-height:44px;padding:7px 10px;border:1px solid #aab4c1;background:white;border-radius:5px}
.booking-modes label[data-active=true]{background:#edf0f4;border-color:#354355}
.booking-redesign .twin-filters{grid-template-columns:repeat(2,minmax(0,1fr))}
.schedule-panel{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.35fr);gap:16px;border-top:1px solid var(--line);padding-top:18px}
.schedule-panel legend,.selection-panel h3{font-size:18px;font-weight:650}
.schedule-list{display:grid;gap:6px}
.schedule-list button{display:flex;align-items:center;gap:9px;text-align:start;padding:7px 10px;min-height:44px;border:1px solid #aab4c1;border-radius:5px;background:#fff;color:#17212d;cursor:pointer}
.schedule-list button small{display:block;color:#475569;font-size:12px}
.schedule-list button:disabled{background:#f5f6f8;border-color:var(--line);cursor:not-allowed}
.schedule-list button[aria-pressed=true]:enabled{background:#edf0f4;border-color:#354355;box-shadow:inset 3px 0 #354355}
.schedule-list button:hover:enabled,.booking-redesign button:focus-visible{outline:2px solid #405875;outline-offset:2px}
.selection-panel{padding:14px;border:1px solid var(--line);border-radius:6px;background:#f5f6f8;min-width:0}
.selection-panel p{margin:5px 0 10px;font-size:14px}
.selection-panel .seat-plan{padding:0;border:0;max-width:none}
.selection-panel .seat-front{background:#e4e8ee;color:#17212d}
.selection-panel .seat-grid{grid-template-columns:repeat(auto-fit,minmax(44px,1fr));gap:5px;margin:10px 0;max-width:none}
.selection-panel .seat-grid button{display:flex;align-items:center;justify-content:center;gap:2px;font-size:13px}
.selection-conflict{display:flex;align-items:center;gap:6px;color:#8a3448}
.booking-action{padding-top:12px;border-top:1px solid var(--line)}
.booking-action p{flex:1 1 180px;font-size:14px}
.booking-redesign .feedback[data-error=true]{color:#8a3448;background:#faedf0}
.booking-redesign .feedback a{text-decoration:underline}
@media(max-width:940px){.booking-config,.schedule-panel{grid-template-columns:minmax(0,1fr)}}
@media(max-width:460px){.booking-redesign .twin-filters{grid-template-columns:minmax(0,1fr)}.booking-action .primary{width:100%;justify-content:center}}
@media(min-width:761px){.workspace{grid-template-columns:240px minmax(0,1fr)}}
.workspace-group + .workspace-group{margin-top:24px}
.workspace-group p{padding-inline:10px;margin:0 0 4px;color:#536174;font-size:11px;font-weight:650;text-transform:uppercase}
.workspace-group a{font-size:14px;font-weight:550;border-inline-start:3px solid transparent}
.workspace-group a[aria-current=page]{border-inline-start-color:#314661;background:#e9edf2}
.workspace-group .nav-count{background:#25364a;color:#fff;border-radius:5px;padding:1px 5px;font-size:11px;margin-inline-start:auto}
.sidebar-collapsed .workspace-group .nav-count{margin:0}
.module-panel{background:#fff;border:1px solid var(--line);border-radius:6px;padding:clamp(14px,4vw,28px)}
.module-panel h1{font-size:clamp(26px,4vw,32px);font-weight:650;margin:0 0 8px}
.module-panel h2{margin:14px 0 6px}
.module-panel p{margin:0 0 12px}
.module-fields{display:flex;flex-wrap:wrap;align-items:end;gap:12px;margin-bottom:14px}
.module-fields label,.feedback-editor{display:grid;gap:4px;font-size:14px}
.module-fields label:has(input[type=checkbox]){display:flex;align-items:center;min-height:44px}
.module-fields :is(input:not([type=checkbox]),select),.feedback-editor textarea{border:1px solid var(--line);border-radius:5px;min-height:44px;padding:7px}
.feedback-editor textarea{width:100%;margin-bottom:12px}
.module-list{list-style:none;padding:0;margin:8px 0}
.module-list li{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;padding:12px 0;border-top:1px solid var(--line)}
.module-list a{color:var(--blue)}
.twin-seat-summary{display:grid;grid-template-columns:repeat(auto-fit,minmax(44px,1fr));gap:6px;margin:12px 0}
.twin-seat-summary span{text-align:center;padding:6px 2px;border:1px solid #aab4c1;border-radius:4px;background:white}
.twin-seat-summary span[data-taken=true]{background:#faedf0;color:#8a3448}
.workspace.compact .workspace-group + .workspace-group{margin-top:10px}
@media(max-width:760px){.workspace-sidebar nav{flex-wrap:nowrap;align-items:stretch;min-width:0}.workspace-group{display:flex;align-items:center;flex:none}.workspace-group + .workspace-group,.workspace.compact .workspace-group + .workspace-group{margin:0}.workspace-group p{display:none}.sidebar-controls{flex:none}}
 .workspace-sidebar nav{scrollbar-width:thin;scrollbar-color:#adb7c3 transparent}
.workspace-sidebar nav a,.workspace-sidebar nav a:hover,.workspace-sidebar nav a[aria-current=page]{text-decoration:none}
.overview-v2{display:grid;gap:12px}
.overview-v2 .overview-header{padding:14px 18px;align-items:center}
.overview-v2 .overview-header h1{margin-block:2px}
.overview-links,.overview-date{display:flex;align-items:end;gap:8px;flex-wrap:wrap}
.overview-links .review-toggle{background:transparent;color:#fff;display:inline-flex;align-items:center}
.overview-date label{display:grid;gap:4px;font-size:13px;font-weight:650}
.overview-date :is(input,select){min-height:44px;max-width:100%;background:#fff;border:1px solid var(--line);border-radius:5px;padding:6px 8px}
.overview-v2 .overview-totals{margin:0}
.overview-split{display:grid;grid-template-columns:minmax(0,1.4fr) minmax(0,1fr);gap:12px}
.overview-panel{min-width:0;background:white;border:1px solid var(--line);border-radius:7px;padding:14px}
.overview-panel-heading{display:flex;justify-content:space-between;flex-wrap:wrap;align-items:baseline;gap:6px;margin-bottom:8px}
.syntwin .overview-panel h2{font-size:18px;margin:0;font-weight:650}
.overview-panel-heading a{color:var(--blue);font-size:14px}
.overview-panel p{margin:4px 0 10px;font-size:14px}
.overview-table{overflow:auto}
.overview-table table{width:100%;border-collapse:collapse;text-align:start;font-size:14px}
.overview-table :is(th,td){padding:9px 8px;border-bottom:1px solid var(--line);text-align:start}
.overview-table thead{background:#f5f6f8}
@media(max-width:720px){.overview-split{grid-template-columns:minmax(0,1fr)}.overview-v2 .overview-totals{grid-template-columns:repeat(2,minmax(0,1fr))}}
.workspace-footer{display:grid;grid-template-columns:240px minmax(0,1fr);border-top:1px solid var(--line);background:#fff;color:#47586f;font-size:13px}
.compact-footer .workspace-footer{grid-template-columns:64px minmax(0,1fr)}
.workspace-footer .sidebar-controls{display:flex;align-items:center;border:0;border-inline-end:1px solid var(--line);padding:0 10px}
.workspace-footer .sidebar-controls button{width:44px;justify-content:center}
.workspace-footer-inner{min-height:48px;padding:0 clamp(8px,2vw,24px);display:flex;align-items:center;justify-content:center;gap:0 16px;flex-wrap:wrap}
.workspace-footer nav{display:flex;align-items:center;flex-wrap:wrap;gap:0}
.workspace-footer nav :is(a,button){position:relative;display:inline-flex;align-items:center;gap:5px;min-height:44px;padding-inline:10px;font:inherit;text-decoration:none}
.workspace-footer nav :is(a,button) + :is(a,button)::before{content:"";position:absolute;inset-inline-start:0;height:12px;border-inline-start:1px solid var(--line)}
.workspace-footer nav button{border:0;background:transparent;color:#174ab9;cursor:pointer}
.workspace-footer nav :is(a,button):hover{text-decoration:underline}
.workspace-footer :is(a,button):focus-visible{outline:2px solid #174ab9;outline-offset:-2px}
.footer-brand{font-weight:650}
@media(max-width:760px){.workspace-footer,.compact-footer .workspace-footer{grid-template-columns:52px minmax(0,1fr)}.workspace-footer .sidebar-controls{padding:0 3px}}
.availability-panel .overview-totals>div{background:#f5f7fa;padding:10px 12px}
.availability-panel .overview-totals dt{align-items:flex-start;line-height:1.4}
.availability-panel .overview-totals svg{flex:none;color:#314965}
.availability-panel .availability-note{margin:10px 0 0;color:var(--muted);font-size:13px}
.overview-panel-heading .review-toggle{display:inline-flex;align-items:center;gap:6px}
.preview-map{margin-top:10px}
.preview-map .twin-rooms button{min-height:80px}
.preview-legend{display:flex;gap:6px;flex-wrap:wrap;padding-top:8px}
.preview-room{padding-top:8px;border-top:1px solid var(--line);font-size:14px}
.preview-room p{margin:4px 0 0}
.schedule-timeline{margin:12px 0 0;padding-inline-start:14px;list-style:none}
.schedule-timeline li{display:grid;justify-items:start;position:relative;gap:4px;padding:0 0 12px 14px;border-inline-start:1px solid var(--line)}
.schedule-timeline li::before{content:"";position:absolute;inset-inline-start:-4px;top:5px;width:7px;height:7px;border-radius:50%;background:#314965}
.schedule-timeline small{color:var(--muted)}
.overview-table .review-toggle{white-space:nowrap}
/* Shared workspace surfaces and interaction states. */
.workspace main{container-type:inline-size;padding:clamp(16px,3vw,40px)}
.overview-v2{gap:16px}
.overview-v2 .overview-header{padding:16px 24px;border-inline-start:0}
.overview-v2 .overview-header p{margin-block:0}
.overview-v2 .overview-header h1{margin-block:4px;font-weight:650}
.overview-panel{padding:16px;border-radius:8px}
.overview-panel-heading{align-items:center;gap:8px;margin-bottom:8px}
.overview-panel-heading a{display:inline-flex;align-items:center;min-height:44px;font-weight:600}
.overview-panel-heading p{margin:4px 0 0;color:#47586f}
.overview-totals{gap:8px}
.availability-panel .overview-totals>div{padding:8px 16px;background:#f4f7fb}
.availability-panel .overview-totals dt{align-items:center;gap:8px;min-height:32px}
.metric-icon{display:grid;place-items:center;width:32px;height:32px;flex:none;border-radius:8px;background:#e6edf7;color:#213d63}
.overview-totals dd{margin-inline-start:40px;line-height:1.25}
.overview-split{gap:16px}
.overview-date :is(input,select){border:1px solid #a7b4c5}
.overview-date select:disabled{color:#536174;background:#eff2f6}
.overview-empty{display:flex;align-items:center;gap:8px;padding:16px;background:#f5f7fb;border:1px solid var(--line);border-radius:8px;color:#44546a}
.preview-map{margin-top:8px;padding:16px;background:#eef3f9}
.preview-map .twin-rooms button{padding:16px;align-content:start}
.preview-map .twin-rooms button[aria-pressed=true],.booking-redesign .twin-rooms button[aria-pressed=true],.schedule-list button[aria-pressed=true]:enabled{border-color:#244c80;background:#e9f0fa;box-shadow:inset 0 0 0 1px #244c80}
.preview-room{padding:8px 0 0}
.schedule-timeline{padding-inline-start:8px}
.schedule-timeline li{padding:0 0 16px 16px;gap:4px}
.schedule-timeline li:last-child{padding-bottom:0}
.schedule-timeline .status,.overview-table .status{margin:0;border-radius:6px;white-space:nowrap;font-weight:650}
.overview-table{border:1px solid var(--line);border-radius:8px}
.overview-table :is(th,td){padding:8px 16px}
.overview-table tbody tr:last-child>*{border-bottom:0}
.overview-table tbody tr:hover,.overview-table tbody tr:focus-within{background:#f6f8fb}
.overview-v2 .review-toggle:not(:disabled):hover,.booking-redesign .review-toggle:not(:disabled):hover{border-color:#42638e;background:#edf3fa;color:#19375e}
.overview-header .review-toggle:not(:disabled):hover{background:#284566;color:#fff}
.overview-v2 :is(a,button,input,select,[tabindex]):focus-visible,.booking-redesign :is(a,button,input,select):focus-visible{outline:2px solid #2159a0;outline-offset:2px}
.overview-header :is(a,button):focus-visible{outline-color:#a8d1ff}
.schedule-list button:disabled,.seat-grid button:disabled{opacity:1}
.schedule-list button:disabled strong{color:#556579}
.workspace-footer-inner{gap:0 8px}
@container(max-width:680px){
  .overview-split{grid-template-columns:minmax(0,1fr)}
  .overview-v2 .overview-totals{grid-template-columns:repeat(2,minmax(0,1fr))}
}
@container(max-width:430px){
  .overview-v2 .overview-header{padding:16px}
  .overview-panel{padding:8px}
  .availability-panel .overview-totals>div{padding:8px}
  .availability-panel .overview-totals dt{align-items:flex-start}
  .overview-totals dd{margin-inline-start:0}
  .preview-map{padding:8px}
}
.digital-explorer{display:grid;grid-template-columns:minmax(0,1fr);gap:16px;color:#172a43}
.explorer-heading,.explorer-section-head{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
.explorer-heading h1{margin:0;font-size:clamp(25px,4vw,32px);font-weight:650}
.explorer-heading p,.explorer-caption{margin:4px 0 0;color:#475970;font-size:13px}
.explorer-building{display:inline-flex;align-items:center;gap:8px;padding:8px;border:1px solid #bccadc;border-radius:6px;background:#fff}
.explorer-toolbar{display:flex;align-items:end;flex-wrap:wrap;gap:8px;padding:8px 0;border-block:1px solid var(--line)}
.explorer-toolbar label{display:grid;gap:4px;font-size:13px;font-weight:650}
.explorer-toolbar :is(input,select){min-height:44px;max-width:100%;padding:8px;border:1px solid #a4b4c7;border-radius:6px;background:white}
.explorer-counts{margin:0;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
.explorer-counts{gap:0;border:1px solid var(--line);border-radius:8px;overflow:hidden}.explorer-counts div{background:white;padding:10px 16px}.explorer-counts div+div{border-left:1px solid var(--line)}
.explorer-counts dt{font-size:13px;color:#475970}
.explorer-counts dd{margin:4px 0 0;font-weight:700;font-size:24px}
.explorer-grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(240px,30%);gap:16px;align-items:start}
.explorer-grid .module-panel{padding:16px;min-width:0}.explorer-map-panel{padding:10px!important}
.explorer-grid h2{margin:0;font-size:19px;font-weight:650}
.explorer-grid h3{margin:16px 0 8px;font-size:15px;font-weight:650}
.explorer-section-head{margin-bottom:8px}
.explorer-switch,.explorer-legend{display:flex;gap:8px;flex-wrap:wrap}
.explorer-room-list,.explorer-timeline{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-top:8px}
.explorer-room-list button,.explorer-timeline button{text-align:start;overflow-wrap:anywhere}
.explorer-room-list small,.explorer-timeline small{display:block;color:#475970;font-size:12px}
.digital-explorer button[aria-pressed=true]{border-color:#244c80;background:#e9f0fa;box-shadow:inset 0 0 0 1px #244c80}
.digital-explorer :is(a,button,input,select):focus-visible{outline:2px solid #2159a0;outline-offset:2px}
.explorer-map-panel .explorer-legend{margin:8px 0 0;font-size:12px}
.explorer-booking{border-top:1px solid var(--line);margin-top:16px;padding-top:8px}
.explorer-booking .primary{width:100%;justify-content:center}
.explorer-state{padding:16px;border:1px solid var(--line);border-radius:8px;background:#fff}
.workspace .brand a,.workspace-sidebar a{ text-decoration:none }
@container(max-width:760px){.explorer-grid{grid-template-columns:minmax(0,1fr)}}
@container(max-width:400px){.explorer-toolbar label{flex:1 1 125px}.explorer-counts div,.explorer-grid .module-panel{padding:8px}}
 .twin-location{font-weight:650}
.twin-alternatives{margin-top:16px;padding-top:4px;border-top:1px solid var(--line)}
.twin-alternatives button{width:100%;margin:0 0 6px;display:flex;justify-content:space-between;align-items:center;gap:8px;text-align:left}
.twin-alternatives strong,.twin-alternatives small{display:block}.twin-alternatives strong{font-size:12px}.twin-alternatives small{color:var(--muted);font-size:11px}
.availability-sync{display:flex;align-items:center;gap:6px;margin:0 0 8px auto;font-size:12px;color:var(--muted)}
.twin-capacity{padding:12px 0;margin-top:14px;border-block:1px solid var(--line)}
.twin-capacity-heading{display:flex;align-items:center;justify-content:space-between;gap:8px}
.twin-capacity-heading h3{margin:0;font-size:13px}.twin-capacity-heading strong{font-variant-numeric:tabular-nums;font-size:14px}
.capacity-track{display:flex;height:8px;margin-top:8px;overflow:hidden;border-radius:3px;background:#d8e1e8;gap:2px}
.capacity-track span,.capacity-legend li::before{background:#277e65}
.capacity-track [data-kind=reserved],.capacity-legend [data-kind=reserved]::before{background:#b67635}
.capacity-track [data-kind=sample],.capacity-legend [data-kind=sample]::before{background:#8c7ba8}
.capacity-track span{flex-basis:0}
.capacity-legend{display:flex;flex-wrap:wrap;gap:6px 12px;list-style:none;margin:8px 0 0;padding:0;font-size:11px}
.capacity-legend li{display:inline-flex;align-items:center;gap:4px}.capacity-legend li::before{content:'';width:7px;height:7px;border-radius:2px}
.twin-schedule{padding:14px 16px}.twin-schedule h2{margin:0;font-size:20px}
.twin-schedule header{margin-bottom:10px}.twin-schedule header>span{font-size:12px;color:var(--muted)}
.schedule-scroll{overflow:auto;border:1px solid var(--line);border-radius:6px}
.twin-schedule table{min-width:595px;width:100%;border-collapse:collapse;font-size:13px;text-align:left}
.twin-schedule :is(th,td){padding:8px;border-bottom:1px solid var(--line)}.twin-schedule tbody tr:last-child :is(th,td){border-bottom:0}
.twin-schedule thead{background:#edf2f6;color:#304655}
.twin-schedule td button{width:100%;min-height:37px;padding:5px 7px;border:1px solid #e3d5c5;border-radius:4px;background:#faf4eb;color:#663d21;text-align:left;cursor:pointer;transition:background-color 140ms,border-color 140ms}
.twin-schedule td button[data-open=true]{background:#ebf4ed;border-color:#d2e4d7;color:#205840}
.twin-schedule td button:hover{border-color:#577f99}.twin-schedule td button[aria-pressed=true]{background:#e3eff8;color:#173d59}
[data-appearance=dark] .twin-schedule thead{background:#24364a;color:#d8e5ec}
@media(prefers-reduced-motion:reduce){.twin-schedule td button{transition:none}}
.campus-reference{padding:16px}
.campus-reference h2{margin:0 0 8px;font-size:18px;font-weight:650}
.campus-reference-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}
.campus-reference-grid figure{margin:0;min-width:0;border:1px solid var(--line);border-radius:6px;overflow:hidden}
.campus-reference-grid img{display:block;width:100%;height:auto;aspect-ratio:16/9;object-fit:cover;object-position:center}
.campus-reference-grid figcaption{padding:8px 12px;font-size:13px;color:#475970}
@container(max-width:480px){.campus-reference-grid{grid-template-columns:minmax(0,1fr);gap:8px}}
.explorer-counts dt,.room-view-toolbar,.selected-seat-heading{display:flex;align-items:center;gap:8px}
.explorer-counts dt svg{color:#24476e;flex:none}
.room-view-toolbar{justify-content:space-between;flex-wrap:wrap;margin-bottom:8px}
.room-view-toolbar label{display:flex;align-items:center;gap:8px;font-size:13px;font-weight:650}
.room-view-toolbar select{padding:8px;min-height:44px;border:1px solid #a4b4c7;border-radius:6px;background:white}
.room-view-toolbar span{font-size:13px;color:#475970}
.selected-seat-heading{padding:8px;background:#e9f0fa;border-radius:6px}
.selected-seat-heading :is(small,strong){display:block}
.selected-seat-details{display:grid;gap:8px;margin:12px 0;font-size:13px}
.selected-seat-details div,.building-totals div{display:flex;gap:8px;justify-content:space-between}
.selected-seat-details dt{color:#475970}
.selected-seat-details dd,.building-totals dd{margin:0;font-weight:650;text-align:end}
.campus-reference-grid{grid-template-columns:minmax(136px,216px) minmax(0,1fr);align-items:start}
.campus-reference-photos{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
.campus-reference-photos img{aspect-ratio:1.2;object-fit:cover;border-radius:6px}
.campus-reference-data h3{margin:0;font-size:16px;font-weight:650}
.campus-reference-data p{margin:4px 0 8px;font-size:13px;color:#475970}
.building-totals{margin:0;display:grid;gap:4px;font-size:13px;max-width:320px}
@container(max-width:480px){.campus-reference-grid{grid-template-columns:minmax(0,1fr)}.campus-reference-photos{max-width:216px}}
.explorer-timeline button:is([data-reason=class_in_progress],[data-reason=class_scheduled]) small,.schedule-unavailable{color:#75401d;font-weight:650}
.new-booking{display:grid;gap:16px;color:#172a43}
.new-booking-header,.booking-receipt-actions{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px}
.new-booking-header h1{margin:0;font-size:clamp(25px,4vw,32px);font-weight:650}
.new-booking-header p{margin:4px 0 0;color:#475970}
.booking-progress{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin:0;padding:12px 0;border-block:1px solid var(--line);list-style:none}
.booking-progress li{display:flex;align-items:center;gap:8px;font-size:13px;color:#43556c}
.booking-progress li[aria-current=step]{font-weight:700;color:#173456}
.booking-progress span{width:24px;height:24px;flex:none;display:grid;place-items:center;border:1px solid #9aacc1;border-radius:50%}
.booking-progress li[aria-current=step] span{background:#234d81;border-color:#234d81;color:white}
.booking-progress li[data-complete=true] span{background:#e4edf8;color:#234d81}
.new-booking-grid{display:grid;grid-template-columns:minmax(0,1.75fr) minmax(0,1fr);align-items:start;gap:16px}
.new-booking-grid .module-panel,.booking-receipt{padding:16px}
.booking-choice{min-width:0;border:0;padding:0;margin:0}
.booking-choice legend{font-size:16px;font-weight:650;margin-bottom:8px}
.booking-choice .date-label,.booking-filters{margin:0 0 8px}
.booking-choice-grid,.booking-slots{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
.booking-choice-grid :is(label,button){min-width:0;display:flex;flex-wrap:wrap;align-items:center;gap:8px;text-align:start;padding:12px;min-height:52px;border:1px solid #a7b4c5;border-radius:6px;background:#fff;color:#172a43;cursor:pointer}
.booking-choice-grid button{display:grid;justify-items:start}
.booking-choice-grid small{color:#475970}
.booking-choice-grid label[data-active=true],.booking-choice-grid button[aria-pressed=true],.booking-slots button[aria-pressed=true]:enabled{border-color:#244c80;background:#e9f0fa;box-shadow:inset 0 0 0 1px #244c80}
.booking-choice-grid :is(label,button):hover,.booking-slots button:not(:disabled):hover{border-color:#244c80}
.booking-slots button:disabled{opacity:1}
.booking-summary-panel h2,.booking-review h2,.booking-receipt h2{margin:0 0 8px;font-size:20px;font-weight:650}
.booking-facts{margin:8px 0;padding:8px 0;border-block:1px solid var(--line);display:grid;gap:8px}
.booking-facts div{display:flex;justify-content:space-between;gap:8px;font-size:14px}
.booking-facts dt{color:#475970}
.booking-facts dd{margin:0;text-align:end;font-weight:600;overflow-wrap:anywhere;min-width:0}
.booking-summary-panel .primary{width:100%;justify-content:center}
.booking-receipt-actions{justify-content:flex-start;margin-top:16px}
.booking-receipt h2{display:flex;align-items:center;gap:8px}
.new-booking :focus-visible{outline:2px solid #2159a0;outline-offset:2px}
@container(max-width:680px){.new-booking-grid{grid-template-columns:minmax(0,1fr)}}
@container(max-width:360px){.booking-progress{gap:4px}.booking-progress li{gap:4px;font-size:12px}}
.bookings-page{display:grid;gap:16px;color:#172a43}
.booking-status-filters{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}
.booking-status-filters button{display:grid;justify-items:start;gap:8px;text-align:start;padding:12px;background:#fff;border:1px solid #a7b4c5;border-radius:8px;color:#172a43;cursor:pointer}
.booking-status-filters button:is(:hover,[aria-pressed=true]){border-color:#244c80;background:#e9f0fa}
.booking-status-filters button[aria-pressed=true]{box-shadow:inset 0 0 0 1px #244c80}
.booking-status-filters strong{font-size:24px;line-height:1.1}
.booking-status-filters .status,.bookings-mobile .status,.booking-drawer .status{display:inline-flex;align-items:center;gap:5px;margin:0}
.bookings-history{padding:16px}
.bookings-history h2,.drawer-header h2{font-size:20px;font-weight:650}
.bookings-filters{display:grid;grid-template-columns:minmax(0,2fr) repeat(2,minmax(0,1fr));gap:8px}
.bookings-filters :is(input,select){min-width:0;width:100%}
.bookings-table small,.bookings-mobile small{display:block;color:#475970;font-size:13px;font-weight:400}
.bookings-mobile{display:none;list-style:none;margin:0;padding:0}
.bookings-mobile li{padding:12px;border:1px solid var(--line);border-radius:6px}
.bookings-count{margin:8px 0 0;color:#475970;font-size:13px}
.booking-drawer{position:fixed;inset-block:0;inset-inline-start:auto;inset-inline-end:0;margin:0;height:100dvh;max-height:none;width:min(100%,520px);max-width:none;padding:0;border:0;border-inline-start:1px solid var(--line);background:#fff;color:#172a43;overflow:auto}
.booking-drawer::backdrop{background:#0e1c32a8}
.drawer-header{display:flex;justify-content:space-between;align-items:center;padding:12px 16px;border-bottom:1px solid var(--line)}
.drawer-header button{width:44px;display:grid;place-items:center}
.drawer-content{padding:16px}
.drawer-content h3{font-size:17px;font-weight:650;margin:8px 0}
.drawer-content .schedule-timeline{margin-bottom:16px}
.drawer-feedback{margin-top:12px}
.bookings-page :focus-visible,.booking-drawer :focus-visible{outline:2px solid #2159a0;outline-offset:2px}
@container(max-width:610px){
  .booking-status-filters{grid-template-columns:repeat(2,minmax(0,1fr))}
  .bookings-filters{grid-template-columns:minmax(0,1fr)}
  .bookings-table{display:none}
  .bookings-mobile{display:grid;gap:8px}
}
.notification-page{display:grid;gap:16px;color:#172a43}
.notification-panel{padding:0;overflow:hidden}
.notification-filters,.notification-actions,.notification-read-all{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.notification-filters{padding:12px 16px}
.notification-filters button[aria-pressed=true]{background:#e6edf8;border-color:#244c80;font-weight:650}
.notification-list{margin:0;padding:0;list-style:none}
.notification-list li{display:grid;grid-template-columns:40px minmax(0,1fr);gap:12px;padding:16px;border-top:1px solid var(--line)}
.notification-list li[data-unread=true]{background:#f2f6fc}
.notification-icon{display:grid;place-items:center;width:40px;height:40px;border-radius:8px;background:#e8edf3;color:#465c77}
.notification-icon[data-status=Approved]{background:#e5f1e9;color:#20533c}
.notification-icon[data-status=Pending]{background:#fff1d8;color:#674309}
.notification-icon[data-status=Declined]{background:#f9e9eb;color:#8f3544}
.notification-item-head{display:flex;align-items:baseline;justify-content:space-between;flex-wrap:wrap;gap:4px 12px}
.notification-panel .notification-item-head h2{font-size:16px;font-weight:650;margin:0;display:flex;align-items:center;gap:8px}
.notification-item-head time,.notification-booking{font-size:13px;color:#475970}
.notification-body p{margin:4px 0}
.notification-actions{margin-top:8px}
.notification-actions button:first-child{display:inline-flex;align-items:center;gap:6px}
.notification-state{display:flex;align-items:center;gap:8px;padding:16px;margin:0;border-top:1px solid var(--line);color:#435570}
.unread-dot{display:inline-block;width:8px;height:8px;background:#2159a0;border-radius:50%;flex:none}
.header-notifications{position:relative;min-width:44px;min-height:44px;display:grid;place-items:center;color:#214f83}
.header-unread{position:absolute;inset-inline-end:0;top:1px;min-width:16px;text-align:center;padding:0 3px;border-radius:8px;background:#214f83;color:#fff;font-size:10px;font-weight:650}
@container(max-width:420px){.notification-list li{padding:12px;grid-template-columns:32px minmax(0,1fr);gap:8px}.notification-icon{width:32px;height:32px}}
.profile-prompt{display:flex;align-items:center;justify-content:space-between;gap:8px 16px;flex-wrap:wrap;border-inline-start:3px solid #244c80}
.profile-prompt p{margin:4px 0 0;font-size:14px;color:#475970}
.profile-prompt a{display:inline-flex;align-items:center}
.workspace-theme-toggle{width:44px;display:grid;place-items:center;padding:0}
.workspace-settings{display:grid;gap:16px}
.settings-panel{padding:16px}
.settings-panel h2{font-size:19px;font-weight:650;margin:0 0 8px}
.settings-panel p,.settings-row small{color:var(--muted)}
.appearance-choices{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;max-width:560px}
.appearance-choices button{display:flex;align-items:center;justify-content:center;gap:8px;min-width:0}
.appearance-choices button[aria-pressed=true]{background:#e6eefb;border-color:#2e5a91;color:#19375e}
.settings-row{display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:56px;padding:8px 0;border-top:1px solid var(--line);font-size:14px}
.settings-row small{display:block;font-size:13px}
.settings-row input{width:18px;height:18px;accent-color:#3976bf;flex:none}
@container(max-width:360px){.appearance-choices{grid-template-columns:minmax(0,1fr)}}
.syntwin[data-appearance=dark]{
  color-scheme:dark;--dark-page:#101823;--dark-surface:#182332;--dark-raised:#202e40;
  --dark-selected:#253b56;--dark-ink:#edf3fa;--dark-link:#a9caff;--line:#36475c;--muted:#afbed0;--blue:#a9caff;
  background:var(--dark-page);color:var(--dark-ink)
}
[data-appearance=dark] :is(.site-header,.workspace-sidebar,.workspace-footer,.module-panel,.overview-panel,.booking-drawer,.booking-status-filters button,.review-toggle){
  background:var(--dark-surface);border-color:var(--line);color:var(--dark-ink)
}
[data-appearance=dark] :is(.new-booking,.digital-explorer,.bookings-page,.notification-page,.workspace-label,.overview-panel-heading a,.notification-item-head time,.notification-booking,.bookings-table small,.bookings-mobile small,.bookings-count,.booking-facts dt,.explorer-caption,.explorer-counts dt,.explorer-room-list small,.explorer-timeline small,.metric-icon,.overview-totals dt,.sidebar-controls button,.workspace-group p,.overview-panel-heading p,.footer-brand,.new-booking-header p){
  color:var(--muted)
}
[data-appearance=dark] :is(.new-booking,.digital-explorer,.bookings-page,.notification-page,.metric-icon,.footer-brand){color:var(--dark-ink)}
[data-appearance=dark] :is(.overview-totals>div,.explorer-counts div,.explorer-building,.preview-map,.overview-empty,.notification-state,.notification-list li[data-unread=true],.selected-seat-heading,.overview-table thead,.notification-icon,.feedback,.request-empty){
  background:var(--dark-raised);border-color:var(--line);color:var(--dark-ink)
}
[data-appearance=dark] :is(.workspace-sidebar a:hover,.workspace-sidebar a[aria-current=page],button[aria-pressed=true],.booking-choice-grid label[data-active=true],.booking-progress li[data-complete=true] span,.overview-table tbody tr:hover,.overview-table tbody tr:focus-within){
  background:var(--dark-selected);color:var(--dark-ink);border-color:#6081a9
}
[data-appearance=dark] :is(.twin-rooms button,.schedule-list button,.booking-choice-grid label,.booking-choice-grid button,input:not([type=checkbox]):not([type=radio]),select,textarea){
  background-color:var(--dark-surface);color:var(--dark-ink);border-color:var(--line)
}
[data-appearance=dark] :is(.schedule-list button:disabled,.review-toggle:disabled){background:var(--dark-page);color:var(--muted)}
[data-appearance=dark] :is(.overview-v2,.booking-redesign) .review-toggle:not(:disabled):hover,
[data-appearance=dark] .review-toggle:not(:disabled):hover{background:var(--dark-selected);color:var(--dark-ink);border-color:#6081a9}
[data-appearance=dark] .primary{background:#2e65a5;color:#fff}
[data-appearance=dark] :is(.status,.room-status){background:#26384e;color:#d5e4f7}
[data-appearance=dark] :is(.status[data-status=Approved],.room-status[data-state=Available],.notification-icon[data-status=Approved]){background:#193d34;color:#a5e4c7}
[data-appearance=dark] :is(.status[data-status=Pending],.notification-icon[data-status=Pending],.outage){background:#42331d;color:#f9d691;border-color:#72562e}
[data-appearance=dark] :is(.status[data-status=Declined],.room-status[data-state=Unavailable],.notification-icon[data-status=Declined],.cancel-action){background:#452c37;color:#ffd0da}
[data-appearance=dark] :is(.schedule-unavailable,.explorer-timeline button small,.schedule-list button small,.booking-choice-grid small,.overview-date label,.booking-progress li){color:var(--muted)}
[data-appearance=dark] :is(.header-notifications,.workspace-footer nav button){color:var(--dark-link)}
[data-appearance=dark] :deep(:is(.profile-shell,.schedule-page,.spatial-map,.seat-view)){color:var(--dark-ink)}
[data-appearance=dark] :deep(:is(.profile-shell form>section,.schedule-surface,.schedule-toolbar button,.schedule-state button,.spatial-map,.seat-view,.room-plan,.spatial-map .canvas,.spatial-map .map-actions button)){background:var(--dark-surface);border-color:var(--line);color:var(--dark-ink)}
[data-appearance=dark] :deep(:is(.day-heading,.month-day[data-outside=true],.schedule-state,.room-front,.room-back,.center-aisle,.profile-shell input[readonly],.day-heading[aria-current=date],.month-day[aria-current=date])){background:var(--dark-raised);border-color:var(--line);color:var(--dark-ink)}
[data-appearance=dark] :deep(:is(.day-heading strong,.month-number,.hour-labels,.schedule-legend,.schedule-header p,.map-note,.seat-legend,.teaching-zone,.room-back span,.center-aisle span,.profile-shell .lede,.profile-shell section p,.profile-shell small,.profile-shell dd)){color:var(--muted)}
[data-appearance=dark] :deep(:is(.desktop-calendar,.hour-lines span,.hour-labels span,.month-day,.week-column,.hour-labels)){border-color:var(--line)}
[data-appearance=dark] :deep(.map-outline){fill:var(--dark-page);stroke:#52677f}
[data-appearance=dark] :deep(.region){fill:#26384e}
[data-appearance=dark] :deep(.bookable .region){fill:#193d34}
[data-appearance=dark] :deep(.selected .region){stroke:#a9caff}
[data-appearance=dark] :deep(.room-interior){fill:#182332}
[data-appearance=dark] :deep(.spatial-map text){fill:var(--dark-ink)}
[data-appearance=dark] :deep(.seat-controls button[data-state=Available]){background:#193d34;color:#a5e4c7}
[data-appearance=dark] :deep(.seat-controls button[data-state=Unavailable]){background:#26384e;color:#c3d0df}
[data-appearance=dark] :deep(.seat-controls button:is([data-state=Reserved],[data-state="Demo reserved"])){background:#42331d;color:#f9d691}
[data-appearance=dark] :deep(.seat-controls button[aria-pressed=true]){background:#2e65a5;color:white}
[data-appearance=dark] :deep(.profile-shell a){color:var(--dark-link)}
[data-appearance=dark] :deep(.profile-shell .saved){color:#a5e4c7}
[data-appearance=dark] :deep(.profile-shell .error){color:#ffd0da}
</style>
