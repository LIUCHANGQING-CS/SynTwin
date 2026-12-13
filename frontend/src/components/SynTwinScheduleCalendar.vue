<script setup lang="ts">
import { computed, ref } from 'vue'
import { CalendarDays, ChevronLeft, ChevronRight, Plus } from 'lucide-vue-next'

type Event = { id: string; date: string; start: string; end: string; room: string; building: string; type: string; status: 'Pending' | 'Approved' }
const props = defineProps<{ today: string; events: Event[]; loaded: boolean; error: string }>()
const anchor = defineModel<string>({ required: true })
const emit = defineEmits<{ details: [id: string]; retry: []; newBooking: [] }>()
const view = ref<'week' | 'month'>('week')

function fromKey(key: string) { return new Date(key + 'T00:00:00Z') }
function toKey(value: Date) { return value.toISOString().slice(0, 10) }
function addDays(value: Date, days: number) {
  const copy = new Date(value)
  copy.setUTCDate(copy.getUTCDate() + days)
  return copy
}
function monday(value: Date) { return addDays(value, -(value.getUTCDay() + 6) % 7) }
function monthStart(value: Date, offset = 0) {
  return new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth() + offset, 1))
}

const focusDate = computed(() => fromKey(anchor.value))
const firstDay = computed(() => view.value === 'week' ? monday(focusDate.value) : monthStart(focusDate.value))
const lastDay = computed(() => view.value === 'week' ? addDays(firstDay.value, 6) : addDays(monthStart(focusDate.value, 1), -1))
const weekDays = computed(() => Array.from({ length: 7 }, (_, index) => toKey(addDays(firstDay.value, index))))
const monthDays = computed(() => {
  const start = monday(firstDay.value)
  const end = addDays(monday(lastDay.value), 6)
  const count = Math.round((end.getTime() - start.getTime()) / 86400000) + 1
  return Array.from({ length: count }, (_, index) => toKey(addDays(start, index)))
})
const periodText = computed(() => {
  const format = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC', month: 'short', year: 'numeric', ...(view.value === 'week' ? { day: 'numeric' } : {}),
  })
  return view.value === 'week' ? format.formatRange(firstDay.value, lastDay.value) : format.format(firstDay.value)
})
function formatDay(key: string, options: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat('en-GB', { ...options, timeZone: 'UTC' }).format(fromKey(key))
}
function navigate(offset: number) {
  anchor.value = toKey(view.value === 'week' ? addDays(focusDate.value, offset * 7) : monthStart(focusDate.value, offset))
}

const eventDays = computed(() => {
  const first = toKey(firstDay.value)
  const last = toKey(lastDay.value)
  const days = new Map<string, Event[]>()
  for (const item of props.events) {
    if (item.date < first || item.date > last) continue
    const entries = days.get(item.date) ?? []
    entries.push(item)
    days.set(item.date, entries)
  }
  return new Map([...days.entries()].sort(([a], [b]) => a.localeCompare(b))
    .map(([day, entries]) => [day, entries.sort((a, b) => a.start.localeCompare(b.start))]))
})
function minutes(value: string) {
  const [hours, mins] = value.split(':').map(Number)
  return hours! * 60 + mins!
}
const firstHour = computed(() => Math.floor(Math.min(8 * 60, ...[...eventDays.value.values()].flat().map(item => minutes(item.start))) / 60))
const lastHour = computed(() => Math.ceil(Math.max(18 * 60, ...[...eventDays.value.values()].flat().map(item => minutes(item.end))) / 60))
const hours = computed(() => Array.from({ length: lastHour.value - firstHour.value }, (_, index) => firstHour.value + index))

function positionEvents(day: string) {
  const laneEnds: number[] = []
  const positioned = (eventDays.value.get(day) ?? []).map(item => {
    const start = minutes(item.start)
    const end = minutes(item.end)
    const freeLane = laneEnds.findIndex(value => value <= start)
    const lane = freeLane < 0 ? laneEnds.length : freeLane
    laneEnds[lane] = end
    return { item, lane, start, end }
  })
  const dayLength = hours.value.length * 60
  return positioned.map(({ item, lane, start, end }) => ({
    item,
    style: {
      insetBlockStart: `${(start - firstHour.value * 60) / dayLength * 100}%`,
      blockSize: `${(end - start) / dayLength * 100}%`,
      insetInlineStart: `${lane / laneEnds.length * 100}%`,
      inlineSize: `${100 / laneEnds.length}%`,
    },
  }))
}

function statusText(status: Event['status']) {
  return (status === 'Approved' ? 'Approved' : 'Pending approval')
}
function eventLabel(item: Event) {
  return `${item.room} · ${item.building} · ${item.type} · ${bookingTime(item)} · ${statusText(item.status)}`
}
function bookingTime(item: Event) { return `${item.start}–${item.end} MYT` }
</script>

