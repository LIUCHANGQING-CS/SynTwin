<script setup lang="ts">
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ArrowUpRight, Box, Crosshair, MapPin, DoorOpen, Expand, Focus, Layers, Minus, Plus, Shrink, Armchair } from 'lucide-vue-next'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { drawProjection, focusCenter, pickProjectedRoom, pickProjectedSeat, type TwinRoom } from './spatialProjection'
import { doorSchedule, drawWalkPerspective, pickWalkSeat, type ProjectedDoor } from './roomPerspective'
import { createWalkDepthRenderer, type WalkDepthRenderer } from './walkDepthRenderer'
import { advanceWalk, eyeInDoor, nearbyDoor, walkSpawn, walkZone, type RoomEye, type WalkDoor, type WalkZone } from './walkScene'

const props = defineProps<{
  regions: TwinRoom[]
  selected: string
  building: string
  context?: string
  compact?: boolean
  preview?: boolean
  roomAction?: boolean
  selectedSeat?: number | null
}>()
const emit = defineEmits<{ select: [id: string]; open: [id: string]; seat: [number]; inspect: []; reserve: [] }>()
const viewer = ref<HTMLElement>()
const canvas = ref<HTMLCanvasElement>()
const depthCanvas = ref<HTMLCanvasElement>()
let depthRenderer: WalkDepthRenderer | undefined
let depthInitialized = false
let viewportWidth = 0
let viewportHeight = 0
const viewport = ref<HTMLElement>()
const defaultAngle = .42
const defaultElevation = .62
const angle = ref(defaultAngle)
const elevation = ref(defaultElevation)
const zoom = ref(1)
const focused = ref(false)
const seatLayer = ref(false)
const interior = ref(false)
const aerial = ref(false)
type Direction = 'forward' | 'back' | 'left' | 'right'
const walkDirections = new Set<Direction>()
const walkingZone = ref<WalkZone>({ kind: 'exterior', level: 0 })
const doorInReach = ref<WalkDoor>()
const openDoors = ref<ReadonlySet<string>>(new Set())
const doorProgress = new Map<string, number>()
const passableDoors = new Set<string>()
let projectedDoors: ProjectedDoor[] = []
let seatFaces: ReturnType<typeof drawWalkPerspective>['seatFaces'] = []
const walkButtons = [
  { direction: 'forward', label: 'Walk forward', icon: ArrowUp },
  { direction: 'left', label: 'Step left', icon: ArrowLeft },
  { direction: 'back', label: 'Walk backward', icon: ArrowDown },
  { direction: 'right', label: 'Step right', icon: ArrowRight },
] as const
let interiorEye: RoomEye | undefined
let walkFrame = 0
const walkingRoom = computed(() => walkingZone.value.kind === 'room' ? walkingZone.value.room.id : '')
const walkingLabel = computed(() => {
  if (aerial.value) return 'N28 · Aerial view'
  const zone = walkingZone.value
  if (zone.kind === 'exterior') return 'Outside the building'
  if (zone.kind === 'stairs') return 'Stairwell · Levels 1 and 2'
  return `Level ${zone.level + 1} · ${zone.kind === 'room' ? zone.room.name : 'Corridor'}`
})
const walkRoomRecord = computed(() => props.regions.find(room =>
  room.id === (walkingRoom.value || doorInReach.value?.id)))
const walkRoomStatus = computed(() => walkRoomRecord.value ? doorSchedule(walkRoomRecord.value) : '')
const doorAction = computed(() => {
  const door = doorInReach.value
  return door ? `${openDoors.value.has(door.id) ? 'Close' : 'Open'} ${door.name}` : ''
})
const seatControlsVisible = computed(() => interior.value ? !!(props.roomAction && walkingRoom.value) : seatLayer.value)
const hoveredSeat = ref<number | null>(null)
const activeSeat = computed(() => hoveredSeat.value ?? props.selectedSeat ?? null)
const canReserveSeat = computed(() =>
  props.roomAction && props.selectedSeat != null && (!interior.value || walkingRoom.value === props.selected)
  && seatStatus(props.selectedSeat) === 'Selected')
const camera = { angle: defaultAngle, elevation: defaultElevation, zoom: 1, centerX: 0, centerZ: 0 }
let reducedMotion: MediaQueryList | undefined
let lastFrame = 0
const topDown = ref(false)
const hovered = ref('')
const fullscreen = ref(false)
const dialog = ref<HTMLDialogElement>()
const dialogOpen = ref(false)
const presentationButton = ref<HTMLButtonElement>()
const presenting = computed(() => fullscreen.value || dialogOpen.value)
const message = ref('')
const selectedRoom = computed(() => props.regions.find(room => room.id === props.selected) ?? props.regions[0])
const hasReserved = computed(() => props.regions.some(room => room.occupied?.some(seat => !room.demoReserved?.includes(seat))))
const hasSample = computed(() => props.regions.some(room => room.demoReserved?.length))

