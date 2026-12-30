import { isForecourtClear } from './n28Exterior'
import { roomDepth, roomFurniture, roomWidth, type TwinRoom } from './spatialProjection'

export type RoomEye = { x: number; y: number; z: number; yaw: number; pitch: number }
type WalkRoom = { room: TwinRoom; x: number; door: number; level: number; furniture: ReturnType<typeof roomFurniture> }
export type WalkDoor = { id: string; x: number; z: number; level: number; half: number; name: string }
export type WalkZone = { kind: 'exterior' | 'corridor' | 'stairs'; level: number } | { kind: 'room'; room: TwinRoom; level: number }

const roomPitch = roomWidth + .42
export const facade = roomDepth + 3.05
export const doorHalf = .65
export const entranceHalf = 1.24
export const levelHeight = 3.45
export const eyeHeight = 1.72
export const wallDepth = .13
export const lecternTop = { x: .75, z: .49, width: .95, depth: .57 }
const bodyRadius = .18
const stairWidth = { run: 6.8, landing: 1.7 }

const layouts = new WeakMap<TwinRoom[], ReturnType<typeof createWalkLayout>>()

export function walkLayout(rooms: TwinRoom[]) {
  let layout = layouts.get(rooms)
  if (!layout) {
    layout = createWalkLayout(rooms)
    layouts.set(rooms, layout)
  }
  return layout
}

function createWalkLayout(rooms: TwinRoom[]) {
  const classroomWidth = Math.max(roomWidth, rooms.length * roomPitch - .42)
  const levels = rooms.length > 1 ? 2 : 1
  const stair = { start: classroomWidth + .65, end: classroomWidth + .65 + stairWidth.run, near: 9.65, far: 11.02 }
  const width = levels === 2 ? stair.end + stairWidth.landing : classroomWidth
  const spaces: WalkRoom[] = rooms.map((room, index) => ({
    room, x: index * roomPitch, door: index * roomPitch + 4.28, level: 0,
    furniture: roomFurniture(room.seats),
  }))
  const entrance = 4.28
  const doors: WalkDoor[] = [
    { id: 'entrance', x: entrance, z: facade, level: 0, half: entranceHalf, name: 'main entrance' },
    ...spaces.map(({ room, door, level }) => ({ id: room.id, x: door, z: roomDepth, level, half: doorHalf, name: room.name })),
  ]
  return { spaces, width, classroomWidth, entrance, stair, doors, levels }
}

export function walkSpawn(rooms: TwinRoom[]): RoomEye {
  return { x: walkLayout(rooms).entrance, y: eyeHeight, z: facade + 12.1, yaw: 0, pitch: .18 }
}

export function walkZone(rooms: TwinRoom[], eye: RoomEye): WalkZone {
  const level = Number(eye.y >= eyeHeight + levelHeight - .001)
  if (eye.y > eyeHeight + .001 && level === 0) return { kind: 'stairs', level }
  if (eye.z > facade) return { kind: 'exterior', level }
  const space = walkLayout(rooms).spaces.find(item => item.level === level && eye.x >= item.x && eye.x <= item.x + roomWidth)
  return space && eye.z < roomDepth ? { kind: 'room', room: space.room, level } : { kind: 'corridor', level }
}

export function nearbyDoor(rooms: TwinRoom[], eye: RoomEye): WalkDoor | undefined {
  let nearest: WalkDoor | undefined
  let bestDistance = Infinity
  for (const door of walkLayout(rooms).doors) {
    const dx = Math.abs(eye.x - door.x)
    const dz = Math.abs(eye.z - door.z)
    if (Math.abs(eye.y - eyeHeight - door.level * levelHeight) >= .05 || dx >= door.half + .25 || dz >= 2.1) continue
    const distance = dx * dx + dz * dz
    if (distance < bestDistance) {
      bestDistance = distance
      nearest = door
    }
  }
  return nearest
}