<template>
  <section class="schedule-page" aria-labelledby="schedule-title">
    <header class="schedule-header">
      <div><h1 id="schedule-title">{{ 'My schedule' }}</h1><p>{{ 'View your pending and approved classroom bookings.' }}</p></div>
      <button class="schedule-primary" type="button" @click="emit('newBooking')"><Plus :size="17" aria-hidden="true" /> {{ 'New booking' }}</button>
    </header>
    <section class="schedule-surface" :aria-busy="!loaded && !error">
      <div class="schedule-toolbar">
        <div class="period-nav">
          <button type="button" @click="anchor = today">{{ 'Today' }}</button>
          <button type="button" :aria-label="'Previous period'" @click="navigate(-1)"><ChevronLeft :size="18" class="period-arrow" aria-hidden="true" /></button>
          <button type="button" :aria-label="'Next period'" @click="navigate(1)"><ChevronRight :size="18" class="period-arrow" aria-hidden="true" /></button>
        </div>
        <h2 aria-live="polite">{{ periodText }}</h2>
        <div class="view-switch" role="group" :aria-label="'Calendar view'">
          <button type="button" :aria-pressed="view === 'week'" @click="view = 'week'">{{ 'Week' }}</button>
          <button type="button" :aria-pressed="view === 'month'" @click="view = 'month'">{{ 'Month' }}</button>
        </div>
      </div>
      <p v-if="error" class="schedule-state" role="alert">{{ error }} <button type="button" @click="emit('retry')">{{ 'Retry' }}</button></p>
      <p v-else-if="!loaded" class="schedule-state" role="status">{{ 'Loading schedule…' }}</p>
      <template v-else>
        <div v-if="view === 'week'" class="desktop-calendar week-grid" :aria-label="'Week'">
          <div class="day-heading zone-heading">MYT</div>
          <div v-for="day in weekDays" :key="day" class="day-heading" :aria-current="day === today ? 'date' : undefined">
            <span>{{ formatDay(day, { weekday: 'short' }) }}</span><strong>{{ formatDay(day, { day: 'numeric' }) }}</strong>
          </div>
          <div class="hour-labels">
            <span v-for="hour in hours" :key="hour">{{ String(hour).padStart(2, '0') }}:00</span>
          </div>
          <div v-for="day in weekDays" :key="'week-' + day" class="week-column" :style="{ '--hours': hours.length }" :aria-label="formatDay(day, { dateStyle: 'full' })">
            <div class="hour-lines" aria-hidden="true"><span v-for="hour in hours" :key="hour"></span></div>
            <div v-for="entry in positionEvents(day)" :key="entry.item.id" class="week-event-position" :style="entry.style">
              <button type="button" class="calendar-event" :data-status="entry.item.status" :aria-label="eventLabel(entry.item)" @click="emit('details', entry.item.id)">
                <strong>{{ entry.item.room }}</strong>
                <span>{{ bookingTime(entry.item) }}</span>
                <small>{{ entry.item.building }} · {{ entry.item.type }}</small>
                <small>{{ statusText(entry.item.status) }}</small>
              </button>
            </div>
          </div>
        </div>
        <div v-else class="desktop-calendar month-grid" :aria-label="'Month'">
          <div v-for="day in monthDays.slice(0, 7)" :key="'heading-' + day" class="day-heading">{{ formatDay(day, { weekday: 'short' }) }}</div>
          <div v-for="day in monthDays" :key="day" class="month-day" :data-outside="!day.startsWith(anchor.slice(0, 7))" :aria-current="day === today ? 'date' : undefined">
            <span class="month-number" :aria-label="formatDay(day, { dateStyle: 'full' })">{{ formatDay(day, { day: 'numeric' }) }}</span>
            <button v-for="item in eventDays.get(day) ?? []" :key="item.id" type="button" class="calendar-event" :data-status="item.status" :aria-label="eventLabel(item)" @click="emit('details', item.id)">
              <strong>{{ item.room }}</strong><span>{{ bookingTime(item) }}</span><small>{{ item.building }} · {{ item.type }}</small><small>{{ statusText(item.status) }}</small>
            </button>
          </div>
        </div>
        <div v-if="eventDays.size" class="mobile-agenda">
          <section v-for="[day, items] in eventDays" :key="day">
            <h3>{{ formatDay(day, { dateStyle: 'full' }) }}</h3>
            <button v-for="item in items" :key="item.id" type="button" class="calendar-event" :data-status="item.status" @click="emit('details', item.id)">
              <span>{{ bookingTime(item) }}</span><strong>{{ item.room }}</strong><small>{{ item.building }} · {{ item.type }}</small><small>{{ statusText(item.status) }}</small>
            </button>
          </section>
        </div>
        <div v-else class="schedule-state" role="status"><CalendarDays :size="20" aria-hidden="true" /> {{ 'No pending or approved bookings in this period.' }}</div>
        <div class="schedule-legend">
          <span><i data-status="Approved" aria-hidden="true"></i>{{ 'Approved' }}</span>
          <span><i data-status="Pending" aria-hidden="true"></i>{{ 'Pending approval' }}</span>
          <span class="legend-zone">{{ 'Malaysia time (MYT)' }}</span>
        </div>
      </template>
    </section>
  </section>