let observer: ResizeObserver | undefined
let animation = 0
let areas: ReturnType<typeof drawProjection> = { rooms: [], seats: [] }
let suppressProjectionClick = false
let gesture: { pointer: number; startX: number; startY: number; angle: number; elevation: number; lookYaw: number; lookPitch: number; dragged: boolean } | undefined

function render(timestamp: number) {
  const target = canvas.value
  if (!target) return
  const width = viewportWidth
  const height = viewportHeight
  if (width < 1 || height < 1) return
  const depthTarget = depthCanvas.value
  if (interior.value && depthTarget && !depthInitialized) {
    depthInitialized = true
    depthRenderer = createWalkDepthRenderer(depthTarget)
    depthTarget.dataset.renderer = depthRenderer ? 'depth' : 'canvas'
  }
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  const pixelWidth = Math.round(width * dpr)
  const pixelHeight = Math.round(height * dpr)
  if (target.width !== pixelWidth) target.width = pixelWidth
  if (target.height !== pixelHeight) target.height = pixelHeight
  if (interior.value && depthRenderer && depthTarget) {
    const scale = Math.min(dpr, 1.5, Math.sqrt(1500000 / (width * height)))
    const depthWidth = Math.round(width * scale)
    const depthHeight = Math.round(height * scale)
    if (depthTarget.width !== depthWidth) depthTarget.width = depthWidth
    if (depthTarget.height !== depthHeight) depthTarget.height = depthHeight
  }
  const drawing = target.getContext('2d')
  if (!drawing) {
    message.value = 'The projection is unavailable in this browser. Use the room list to continue.'
    return
  }
  drawing.setTransform(dpr, 0, 0, dpr, 0, 0)
  const elapsed = lastFrame ? Math.min(timestamp - lastFrame, 50) : 17
  const smoothing = reducedMotion?.matches || gesture?.dragged ? 1 : 1 - Math.exp(-elapsed / 76)
  if (interior.value && interiorEye) {
    const now = walkFrame ? (timestamp - walkFrame) / 1000 : .016
    walkFrame = walkDirections.size ? timestamp : 0
    if (walkDirections.size) stepWalk(now)
    const eye = interiorEye
    const zone = walkZone(props.regions, eye)
    const reachable = aerial.value ? undefined : nearbyDoor(props.regions, eye)
    if (reachable?.id !== doorInReach.value?.id) doorInReach.value = reachable
    const activeRoom = zone.kind === 'room' ? zone.room.id : ''
    if (zone.kind !== walkingZone.value.kind || zone.level !== walkingZone.value.level || activeRoom !== walkingRoom.value) {
      walkingZone.value = zone
      hoveredSeat.value = null
      message.value = ''
      if (activeRoom && activeRoom !== props.selected) emit('select', activeRoom)
    }
    let movingDoor = false
    for (const [id, progress] of doorProgress) {
      const goal = openDoors.value.has(id) ? 1 : 0
      const rate = reducedMotion?.matches ? 1 : Math.min(.35, Math.max(1, elapsed) / 190)
      const next = goal > progress ? Math.min(goal, progress + rate) : Math.max(goal, progress - rate)
      doorProgress.set(id, next)
      if (next === 1 && goal === 1) passableDoors.add(id)
      else passableDoors.delete(id)
      if (next !== goal) movingDoor = true
    }
    const view = aerial.value ? { x: 8.7, y: 16.9, z: 30.4, yaw: -.095, pitch: -.51 } : eye
    const scene = drawWalkPerspective(drawing, width, height, props.regions, view, activeRoom, zoom.value * (aerial.value ? 1.22 : 1),
      doorProgress, reachable?.id ?? '', activeRoom === props.selected ? props.selectedSeat : null, hoveredSeat.value, props.building, depthRenderer)
    seatFaces = scene.seatFaces
    areas = { rooms: [], seats: scene.seats }
    projectedDoors = scene.doors
    if (walkDirections.size || movingDoor) invalidate()
    return
  }
  projectedDoors = []
  seatFaces = []
  const targetCamera = {
    angle: topDown.value ? 0 : angle.value,
    elevation: topDown.value ? Math.PI / 2 : elevation.value,
    zoom: zoom.value * (focused.value ? 1.76 : 1),
    ...(focused.value ? focusCenter(props.regions, selectedRoom.value?.id ?? '') : { centerX: 0, centerZ: 0 }),
  }
  const moving = updateCamera(camera, targetCamera, smoothing, 'angle')
  lastFrame = moving ? timestamp : 0
  areas = drawProjection(drawing, width, height, {
    rooms: props.regions, selected: selectedRoom.value?.id ?? '', hovered: hovered.value,
    ...camera, seatLayer: seatLayer.value, selectedSeat: props.selectedSeat,
    hoveredSeat: hoveredSeat.value,
  })
  if (moving) invalidate()
}

