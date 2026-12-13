<script setup lang="ts">
import { computed } from 'vue'

type Region = { id: string; name: string; seats: number; bookable: boolean; status: string }
const props = defineProps<{ regions: Region[]; selected: string; building: string }>()
const emit = defineEmits<{ select: [id: string] }>()
const columns = computed(() => Math.min(2, Math.max(1, props.regions.length)))
const height = computed(() => 96 + Math.ceil(props.regions.length / columns.value) * 208)
</script>

<template>
  <section class="spatial-map" :aria-label="'Building explorer'">
    <div class="map-toolbar"><strong>{{ building }} · {{ 'Schematic view' }}</strong></div>
    <div class="canvas">
      <svg :viewBox="`0 0 640 ${height}`" :aria-label="'Illustrative classroom layout'">
        <rect x="12" y="12" width="616" :height="height - 24" rx="8" class="map-outline" />
        <g v-for="(item, index) in regions" :key="item.id" role="button" tabindex="0"
          :class="{ selected: selected === item.id, bookable: item.bookable }"
          :aria-pressed="selected === item.id"
          :aria-label="`${item.name}, ${item.seats} ${'seats'}, ${item.status}`"
          :transform="`translate(${24 + (index % columns) * 300} ${24 + Math.floor(index / columns) * 208})`"
          @click="emit('select', item.id)" @keydown.enter.prevent="emit('select', item.id)" @keydown.space.prevent="emit('select', item.id)">
          <rect :width="columns === 1 ? 592 : 288" height="192" rx="3" class="region" />
          <text x="16" y="32" class="room-name">{{ item.name }}</text>
          <text x="16" y="56">{{ item.seats }} {{ 'seats' }}</text>
          <rect x="16" y="73" :width="columns === 1 ? 560 : 256" height="61" rx="4" class="room-interior" />
          <text x="28" y="108">{{ 'Classroom' }}</text>
          <text x="16" y="166">{{ item.bookable ? '○' : '×' }} {{ item.status }}</text>
        </g>
        <text x="32" :y="height - 28">{{ 'Diagram · room positions are illustrative' }}</text>
      </svg>
    </div>
    <p class="map-note">{{ 'Illustrative room regions · not a surveyed floor plan' }}</p>
  </section>
</template>

<style scoped>
.spatial-map{background:#eff4fa;color:#172a43;border:1px solid #d3deeb;border-radius:8px;min-width:0;padding:8px}
.map-toolbar{margin-bottom:8px;font-size:13px}
.room-interior{fill:#fff;fill-opacity:.65;stroke:#91a4bb;pointer-events:none}
.canvas{background:#f9fbfe;border-radius:6px}
.canvas svg{display:block;width:100%;height:auto}
.map-outline{fill:#f6f9fd;stroke:#a9bbd1;stroke-width:2}
.region{fill:#e8edf3;stroke:#91a4bb;stroke-width:2}
.bookable .region{fill:#e8f3ee;stroke:#568575}
.selected .region{stroke:#214f83;stroke-width:4}
g{cursor:pointer}
g:hover .region,g:focus-visible .region{stroke:#214f83;stroke-width:4}
g:focus-visible{outline:2px solid #214f83;outline-offset:2px}
text{fill:#18304d;font-size:15px;pointer-events:none}
.room-name{font-weight:700;font-size:19px}
.map-note{margin:8px 0 0;font-size:12px;color:#465974}
</style>