</template>

<style scoped>
.schedule-page{display:grid;gap:16px;color:#172a43;container-type:inline-size}
.schedule-header,.schedule-toolbar,.period-nav,.view-switch,.schedule-legend{display:flex;align-items:center;flex-wrap:wrap;gap:8px}
.schedule-header{justify-content:space-between}
.schedule-header h1{font-size:clamp(25px,4vw,32px);font-weight:650;margin:0;line-height:1.15}
.schedule-header p{margin:4px 0 0;color:#475970}
.schedule-surface{min-width:0;background:#fff;border:1px solid #dde4ed;border-radius:8px;padding:16px}
.schedule-toolbar{margin-bottom:12px}
.schedule-toolbar h2{font-size:16px;font-weight:650;margin:0}
.view-switch,.legend-zone{margin-inline-start:auto}
button{min-height:44px;cursor:pointer}
.schedule-toolbar button,.schedule-state button,.schedule-primary{border:1px solid #a7b4c5;border-radius:6px;background:white;color:#19375e;padding:8px 10px;display:inline-flex;align-items:center;justify-content:center;gap:6px}
.period-nav button{min-width:44px}
:dir(rtl) .period-arrow{transform:rotate(180deg)}
.schedule-toolbar button[aria-pressed=true]{background:#e6edf8;border-color:#244c80;font-weight:650}
.schedule-primary{background:#214f83;color:white;border-color:#214f83;font-weight:650;padding-inline:14px}
button:hover{filter:brightness(.96)}
button:focus-visible{outline:2px solid #2159a0;outline-offset:2px}
.desktop-calendar{display:grid;border-block-start:1px solid #dce4ed;border-inline-start:1px solid #dce4ed;border-radius:6px;overflow:hidden}
.week-grid{grid-template-columns:52px repeat(7,minmax(0,1fr))}
.month-grid{grid-template-columns:repeat(7,minmax(0,1fr))}
.day-heading,.month-day,.week-column,.hour-labels{border-inline-end:1px solid #dce4ed;border-block-end:1px solid #dce4ed}
.day-heading{display:grid;text-align:center;padding:8px 2px;background:#f0f4f9;font-size:13px;color:#40536e}
.day-heading strong{font-size:17px;color:#172a43}
.day-heading[aria-current=date],.month-day[aria-current=date]{background:#e6edf8}
.zone-heading{align-content:center}
.hour-labels{display:grid;font-size:11px;color:#475970;text-align:center}
.hour-labels span,.hour-lines span{display:block;min-height:52px;border-block-end:1px solid #e5eaf1}
.hour-labels span{padding-top:4px}
.hour-labels span:last-child,.hour-lines span:last-child{border:0}
.week-column{position:relative}
.hour-lines{display:grid;grid-template-rows:repeat(var(--hours),minmax(52px,1fr));height:100%}
.week-event-position{position:absolute;padding:2px;min-width:0}
.calendar-event{display:grid;align-content:start;gap:2px;min-width:0;width:100%;text-align:start;border:1px solid transparent;border-inline-start:3px solid var(--event-edge);border-radius:5px;background:var(--event-bg);color:var(--event-text);padding:5px;font-size:12px;overflow-wrap:anywhere}
.week-event-position .calendar-event{height:100%;overflow:auto}
.calendar-event[data-status=Approved],i[data-status=Approved]{--event-edge:#2f7958;--event-bg:#e5f1e9;--event-text:#20533c}
.calendar-event[data-status=Pending],i[data-status=Pending]{--event-edge:#af7519;--event-bg:#fff1d8;--event-text:#674309}
.calendar-event small{font-size:11px}
.month-day{display:grid;align-content:start;gap:4px;min-height:84px;padding:4px}
.month-number{padding-inline:4px;font-size:13px;color:#40536e}
.month-day[data-outside=true]{background:#f5f7fa;color:#64748b}
.schedule-state{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:12px 0;padding:12px;background:#f3f6fa;border-radius:6px;color:#435570}
.schedule-legend{margin-top:12px;font-size:13px;color:#435570;gap:12px}
.schedule-legend span{display:flex;align-items:center;gap:6px}
.schedule-legend i{width:9px;height:9px;background:var(--event-edge);border-radius:50%}
.mobile-agenda{display:none}
@container(max-width:720px){
  .desktop-calendar{display:none}
  .mobile-agenda{display:grid;gap:12px}
  .mobile-agenda section{display:grid;gap:8px}
  .mobile-agenda h3{margin:0;font-size:15px;font-weight:650}
  .mobile-agenda .calendar-event{padding:8px 12px;font-size:14px}
  .mobile-agenda .calendar-event small{font-size:12px}
  .schedule-surface{padding:12px}
}
@container(max-width:410px){.view-switch{margin-inline-start:0}}
</style>
