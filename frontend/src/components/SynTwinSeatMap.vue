<script setup lang="ts">
import { Armchair, DoorOpen, Presentation } from 'lucide-vue-next'
import { seatsPerRow } from './spatialProjection'
const props = defineProps<{ capacity: number; unavailable: number[]; demoReserved: number[]; selected: number | null; canSelect: boolean }>()
function seatStatus(number: number) {
  if (props.demoReserved.includes(number)) return 'Demo reserved'
  if (props.unavailable.includes(number)) return 'Reserved'
  if (!props.canSelect) return 'Unavailable'
  return props.selected === number ? 'Selected' : 'Available'
}
defineEmits<{ select: [number: number] }>()
</script>

<template>
  <figure class="seat-view">
    <figcaption>{{ 'Illustrative seat arrangement' }} · {{ capacity }} {{ 'seats' }}</figcaption>
    <div :style="{ '--seats-per-side': seatsPerRow / 2 }" class="plan-viewport" tabindex="0" :aria-label="'Classroom seats'">
      <div class="room-plan">
        <div class="room-front">
          <div class="whiteboard"><Presentation :size="15" aria-hidden="true" /> {{ 'Whiteboard' }}</div>
          <div class="teaching-zone"><span class="lectern" aria-hidden="true"></span>{{ 'Teaching area' }}</div>
        </div>
        <div class="room-body">
          <div class="center-aisle"><span>{{ 'Aisle' }}</span></div>
          <div class="seat-controls" :aria-label="'Classroom seats'">
            <button v-for="number in capacity" :key="number" type="button"
              :style="{ gridColumn: (number - 1) % seatsPerRow + 1 + ((number - 1) % seatsPerRow >= seatsPerRow / 2 ? 1 : 0), gridRow: Math.ceil(number / seatsPerRow) }"
              :disabled="!canSelect || unavailable.includes(number)"
              :aria-pressed="seatStatus(number) === 'Selected'" :data-state="seatStatus(number)"
              :aria-label="`${'Seat'} ${number} · ${(seatStatus(number))}`"
              @click="$emit('select', number)">
              <Armchair :size="16" aria-hidden="true" />
              <strong>{{ String(number).padStart(2, '0') }}</strong>
              <span class="seat-state" aria-hidden="true">{{ { 'Demo reserved': '–', Reserved: '–', Unavailable: '×', Selected: '✓', Available: '○' }[seatStatus(number)] }}</span>
            </button>
          </div>
        </div>
        <div class="room-back"><span><DoorOpen :size="16" aria-hidden="true" /> {{ 'Entrance' }}</span></div>
      </div>
    </div>
    <ul class="seat-legend" :aria-label="'Seat status'">
      <li v-if="demoReserved.length">– {{ 'Demo reserved' }}</li><li>○ {{ 'Available' }}</li><li>– {{ 'Reserved' }}</li><li>× {{ 'Unavailable' }}</li><li>✓ {{ 'Selected' }}</li>
    </ul>
  </figure>
</template>

<style scoped>
.seat-view{margin:0;padding:12px;border:1px solid #d3deeb;background:#eff4fa;border-radius:8px;color:#172a43}
figcaption{margin:0 0 8px;font-size:13px;font-weight:550;color:#435875}
.plan-viewport{overflow:auto;padding:3px}
.room-plan{margin:auto;max-width:850px;min-width:422px;border:2px solid #516b89;border-radius:6px;background:#fff}
.room-front{padding:0 16px 8px;background:#e6eef8;border-bottom:1px solid #afc3da;text-align:center}
.whiteboard{margin:0 auto 8px;max-width:240px;display:flex;align-items:center;justify-content:center;gap:8px;padding:5px 8px;background:#233e60;color:#fff;border-radius:0 0 5px 5px;font-size:12px}
.teaching-zone{display:flex;align-items:center;justify-content:center;gap:8px;color:#2d496b;font-size:13px}
.lectern{width:18px;height:14px;border:1px solid #6f89a8;border-radius:3px;background:#cbdcf0}
.room-body{position:relative;padding:12px}
.center-aisle{position:absolute;inset:0 auto 0 50%;transform:translateX(-50%);width:40px;display:grid;place-items:center;border-inline:1px dashed #a4b5ca;background:#f3f7fc;pointer-events:none}
.center-aisle span{writing-mode:vertical-rl;color:#405a79;font-size:11px;letter-spacing:.03em}
.seat-controls{position:relative;display:grid;grid-template-columns:repeat(var(--seats-per-side),minmax(40px,1fr)) 40px repeat(var(--seats-per-side),minmax(40px,1fr));gap:6px}
button{display:flex;justify-content:center;align-items:center;gap:3px;position:relative;min-height:56px;padding:4px;border:1px solid #568575;border-radius:5px;background:#e8f3ee;color:#174735;cursor:pointer;font-size:13px}
button:disabled{background:#e8edf3;border-color:#a9bbd1;color:#44546a;cursor:not-allowed}
button:is([data-state=Reserved],[data-state="Demo reserved"]){background:#f4ece2;border-color:#a3825d;color:#694727}
button[aria-pressed=true]{background:#214f83;border-color:#214f83;color:white}
.seat-legend{display:flex;gap:8px 16px;flex-wrap:wrap;padding:0;margin:8px 0 0;list-style:none;color:#435875;font-size:12px}
button:hover:enabled,button:focus-visible,.plan-viewport:focus-visible{outline:2px solid #214f83;outline-offset:2px}
.seat-state{font-size:11px}
.room-back{display:flex;justify-content:flex-end;padding:6px 12px;border-top:1px solid #afc3da;background:#e6eef8}
.room-back span{display:inline-flex;gap:6px;align-items:center;color:#2d496b;font-size:12px}
@media(max-width:480px){.seat-view{padding:8px}.room-plan{min-width:404px}.room-body{padding:8px}.center-aisle{width:32px}.seat-controls{grid-template-columns:repeat(var(--seats-per-side),minmax(40px,1fr)) 32px repeat(var(--seats-per-side),minmax(40px,1fr));gap:4px}.seat-controls button svg{display:none}}
</style>