function updateCamera<Camera extends Record<string, number>>(current: Camera, target: Camera, smoothing: number, heading: keyof Camera) {
  let moving = false
  for (const key of Object.keys(current) as (keyof Camera)[]) {
    let delta = target[key] - current[key]
    if (key === heading) delta = Math.atan2(Math.sin(delta), Math.cos(delta))
    if (Math.abs(delta) <= .002 || smoothing === 1) current[key] = (current[key] + delta) as Camera[typeof key]
    else {
      current[key] = (current[key] + delta * smoothing) as Camera[typeof key]
      moving = true
    }
  }
  return moving
}

function stepWalk(elapsed: number) {
  if (!interiorEye) return
  const forward = Number(walkDirections.has('forward')) - Number(walkDirections.has('back'))
  const lateral = Number(walkDirections.has('right')) - Number(walkDirections.has('left'))
  Object.assign(interiorEye, advanceWalk(props.regions, interiorEye, forward, lateral, elapsed, passableDoors))
}

function clearWalk() {
  walkDirections.clear()
  walkFrame = 0
}

function resetWalk() {
  clearWalk()
  aerial.value = false
  interiorEye = walkSpawn(props.regions)
  walkingZone.value = { kind: 'exterior', level: 0 }
  openDoors.value = new Set()
  doorInReach.value = undefined
  doorProgress.clear()
  passableDoors.clear()
  projectedDoors = []
  seatFaces = []
  hoveredSeat.value = null
  message.value = ''
  zoom.value = 1
  invalidate()
}

function toggleInterior() {
  if (!selectedRoom.value) return
  interior.value = !interior.value
  if (interior.value) {
    resetWalk()
    emit('inspect')
    void nextTick(() => viewport.value?.focus())
  } else clearWalk()
}

function holdDirection(event: PointerEvent, direction: Direction) {
  if (event.button !== 0) return
  event.preventDefault()
  const target = event.currentTarget as HTMLElement
  target.setPointerCapture(event.pointerId)
  walkDirections.add(direction)
  stepWalk(.035)
  invalidate()
}

function releaseDirection(direction: Direction) {
  walkDirections.delete(direction)
  if (!walkDirections.size) walkFrame = 0
}

const directionKeys: Record<string, Direction> = { w: 'forward', a: 'left', s: 'back', d: 'right' }

function releaseKey(event: KeyboardEvent) {
  const direction = directionKeys[event.key.toLowerCase()]
  if (direction) releaseDirection(direction)
}

function invalidate() {
  if (animation) return
  animation = requestAnimationFrame(timestamp => { animation = 0; render(timestamp) })
}

function pointerHit(event: MouseEvent) {
  const frame = viewport.value?.getBoundingClientRect()
  if (!frame) return {}
  const x = event.clientX - frame.left
  const y = event.clientY - frame.top
  return {
    room: pickProjectedRoom(areas.rooms, x, y),
    seat: interior.value ? pickWalkSeat(seatFaces, x, y) : pickProjectedSeat(areas.seats, x, y),
    door: projectedDoors.find(hit => x >= hit.left && x <= hit.right && y >= hit.top && y <= hit.bottom)?.door,
  }
}

function seatStatus(number: number) {
  const room = interior.value ? props.regions.find(item => item.id === walkingRoom.value) : selectedRoom.value
  if (room?.demoReserved?.includes(number)) return 'Demo hold'
  if (room?.occupied?.includes(number)) return 'Reserved'
  if (room?.freeSeats !== undefined) return props.selectedSeat === number ? 'Selected' : 'Available'
  return 'Unavailable for seat booking'
}

function selectSeat(number: number) {
  if (!props.roomAction || (interior.value && walkingRoom.value !== props.selected)) return
  if (seatStatus(number) === 'Available') {
    message.value = ''
    emit('seat', number)
  } else if (seatStatus(number) !== 'Selected') {
    message.value = 'Seat ' + number + ' · ' + seatStatus(number)
  }
}

function toggleSeatLayer() {
  seatLayer.value = !seatLayer.value
  focused.value = seatLayer.value
  topDown.value = seatLayer.value
  zoom.value = 1
  hoveredSeat.value = null
  message.value = ''
  if (seatLayer.value) emit('inspect')
}

const bookableSeatNumbers = computed(() => {
  const room = interior.value ? props.regions.find(item => item.id === walkingRoom.value) : selectedRoom.value
  if (room?.freeSeats === undefined) return []
  const blocked = new Set(room.occupied)
  return Array.from({ length: room.seats }, (_, index) => index + 1).filter(number => !blocked.has(number))
})

function toggleAerial() {
  clearWalk()
  aerial.value = !aerial.value
  zoom.value = 1
  if (!aerial.value) void nextTick(() => viewport.value?.focus({ preventScroll: true }))
}

function begin(event: PointerEvent) {
  if (aerial.value) return
  if (event.button !== 0 || gesture) return
  suppressProjectionClick = false
  gesture = { pointer: event.pointerId, startX: event.clientX, startY: event.clientY, angle: angle.value, elevation: elevation.value, lookYaw: interiorEye?.yaw ?? 0, lookPitch: interiorEye?.pitch ?? 0, dragged: false }
  viewport.value?.setPointerCapture(event.pointerId)
}

