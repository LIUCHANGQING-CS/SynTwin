<script setup lang="ts">
import { Pause, Play, SkipBack, SkipForward } from 'lucide-vue-next'
import { computed, onBeforeUnmount, ref, watch } from 'vue'

const props = defineProps<{
  sessions: { time: string; label: string; bookable: number }[]
  selected: string
  roomCount: number
  date: string
  ready: boolean
}>()
const emit = defineEmits<{ change: [time: string] }>()
const playing = ref(false)
const index = computed(() => props.sessions.findIndex(session => session.time === props.selected))
let timer: ReturnType<typeof setInterval> | undefined

function stop() {
  playing.value = false
  clearInterval(timer)
}

function select(time: string) {
  stop()
  emit('change', time)
}

function step(offset: number) {
  const target = props.sessions[index.value + offset]
  if (target) select(target.time)
}

function toggle() {
  if (playing.value) { stop(); return }
  const first = props.sessions[0]
  if (!first || props.sessions.length < 2) return
  if (index.value < 0 || index.value === props.sessions.length - 1) emit('change', first.time)
  playing.value = true
  timer = setInterval(() => {
    const target = props.sessions[index.value + 1]
    if (!target) stop()
    else {
      emit('change', target.time)
      if (index.value + 1 === props.sessions.length - 1) stop()
    }
  }, 1800)
}

watch(() => [props.date, props.ready], stop)
onBeforeUnmount(stop)
defineExpose({ stop })
</script>

<template>
  <section class="session-control" aria-label="Schedule playback">
    <header>
      <div><h2>Session timeline</h2><p>{{ date }} · Malaysia time</p></div>
      <div class="transport" role="group" aria-label="Playback controls">
        <button type="button" aria-label="Previous session" :disabled="index <= 0" @click="step(-1)"><SkipBack :size="15" aria-hidden="true" /></button>
        <button type="button" class="play" :disabled="sessions.length < 2" @click="toggle">
          <Pause v-if="playing" :size="15" aria-hidden="true" /><Play v-else :size="15" aria-hidden="true" />
          {{ playing ? 'Pause' : 'Play schedule' }}
        </button>
        <button type="button" aria-label="Next session" :disabled="index >= sessions.length - 1" @click="step(1)"><SkipForward :size="15" aria-hidden="true" /></button>
      </div>
    </header>
    <div class="sessions" role="group" aria-label="Scheduled sessions">
      <button v-for="session in sessions" :key="session.time" type="button" :aria-pressed="selected === session.time" @click="select(session.time)">
        <strong>{{ session.label }}</strong>
        <span>{{ session.bookable }} / {{ roomCount }} rooms bookable</span>
        <span class="session-meter" aria-hidden="true"><i :style="{ width: (roomCount ? session.bookable / roomCount * 100 : 0) + '%' }"></i></span>
      </button>
    </div>
  </section>
</template>

<style scoped>
.session-control{border:1px solid var(--line,#d6dfe6);border-radius:8px;background:var(--dark-surface,#fff);color:var(--dark-ink,#182f43);padding:14px 16px}
header,.transport{display:flex;align-items:center;gap:8px}header{justify-content:space-between;flex-wrap:wrap;margin-bottom:12px}
h2,p{margin:0}h2{font-size:17px}p{font-size:12px;color:var(--muted,#5b6c7b)}
button{font:inherit;cursor:pointer}
.transport button{min-height:36px;min-width:36px;display:inline-flex;justify-content:center;align-items:center;gap:6px;border:1px solid var(--line,#cbd7e0);border-radius:5px;background:var(--dark-raised,#fff);color:inherit;padding:5px 8px}
.transport .play{background:#214d72;color:#fff;border-color:#214d72;font-size:13px;font-weight:650}
button:disabled{opacity:.45;cursor:not-allowed}
button:focus-visible{outline:2px solid #4b87b5;outline-offset:2px}
.sessions{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,133px),1fr));gap:6px}
.sessions button{display:grid;gap:4px;text-align:left;min-height:62px;padding:8px;border:1px solid var(--line,#d4dfe6);border-radius:5px;background:var(--dark-raised,#f9fbfc);color:inherit}
.sessions button:hover{border-color:#81a5bf}.sessions button[aria-pressed=true]{background:var(--dark-selected,#e8f1f8);border-color:#4e85ad}
.sessions strong{font-size:13px}.sessions span{font-size:11px;color:var(--muted,#566a7c)}
.session-meter{display:block;height:3px;margin-top:2px;background:#b4c3cf55;border-radius:2px;overflow:hidden}
.session-meter i{display:block;height:100%;background:#488b75}
</style>