export function eyeInDoor(eye: RoomEye, door: WalkDoor) {
  return eye.z >= door.z - bodyRadius && eye.z <= door.z + wallDepth + bodyRadius &&
    Math.abs(eye.x - door.x) < door.half
}

// A continuous walking surface follows the treads. Entry and exit go through
// the ends of the run, so the player cannot cross a railing or fall through the slab.
function nextHeight(layout: ReturnType<typeof walkLayout>, eye: RoomEye, x: number, z: number) {
  if (layout.levels === 1) return eyeHeight
  const { start, end, near, far } = layout.stair
  const low = eye.y <= eyeHeight + .001
  const high = eye.y >= eyeHeight + levelHeight - .001
  const inWidth = z >= near + bodyRadius && z <= far - bodyRadius
  const overRun = x > start && x < end
  if (overRun && inWidth) {
    if (low && eye.x > start) return null
    if (high && eye.x < end) return null
    return eyeHeight + levelHeight * (x - start) / (end - start)
  }
  if (!low && !high) {
    if (!inWidth) return null
    return x <= start ? eyeHeight : x >= end ? eyeHeight + levelHeight : null
  }
  if (z >= near - bodyRadius && x > start && x < end) return null
  return eye.y
}

function walkHeight(layout: ReturnType<typeof walkLayout>, eye: RoomEye, x: number, z: number, open: ReadonlySet<string>) {
  if (z < bodyRadius) return null
  const level = Number(eye.y >= eyeHeight + levelHeight - .001)
  if (z > facade + wallDepth + bodyRadius) return level === 0 && isForecourtClear(x, z, bodyRadius) ? eyeHeight : null
  if (x < bodyRadius || x > layout.width - bodyRadius) return null
  if (z >= facade - bodyRadius) {
    return level === 0 && open.has('entrance') && Math.abs(x - layout.entrance) < entranceHalf - bodyRadius ? eyeHeight : null
  }
  if (z >= roomDepth + wallDepth + bodyRadius) return nextHeight(layout, eye, x, z)
  const space = layout.spaces.find(item => item.level === level && x >= item.x + bodyRadius && x <= item.x + roomWidth - bodyRadius)
  if (!space) return null
  if (z >= roomDepth - bodyRadius) {
    return open.has(space.room.id) && Math.abs(x - space.door) < doorHalf - bodyRadius ? eye.y : null
  }
  const localX = x - space.x
  if (localX > lecternTop.x - bodyRadius && localX < lecternTop.x + lecternTop.width + bodyRadius &&
    z > lecternTop.z - bodyRadius && z < lecternTop.z + lecternTop.depth + bodyRadius) return null
  const blocked = space.furniture.some(furniture => {
    const left = space.x + furniture.x
    const width = Math.max(.57, furniture.size * 1.18)
    const depth = furniture.size * .68 + .265
    return x > left - bodyRadius && x < left + width + bodyRadius &&
      z > furniture.z - bodyRadius && z < furniture.z + depth + bodyRadius
  })
  return blocked ? null : eye.y
}

export function advanceWalk(rooms: TwinRoom[], eye: RoomEye, forward: number, strafe: number, elapsed: number, open: ReadonlySet<string>): RoomEye {
  const input = Math.hypot(forward, strafe)
  if (!input) return eye
  const layout = walkLayout(rooms)
  const speed = eye.z > facade + wallDepth + bodyRadius ? 4.0 : 3.2
  const step = speed * Math.min(Math.max(elapsed, 0), .05) / Math.max(1, input)
  const sine = Math.sin(eye.yaw)
  const cosine = Math.cos(eye.yaw)
  const targetX = eye.x + (sine * forward + cosine * strafe) * step
  const targetZ = eye.z + (-cosine * forward + sine * strafe) * step
  const xHeight = walkHeight(layout, eye, targetX, eye.z, open)
  const sideStep = xHeight === null ? eye : { ...eye, x: targetX, y: xHeight }
  const zHeight = walkHeight(layout, sideStep, sideStep.x, targetZ, open)
  return zHeight === null ? sideStep : { ...sideStep, z: targetZ, y: zHeight }
}