function move(event: PointerEvent) {
  if (gesture?.pointer === event.pointerId) {
    const horizontal = event.clientX - gesture.startX
    const vertical = event.clientY - gesture.startY
    if (Math.hypot(horizontal, vertical) > 5) gesture.dragged = true
    if (gesture.dragged && interior.value && interiorEye) {
      interiorEye.yaw = gesture.lookYaw + horizontal / 135
      interiorEye.pitch = Math.max(-.70, Math.min(.70, gesture.lookPitch + vertical / 180))
      invalidate()
    } else if (gesture.dragged && !topDown.value) {
      angle.value = gesture.angle + horizontal / 130
      elevation.value = Math.max(.29, Math.min(1.21, gesture.elevation + vertical / 210))
    }
    return
  }
  const hit = pointerHit(event)
  hovered.value = hit.room ?? (hit.seat ? 'seat' : hit.door ? 'door' : '')
  hoveredSeat.value = hit.seat ?? null
}

function finish(event: PointerEvent) {
  if (gesture?.pointer !== event.pointerId) return
  suppressProjectionClick = gesture.dragged || event.type === 'pointercancel'
  gesture = undefined
}

function toggleDoor(door = doorInReach.value) {
  if (!door || !interiorEye || doorInReach.value?.id !== door.id) return
  const next = new Set(openDoors.value)
  if (next.has(door.id)) {
    if (eyeInDoor(interiorEye, door)) {
      message.value = 'Step away from the doorway before closing it.'
      return
    }
    next.delete(door.id)
    passableDoors.delete(door.id)
  } else {
    next.add(door.id)
  }
  if (!doorProgress.has(door.id)) doorProgress.set(door.id, 0)
  openDoors.value = next
  message.value = ''
  viewport.value?.focus({ preventScroll: true })
  invalidate()
}

function activateProjection(event: MouseEvent) {
  if (suppressProjectionClick) return
  const hit = pointerHit(event)
  if (hit.door && (!openDoors.value.has(hit.door.id) || !hit.seat)) toggleDoor(hit.door)
  else if (hit.seat) selectSeat(hit.seat)
  else if (hit.room) emit('select', hit.room)
}

function changeZoom(delta: number) {
  zoom.value = Math.max(.72, Math.min(1.72, Number((zoom.value + delta).toFixed(2))))
}

function reset() {
  if (interior.value) {
    resetWalk()
    return
  }
  angle.value = defaultAngle
  elevation.value = defaultElevation
  zoom.value = 1
  topDown.value = false
  focused.value = false
  seatLayer.value = false
  hoveredSeat.value = null
}

function keyboard(event: KeyboardEvent) {
  if (event.target !== viewport.value) return
  if (aerial.value && !['+', '=', '-', 'Home'].includes(event.key)) return
  if (interior.value && interiorEye && !event.ctrlKey && !event.metaKey && !event.altKey) {
    if (event.key.toLowerCase() === 'e') {
      event.preventDefault()
      if (!event.repeat) toggleDoor()
      return
    }
    const direction = directionKeys[event.key.toLowerCase()]
    if (direction) {
      event.preventDefault()
      if (!walkDirections.has(direction)) {
        walkDirections.add(direction)
        stepWalk(.035)
        invalidate()
      }
      return
    }
    if (event.key.startsWith('Arrow')) {
      interiorEye.yaw += event.key === 'ArrowLeft' ? -.15 : event.key === 'ArrowRight' ? .15 : 0
      const delta = event.key === 'ArrowUp' ? .12 : event.key === 'ArrowDown' ? -.12 : 0
      interiorEye.pitch = Math.max(-.70, Math.min(.70, interiorEye.pitch + delta))
      invalidate()
      event.preventDefault()
      return
    }
  }
  switch (event.key) {
    case 'ArrowLeft': topDown.value = false; angle.value -= Math.PI / 12; break
    case 'ArrowRight': topDown.value = false; angle.value += Math.PI / 12; break
    case 'ArrowUp': topDown.value = false; elevation.value = Math.min(1.21, elevation.value + .14); break
    case 'ArrowDown': topDown.value = false; elevation.value = Math.max(.29, elevation.value - .14); break
    case '+':
    case '=': changeZoom(.18); break
    case '-': changeZoom(-.18); break
    case 'Home': reset(); break
    default: return
  }
  event.preventDefault()
}

function syncFullscreen() {
  fullscreen.value = document.fullscreenElement === viewer.value
  invalidate()
}

function closeDialog() {
  dialogOpen.value = false
  void nextTick(() => presentationButton.value?.focus())
}

async function presentation() {
  if (dialogOpen.value) {
    dialog.value?.close()
    return
  }
  if (fullscreen.value) {
    await document.exitFullscreen()
    return
  }
  try {
    await viewer.value?.requestFullscreen()
  } catch {
    if (!dialog.value) return
    dialogOpen.value = true
    await nextTick()
    dialog.value.showModal()
    presentationButton.value?.focus()
    invalidate()
  }
}

async function openRoom(id: string) {
  if (fullscreen.value) await document.exitFullscreen().catch(() => {})
  if (dialogOpen.value) dialog.value?.close()
  emit('open', id)
}

async function reserveSeat() {
  if (!canReserveSeat.value) return
  if (fullscreen.value) await document.exitFullscreen().catch(() => {})
  if (dialogOpen.value) dialog.value?.close()
  emit('reserve')
}

watch([() => props.regions, () => props.selected, angle, elevation, zoom, topDown, hovered, focused, seatLayer, hoveredSeat, interior, aerial, () => props.selectedSeat], invalidate)
watch([() => props.context, () => props.selected], () => { hoveredSeat.value = null; message.value = '' })

onMounted(() => {
  reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
  observer = new ResizeObserver(entries => {
    const bounds = entries[0]?.contentRect
    if (!bounds) return
    viewportWidth = bounds.width
    viewportHeight = bounds.height
    invalidate()
  })
  if (viewport.value) observer.observe(viewport.value)
  document.addEventListener('fullscreenchange', syncFullscreen)
  window.addEventListener('keyup', releaseKey)
  window.addEventListener('blur', clearWalk)
  invalidate()
})

function loseDepthContext(event: Event) {
  event.preventDefault()
  depthRenderer = undefined
  if (depthCanvas.value) depthCanvas.value.dataset.renderer = 'canvas'
  invalidate()
}

function restoreDepthContext() {
  depthInitialized = false
  invalidate()
}

onBeforeUnmount(() => {
  depthRenderer?.dispose()
  observer?.disconnect()
  document.removeEventListener('fullscreenchange', syncFullscreen)
  window.removeEventListener('keyup', releaseKey)
  window.removeEventListener('blur', clearWalk)
  if (animation) cancelAnimationFrame(animation)
})
</script>

<template>
  <dialog ref="dialog" class="presentation-dialog" aria-label="Digital twin presentation" @close="closeDialog"></dialog>
  <Teleport :to="dialog ?? 'body'" :disabled="!dialogOpen">
  <section ref="viewer" class="projection" :class="{ compact, presenting }" aria-label="Building projection">
    <header class="projection-header">
      <div class="projection-heading">
        <span class="building-mark"><Box :size="20" aria-hidden="true" /></span>
        <div><strong>{{ building ? 'Building ' + building : 'Campus' }}</strong><small>{{ context || 'Architectural model' }}</small></div>
      </div>
      <div v-if="!compact" class="projection-controls" role="group" aria-label="Projection controls">
        <button v-if="selectedRoom" type="button" class="interior-toggle"
          :aria-label="interior ? 'Return to building' : 'Start walkthrough'" @click="toggleInterior">
          <ArrowLeft v-if="interior" :size="16" aria-hidden="true" /><DoorOpen v-else :size="16" aria-hidden="true" />
          {{ interior ? 'Building view' : 'Start walkthrough' }}
        </button>
        <button v-if="!interior" type="button" :title="topDown ? 'Perspective view' : 'Top view'" :aria-label="topDown ? 'Perspective view' : 'Top view'" :aria-pressed="topDown" @click="topDown = !topDown"><Layers :size="17" aria-hidden="true" /></button>
        <button v-if="selectedRoom && !interior" type="button" :title="focused ? 'Fit building' : 'Focus selected room'" :aria-label="focused ? 'Fit building' : 'Focus selected room'"
          :aria-pressed="focused" @click="focused = !focused; zoom = 1"><Focus :size="17" aria-hidden="true" /></button>
        <button v-if="roomAction && !interior" type="button" title="Seat layer" aria-label="Seat layer" :aria-pressed="seatLayer" @click="toggleSeatLayer">
          <Armchair :size="17" aria-hidden="true" />
        </button>
        <button type="button" title="Zoom out" aria-label="Zoom out" :disabled="zoom <= .72" @click="changeZoom(-.18)"><Minus :size="17" aria-hidden="true" /></button>
        <button type="button" title="Zoom in" aria-label="Zoom in" :disabled="zoom >= 1.72" @click="changeZoom(.18)"><Plus :size="17" aria-hidden="true" /></button>
        <button type="button" title="Reset view" aria-label="Reset view" @click="reset"><Crosshair :size="17" aria-hidden="true" /></button>
        <button ref="presentationButton" type="button" :title="presenting ? 'Exit presentation' : 'Full screen presentation'" :aria-label="presenting ? 'Exit presentation' : 'Full screen presentation'" @click="presentation">
          <Shrink v-if="presenting" :size="17" aria-hidden="true" /><Expand v-else :size="17" aria-hidden="true" />
        </button>
      </div>
    </header>
    <div v-if="interior" class="viewpoint-bar">
      <div class="viewpoint-location"><MapPin :size="15" aria-hidden="true" /><strong aria-live="polite" :title="walkingLabel">{{ walkingLabel }}</strong></div>
      <div class="viewpoint-actions">
        <button v-if="walkingZone.kind === 'exterior'" type="button" @click="toggleAerial">{{ aerial ? 'Street view' : 'Aerial view' }}</button>
        <button type="button" aria-label="Return to entrance" @click="resetWalk">Entrance</button>
      </div>
    </div>
    <div ref="viewport" class="projection-viewport" :class="{ 'is-over-room': hovered, 'is-walkthrough': interior }"
      role="region" :aria-label="aerial ? 'N28 aerial view' : interior ? 'Interactive building walkthrough. Use W A S D to walk and arrow keys to look around. Use E near a door to open or close it.' : 'Interactive 3D model. Use arrow keys to orbit, plus and minus to zoom, or Home to reset.'"
      tabindex="0" @keydown="keyboard" @blur="clearWalk" @pointerdown="begin" @pointermove="move" @pointerup="finish" @pointercancel="finish" @lostpointercapture="finish" @click="activateProjection" @pointerleave="hovered = ''; hoveredSeat = null">
      <canvas ref="depthCanvas" class="depth-canvas" v-show="interior" aria-hidden="true"
        @webglcontextlost="loseDepthContext" @webglcontextrestored="restoreDepthContext"></canvas>
      <canvas ref="canvas" aria-hidden="true"></canvas>
      <span v-if="!compact" class="view-tag">{{ aerial ? 'N28 aerial view' : interior ? 'First-person walkthrough' : topDown ? 'Plan view' : 'Axonometric view' }}</span>
      <span v-if="!compact && !interior" class="view-hint">{{ seatLayer ? 'Select an available seat' : topDown ? 'Select a classroom' : 'Drag to orbit' }}</span>
      <button v-if="interior && doorInReach" class="door-action" type="button" @pointerdown.stop @click.stop="toggleDoor()">
        <DoorOpen :size="16" aria-hidden="true" /><span>{{ doorAction }}</span><kbd>E</kbd>
      </button>
      <div v-if="interior && !aerial" class="walk-pad" role="group" aria-label="Walking controls" @pointerdown.stop @pointerup.stop>
        <button v-for="{direction, label, icon} in walkButtons" :key="direction" type="button" :data-dir="direction" :aria-label="label"
          @pointerdown.stop="holdDirection($event, direction)" @pointerup.stop="releaseDirection(direction)"
          @pointercancel.stop="releaseDirection(direction)" @lostpointercapture="releaseDirection(direction)"
          @click.stop="event => { if (!event.detail) { walkDirections.add(direction); stepWalk(.05); releaseDirection(direction); invalidate() } }">
          <component :is="icon" :size="19" aria-hidden="true" />
        </button>
      </div>
    </div>
    <div v-if="interior && !aerial" class="keyboard-guide">
      <span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> Walk</span>
      <span>Drag to look</span>
      <span>{{ walkingRoom ? 'Click a seat to select it' : 'E to operate doors' }}</span>
    </div>
    <div v-if="interior && walkRoomRecord" class="walk-room-status" aria-live="polite">
      <div>
        <strong>{{ walkRoomRecord.id.toUpperCase() }} · {{ walkRoomRecord.name }}</strong>
        <span>{{ walkingRoom ? 'Inside classroom' : 'At the classroom door' }}<template v-if="context"> · {{ context }}</template></span>
      </div>
      <span class="room-state" :data-bookable="walkRoomRecord.bookable">{{ walkRoomStatus }}</span>
    </div>
    <div v-if="!interior" class="projection-room-list" role="group" aria-label="Classrooms in the projection">
      <button v-for="room in regions" :key="room.id" type="button" :aria-pressed="room.id === selectedRoom?.id"
        @click="emit('select', room.id)" @mouseenter="hovered = room.id" @mouseleave="hovered = ''">
        <span class="room-code">{{ room.id.toUpperCase() }}</span>
        <span class="room-detail"><strong>{{ room.name }}</strong><small>{{ room.freeSeats === undefined ? room.seats + ' seats' : room.freeSeats + ' / ' + room.seats + ' seats available' }}</small></span>
        <span v-if="!preview" class="room-state" :data-bookable="room.bookable">{{ room.status }}</span>
      </button>
    </div>
    <div v-if="seatControlsVisible" class="seat-operation">
      <div><strong>{{ activeSeat === null ? 'Seat layer' : 'Seat ' + activeSeat }}</strong>
        <small>{{ activeSeat === null ? 'Select a seat in the model or from the list.' : seatStatus(activeSeat) }}</small></div>
      <label>Available seats
        <select :value="selectedSeat ?? ''" :disabled="!bookableSeatNumbers.length"
          @change="selectSeat(Number(($event.target as HTMLSelectElement).value))">
          <option value="" disabled>{{ bookableSeatNumbers.length ? 'Select a seat' : 'No available seats' }}</option>
          <option v-for="number in bookableSeatNumbers" :key="number" :value="number">Seat {{ number }}</option>
        </select>
      </label>
      <button v-if="canReserveSeat" type="button" class="inspect-room reserve-seat" @click="reserveSeat">Use seat {{ selectedSeat }} <ArrowUpRight :size="14" aria-hidden="true" /></button>
    </div>
    <footer class="projection-footer">
      <p>{{ preview ? 'Schematic model · Booking status is available in the workspace' : interior ? 'Illustrative architecture and classroom fixtures · Scheduled availability' : 'Schematic classroom overview · Scheduled availability' }}</p>
      <span v-if="hasReserved" class="seat-key">Reserved seats</span>
      <span v-if="hasSample" class="seat-key sample">Demo holds</span>
      <button v-if="roomAction && selectedRoom" class="inspect-room" type="button" @click="openRoom(selectedRoom.id)">Inspect seats <ArrowUpRight :size="14" aria-hidden="true" /></button>
    </footer>
    <p v-if="message" class="projection-message" role="status">{{ message }}</p>
  </section>
  </Teleport>
</template>

<style scoped>
.projection{display:flex;flex-direction:column;min-width:0;overflow:hidden;border:1px solid #c7d3db;border-radius:8px;background:#fff;color:#1c3549;color-scheme:light}
.projection-header,.projection-heading,.projection-controls,.projection-footer{display:flex;align-items:center;gap:10px}
.projection-header{justify-content:space-between;flex-wrap:wrap;padding:12px 14px;border-bottom:1px solid #d1dce3}
.projection-heading strong,.projection-heading small,.room-detail strong,.room-detail small{display:block}
.projection-heading strong{font-size:15px}.projection-heading small,.room-detail small,.projection-footer,.view-hint{color:#4c6173;font-size:12px}
.building-mark,.room-code{display:grid;place-items:center;color:#285577;background:#edf3f7;border:1px solid #d2dfe7;border-radius:5px;flex:none}
.building-mark{width:36px;height:36px}
.projection-controls{gap:4px;flex-wrap:wrap;min-width:0;max-width:100%}
button{font:inherit;cursor:pointer;color:inherit}
.projection-controls button,.inspect-room{display:inline-flex;align-items:center;justify-content:center;gap:5px;min-height:36px;min-width:36px;border:1px solid #cbd8e0;border-radius:5px;background:#fff;color:#28475f}
.projection-controls button:disabled{opacity:.42;cursor:not-allowed}
.projection-controls button:hover:not(:disabled),.projection-controls button[aria-pressed=true],.inspect-room:hover{background:#e5eff7;border-color:#8aa9c0;color:#173f60}
.projection :is(button,[tabindex]):focus-visible{outline:2px solid #285d84;outline-offset:-3px}
.projection-viewport{position:relative;height:clamp(280px,38vw,565px);overflow:hidden;cursor:grab;touch-action:pan-y;background:#e9eef1}
.projection-viewport.is-walkthrough{touch-action:none;contain:layout paint;background:linear-gradient(#a5cbe1,#e9eff0)}
.projection-viewport:active{cursor:grabbing}.projection-viewport.is-over-room{cursor:pointer}
canvas{position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none}
.view-tag,.view-hint{position:absolute;pointer-events:none;max-width:calc(100% - 20px);margin:0}
.view-tag{top:12px;left:12px;background:#123048;color:#f8fbff;border:1px solid #365874;border-radius:4px;padding:3px 8px;font-size:12px;font-weight:650}
.view-hint{bottom:10px;right:12px;text-align:right;background:#f6f8faed;padding:2px 7px;border-radius:4px}
.projection-room-list{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,205px),1fr));gap:1px;background:#d6dfe5;border-block:1px solid #d6dfe5}
.projection-room-list button{display:flex;align-items:center;gap:8px;min-height:56px;min-width:0;text-align:start;padding:8px 10px;border:0;border-top:2px solid transparent;background:#fbfcfc;transition:background-color 160ms,border-color 160ms}
.projection-room-list button:hover{background:#eef4f8}.projection-room-list button[aria-pressed=true]{background:#e6f0f7;border-top-color:#27638d}
.room-code{min-width:34px;min-height:29px;padding:0 5px;font-size:11px;font-weight:700}
.room-detail{flex:1;min-width:0}.room-detail strong{font-size:13px;overflow-wrap:anywhere;line-height:1.3}
.room-state{max-width:42%;padding:3px 6px;border-radius:4px;background:#edf1f4;color:#344b60;font-size:11px;font-weight:650;line-height:1.3;overflow-wrap:anywhere}
.room-state[data-bookable=true]{color:#1e5c48;background:#e3f2e9}.room-state[data-bookable=false]{color:#733f21;background:#f6ece1}
.projection-footer{justify-content:flex-start;flex-wrap:wrap;padding:8px 12px}.projection-footer p,.projection-message{margin:0}
.inspect-room{margin-inline-start:auto;padding:0 10px;font-size:12px;font-weight:650}
.seat-key{display:inline-flex;align-items:center;gap:5px}.seat-key::before{content:'';width:8px;height:8px;border-radius:2px;background:#bc7c2d}.seat-key.sample::before{background:#8c7ba8}
.projection-controls .interior-toggle{padding-inline:9px;background:#1e4c6e;border-color:#1e4c6e;color:#fff;font-size:12px;font-weight:650}
.projection-controls .interior-toggle:hover{background:#286187;color:#fff}
.viewpoint-bar{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:48px;padding:4px 12px;background:#f3f7fa;border-bottom:1px solid #d2dfe7}
.viewpoint-location,.viewpoint-actions{display:flex;align-items:center;gap:6px}
.viewpoint-location{min-width:0}.viewpoint-location svg{flex:none;color:#275b82}
.viewpoint-location strong{font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.viewpoint-actions{flex:none}
.viewpoint-bar button,.door-action{min-height:34px;padding:4px 9px;border:1px solid #c3d2de;border-radius:5px;background:#fff;color:#294a63;font-size:12px;font-weight:600}
.viewpoint-bar button:hover,.door-action:hover{background:#e5f0f7;border-color:#87acc6;color:#1c4968}
.door-action{position:absolute;bottom:12px;right:12px;max-width:calc(100% - 155px);display:flex;gap:6px;align-items:center;box-shadow:0 2px 5px #142d4733;text-align:left}
.door-action svg{flex:none}
.keyboard-guide{display:flex;align-items:center;flex-wrap:wrap;gap:4px 16px;padding:6px 12px;border-bottom:1px solid #d4dfe6;background:#f8fafb;color:#4a6073;font-size:11px}
.keyboard-guide span{display:inline-flex;align-items:center;gap:3px;min-height:20px}
kbd{display:inline-grid;place-items:center;padding:0 3px;min-width:16px;min-height:17px;border:1px solid #b8c8d4;border-radius:3px;background:#f0f5f8;color:#294f69;font:600 10px/1 system-ui}
.walk-room-status{display:flex;gap:8px 16px;align-items:center;justify-content:space-between;flex-wrap:wrap;padding:12px 14px;border-top:1px solid #bdcdd8;background:#e8eff4;color:#17364e;font-size:12px}
.walk-room-status div{display:grid;gap:3px}.walk-room-status strong{font-size:13px}
.walk-pad{position:absolute;left:12px;bottom:12px;display:grid;grid-template-columns:repeat(3,42px);gap:4px;touch-action:none}
.walk-pad button{display:grid;place-items:center;min-height:42px;border:1px solid #64819a;border-radius:6px;background:#163852;color:#f7fafc;touch-action:none}
.walk-pad button:hover,.walk-pad button:active{background:#2a6187}
.walk-pad [data-dir=forward]{grid-column:2}.walk-pad [data-dir=left]{grid-column:1;grid-row:2}
.walk-pad [data-dir=back]{grid-column:2;grid-row:2}.walk-pad [data-dir=right]{grid-column:3;grid-row:2}
.reserve-seat{background:#1e4c6e;color:white;border-color:#1e4c6e}.reserve-seat:hover{background:#285e85;color:white}
.seat-operation{display:flex;gap:12px;align-items:center;justify-content:space-between;flex-wrap:wrap;background:#f0f6fa;padding:9px 12px;border-bottom:1px solid #d1dde5}
.seat-operation strong,.seat-operation small{display:block}.seat-operation strong{font-size:14px}.seat-operation small,.seat-operation label{font-size:12px;color:#40596b}
.seat-operation label{display:flex;align-items:center;gap:7px}.seat-operation select{min-height:36px;padding:4px;border:1px solid #bacbd6;border-radius:4px;background:#fff;color:#1c3549}
.projection-message{padding:8px 12px;color:#733f21;font-size:13px}
.compact .projection-viewport{height:clamp(165px,24vw,275px)}.compact .projection-header{padding:8px 10px}.compact .building-mark{width:30px;height:30px}
.presentation-dialog{position:fixed;inset:0;width:100%;height:100%;max-width:none;max-height:none;margin:0;padding:0;border:0;background:#e9eef1}
.presentation-dialog::backdrop{background:#e9eef1}
.projection.presenting{width:100%;height:100%;border:0;border-radius:0;overflow:auto}
.projection.presenting .projection-viewport{flex:1 0 210px;height:auto;touch-action:none}
.projection.presenting .projection-header,.projection.presenting .projection-footer{padding:12px 18px}
.projection.presenting .projection-room-list{grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr))}
@media(max-width:620px){.walk-pad{grid-template-columns:repeat(3,44px)}.walk-pad button,.door-action{min-height:44px}.projection-controls button{min-width:44px;min-height:44px}.projection-viewport{height:clamp(240px,60vw,340px)}}
@media(prefers-reduced-motion:reduce){.projection-room-list button{transition:none}}
</style>
