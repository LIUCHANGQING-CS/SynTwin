import { walkNearPlane as near, type WalkDepthRenderer } from './walkDepthRenderer'
import { buildN28Exterior } from './n28Exterior'
import {
  boxFaces, roomDepth, roomWidth, seatMaterial,
  type Face, type Point, type ProjectedSeat, type ScreenPoint, type Surface, type TwinRoom,
} from './spatialProjection'

import { doorHalf, entranceHalf, eyeHeight, facade, levelHeight, walkLayout, walkZone, lecternTop, wallDepth, type RoomEye, type WalkDoor } from './walkScene'

const roomFloor = { top: '#dfdfd9', front: '#acada7', side: '#b8bbb6' }
const corridorFloor = { top: '#d3d7d6', front: '#a0abae', side: '#afb8b8' }
const corridorJoint = { top: '#b9c3c4', front: '#a7b1b4', side: '#aab5b5' }
const interiorTrim = { top: '#b8c7cb', front: '#a6b5b9', side: '#9dacb0' }
const classroomDoor = { top: '#a48260', front: '#927152', side: '#806448' }
const plaster = { top: '#fbfbf7', front: '#e8e8e1', side: '#d8dedc' }
const baseboard = { top: '#a2b8c3', front: '#8ea4b1', side: '#9aacb5' }
const timber = { top: '#dfc7a6', front: '#bba385', side: '#c8ae8c' }
const legs = { top: '#8497a4', front: '#667e8f', side: '#768993' }
const screen = { top: '#6c889b', front: '#263f53', side: '#465f72' }
const windowFrame = { top: '#c5d9e1', front: '#9fb8c3', side: '#b0c7d2' }
const cream = { top: '#eee5d2', front: '#dad0b9', side: '#c7bfa8' }
const trim = { top: '#a38272', front: '#945d49', side: '#805140' }
const glass = { top: '#9dbacb', front: '#7397af', side: '#60849f' }
const concrete = { top: '#e1e7e8', front: '#b3c3cb', side: '#a4b5bd' }

type SeatFace = { number: number; polygon: ScreenPoint[] }
const depthCache = new WeakMap<WalkDepthRenderer, { rooms: TwinRoom[]; key: string; furniture: Map<Face, number> }>()

export function pickWalkSeat(faces: SeatFace[], x: number, y: number) {
  let nearestDepth = Infinity
  let picked: number | undefined
  for (const { number, polygon } of faces) {
    const a = polygon[0]!
    for (let index = 1; index + 1 < polygon.length; index++) {
      const b = polygon[index]!
      const c = polygon[index + 1]!
      const determinant = (b.y - c.y) * (a.x - c.x) + (c.x - b.x) * (a.y - c.y)
      if (Math.abs(determinant) < .001) continue
      const u = ((b.y - c.y) * (x - c.x) + (c.x - b.x) * (y - c.y)) / determinant
      const v = ((c.y - a.y) * (x - c.x) + (a.x - c.x) * (y - c.y)) / determinant
      const w = 1 - u - v
      if (u < 0 || v < 0 || w < 0) continue
      const depth = 1 / (u / a.depth + v / b.depth + w / c.depth)
      if (depth < nearestDepth) { picked = number; nearestDepth = depth }
    }
  }
  return picked
}

export function doorSchedule(room: TwinRoom) {
  if (room.freeSeats !== undefined) {
    return room.freeSeats ? `${room.freeSeats} ${room.freeSeats === 1 ? 'seat' : 'seats'} available` : 'No seats left'
  }
  if (room.bookable === true) return 'Whole room available'
  return room.status || 'Schedule unavailable'
}

export type ProjectedDoor = { door: WalkDoor; left: number; right: number; top: number; bottom: number }

function clipNear(points: ScreenPoint[]) {
  const result: ScreenPoint[] = []
  for (let index = 0; index < points.length; index++) {
    const point = points[index]!
    const previous = points[(index + points.length - 1) % points.length]!
    const inside = point.depth >= near
    if (inside !== (previous.depth >= near)) {
      const ratio = (near - previous.depth) / (point.depth - previous.depth)
      result.push({ x: previous.x + ratio * (point.x - previous.x), y: previous.y + ratio * (point.y - previous.y), depth: near })
    }
    if (inside) result.push(point)
  }
  return result
}

export function drawWalkPerspective(
  ctx: CanvasRenderingContext2D, width: number, height: number, rooms: TwinRoom[], eye: RoomEye, activeRoom: string,
  zoom: number, doorProgress: ReadonlyMap<string, number>, reachableDoor: string, selectedSeat?: number | null, hoveredSeat?: number | null, building = 'N28', renderer?: WalkDepthRenderer,
) {
  const sx = Math.sin(eye.yaw)
  const cz = Math.cos(eye.yaw)
  const sp = Math.sin(eye.pitch)
  const cp = Math.cos(eye.pitch)
  const exteriorBlend = Math.max(0, Math.min(1, (eye.z - facade) / 6))
  const focal = Math.min(height * (.89 - .23 * exteriorBlend), width * .76) * zoom

  function cameraSpace([x, y, z]: Point): ScreenPoint {
    const deltaX = x - eye.x
    const deltaY = y - eye.y
    const deltaZ = z - eye.z
    const forward = deltaX * sx - deltaZ * cz
    return { x: deltaX * cz + deltaZ * sx, y: deltaY * cp - forward * sp, depth: forward * cp + deltaY * sp }
  }

  function screenPoint(point: ScreenPoint) {
    return { x: width * .5 + point.x * focal / point.depth, y: height * .50 - point.y * focal / point.depth, depth: point.depth }
  }

  const zone = walkZone(rooms, eye)
  const inForecourt = zone.kind === 'exterior'
  const key = [zone.kind, zone.level, activeRoom, selectedSeat, ...[...doorProgress].map(([id, progress]) => id + ':' + progress)].join('/')
  const cached = renderer ? depthCache.get(renderer) : undefined
  const rebuildGeometry = !cached || cached.rooms !== rooms || cached.key !== key
  const clickableFurniture = rebuildGeometry ? new Map<Face, number>() : cached.furniture
  const seatFaces: SeatFace[] = []
  const geometry: Face[][] = []

  function projectFace(face: Face) {
    const anchor = face.corners[0]!
    const facing = face.normal[0] * (eye.x - anchor[0]) + face.normal[1] * (eye.y - anchor[1]) + face.normal[2] * (eye.z - anchor[2])
    if (facing <= 0) return
    const points = clipNear(face.corners.map(cameraSpace))
    if (points.length < 3) return
    const projected = points.map(screenPoint)
    if (projected.every(point => point.x < 0) || projected.every(point => point.x > width) ||
        projected.every(point => point.y < 0) || projected.every(point => point.y > height)) return
    return projected
  }

  function draw(faces: Face[]) {
    if (renderer) {
      if (rebuildGeometry && faces.length) geometry.push(faces)
      return
    }
    const visible = faces.flatMap(face => {
      const points = projectFace(face)
      if (!points) return []
      return [{ points, fill: face.fill, depth: points.reduce((sum, item) => sum + item.depth, 0) / points.length }]
    })
    visible.sort((a,b) => b.depth - a.depth)
    for (const face of visible) {
      ctx.beginPath()
      face.points.forEach(({x,y}, index) => index ? ctx.lineTo(x,y) : ctx.moveTo(x,y))
      ctx.closePath()
      ctx.fillStyle = face.fill
      ctx.fill()
    }
  }

  ctx.clearRect(0, 0, width, height)
  if (!renderer) {
    ctx.fillStyle = '#c7dce7'
    ctx.fillRect(0, 0, width, height)
  }

  const signs: { text: string; detail?: string; position: ScreenPoint; color: string; tone?: string }[] = []
  function sign(anchor: Point, text: string, color = '#234457', detail?: string, tone?: string) {
    const point = cameraSpace(anchor)
    if (point.depth <= .65) return
    const position = screenPoint(point)
    if (position.x < 0 || position.x > width || position.y < 14 || position.y > height - 14) return
    signs.push({ text, detail, position, color, tone })
  }
  let surfaces: Face[] = []
  const floorTops: Face[] = []
  const box = (x: number, y: number, z: number, w: number, h: number, d: number, material: Surface) => {
    if (rebuildGeometry) surfaces.push(...boxFaces(x, y, z, w, h, d, material))
  }
  const layout = walkLayout(rooms)
  const buildingWidth = layout.width
  const buildingHeight = layout.levels * levelHeight
  const exterior = (inForecourt || (renderer && zone.level === 0 && zone.kind === 'corridor')) ? buildN28Exterior(facade, layout.entrance, buildingWidth, buildingHeight) : undefined
  if (exterior) draw(exterior.ground)
  box(0, -.065, 0, buildingWidth, .065, roomDepth, roomFloor)
  box(0, -.065, roomDepth, buildingWidth, .065, facade - roomDepth, corridorFloor)
  draw(surfaces)
  surfaces = []
  const heightWall = levelHeight - .16
  const ceiling = (x: number, y: number, z: number, w: number, d: number, fill: string) => {
    if (rebuildGeometry) surfaces.push({ corners: [[x, y, z], [x+w, y, z], [x+w, y, z+d], [x, y, z+d]], normal: [0, -1, 0], fill })
  }
  const stair = layout.stair
  const doorHits: ProjectedDoor[] = []
  box(-.14, 0, 0, .14, buildingHeight, facade, plaster)
  box(buildingWidth, 0, 0, .14, buildingHeight, facade, plaster)
  for (let section = 0; section < buildingWidth; section += 1.2) {
    box(section, 0, -.14, Math.min(1.2, buildingWidth - section), buildingHeight, .14, plaster)
  }

  function doorway(door: WalkDoor, x: number, span: number) {
    const base = door.level * levelHeight
    const { z, half } = door
    const left = door.x - half
    const right = door.x + half
    const material = door.id === 'entrance' ? cream : plaster
    box(x, base, z, left - x, heightWall, wallDepth, material)
    box(right, base, z, x + span - right, heightWall, wallDepth, material)
    box(left, base + 2.29, z, half * 2, heightWall - 2.29, wallDepth, material)
    box(left - .07, base, z - .015, .07, 2.29, .16, screen)
    box(right, base, z - .015, .07, 2.29, .16, screen)
    box(left - .07, base + 2.25, z - .015, half * 2 + .14, .055, .16, screen)

    const slide = doorProgress.get(door.id) ?? 0
    const panelLeft = left + .025 - slide * (half * 2 - .05)
    const panelWidth = half * 2 - .05
    // The leaf slides into a wall pocket and stops occupying the opening.
    const visibleWidth = Math.max(.04, panelWidth * (1 - slide))
    const leafX = panelLeft + panelWidth - visibleWidth
    const leaf = door.id === 'entrance' ? glass : classroomDoor
    box(leafX, base + .025, z + .039, visibleWidth, 2.22, .054, leaf)
    if (visibleWidth > .22) {
      box(leafX + visibleWidth - .14, base + .92, z + .021, .035, .24, .09, screen)
      if (door.id !== 'entrance') box(leafX + .07, base + 1.27, z + .031, Math.max(.05, visibleWidth * .24), .59, .07, glass)
    }
    if (door.id === reachableDoor) {
      const opening: Point[] = [[left, base, z], [right, base, z],
        [right, base + 2.27, z], [left, base + 2.27, z]]
      const polygon = clipNear(opening.map(cameraSpace)).map(screenPoint)
      if (polygon.length >= 3) doorHits.push({
        door, left: Math.min(...polygon.map(point => point.x)), right: Math.max(...polygon.map(point => point.x)),
        top: Math.min(...polygon.map(point => point.y)), bottom: Math.max(...polygon.map(point => point.y)),
      })
    }
  }

  doorway(layout.doors[0]!, 0, buildingWidth)
  for (let level = 0; level < layout.levels; level++) {
    const base = level * levelHeight
    if (level > 0) box(0, base, facade, buildingWidth, heightWall, .13, cream)
    box(-.2, base + heightWall, -.2, buildingWidth + .4, .18, .25, concrete)
    box(-.2, base + heightWall, facade - .02, buildingWidth + .4, .18, .30, trim)
    const edge = layout.entrance - entranceHalf
    const right = layout.entrance + entranceHalf
    if (level > 0) box(0, base + .78, facade + .132, buildingWidth, .12, .07, trim)
    else {
      box(0, base + .78, facade + .132, edge, .12, .07, trim)
      box(right, base + .78, facade + .132, buildingWidth - right, .12, .07, trim)
    }
    if (!inForecourt || renderer) {
      for (let x = .6; x < buildingWidth - .6; x += 2.35) {
        ceiling(x, base + heightWall - .035, roomDepth + .70, 1.28, .17, '#fffdf1')
      }
    }
    for (let panel = 0; panel < Math.floor(buildingWidth / 1.7); panel++) {
      const x = .32 + panel * 1.7
      if (level === 0 && x + 1.26 >= layout.entrance - entranceHalf && x <= layout.entrance + entranceHalf) continue
      box(x, base + 1.11, facade + .135, 1.26, 1.17, .045, glass)
      box(x, base + 1.11, facade - .048, 1.26, 1.17, .045, windowFrame)
      box(x + .61, base + 1.11, facade + .181, .038, 1.17, .02, screen)
      box(x - .04, base + 1.07, facade - .095, 1.34, .055, .30, concrete)
    }
  }
  if (exterior) {
    if (rebuildGeometry) surfaces.push(...exterior.architecture)
    if (inForecourt) sign(exterior.nameplate, building, '#5d3b33')
    if (inForecourt && eye.z < facade + 7) sign([layout.entrance, 2.49, facade + .26], 'Main entrance', '#3a4a4d')
  }
  if (!inForecourt || renderer) {
    const laneWidth = facade - roomDepth
    for (let x = 1.45; x < buildingWidth; x += 1.45) {
      box(x, .001, roomDepth + .15, .015, .002, laneWidth - .29, corridorJoint)
    }
    box(.16, .002, roomDepth + .85, buildingWidth - .32, .003, .018, corridorJoint)
    box(.16, .002, roomDepth + 1.72, buildingWidth - .32, .003, .018, corridorJoint)
  }
  if ((!inForecourt || renderer) && layout.levels > 1) {
    const slab = levelHeight - .16
    const slabSection = (x: number, z: number, w: number, d: number) => {
      if (!rebuildGeometry) return
      const [top, ...edges] = boxFaces(x, slab, z, w, .16, d, concrete)
      if (top) floorTops.push(top)
      surfaces.push(...edges)
    }
    slabSection(0, 0, buildingWidth, stair.near)
    const bayWidth = buildingWidth - layout.classroomWidth
    box(layout.classroomWidth, 0, roomDepth, bayWidth, heightWall, .13, plaster)
    box(layout.classroomWidth, .045, roomDepth + .132, bayWidth - .1, .12, .035, interiorTrim)
    box(0, levelHeight, roomDepth, buildingWidth, heightWall, .14, plaster)
    box(.10, levelHeight + .045, roomDepth + .142, buildingWidth - .20, .12, .035, interiorTrim)
    for (let x = 0; x < buildingWidth; x += 2) {
      ceiling(x, slab, 0, Math.min(2, buildingWidth - x), stair.near, '#e4e9eb')
    }
    slabSection(0, stair.near, stair.start, facade - stair.near)
    slabSection(stair.end, stair.near, buildingWidth - stair.end, facade - stair.near)
    // Solid stair stringer under the run: its face matches the lower rail's collision boundary.
    if (rebuildGeometry) {
      const { start, end, near, far } = stair
      surfaces.push({
        corners: [[start, 0, near], [end, 0, near], [end, levelHeight, near]],
        normal: [0, 0, -1], fill: concrete.side,
      }, {
        corners: [[start, 0, far], [end, levelHeight, far], [end, 0, far]],
        normal: [0, 0, 1], fill: concrete.front,
      })
      box(end - .09, 0, near, .09, slab, far - near, concrete)
    }
    const steps = 20
    const run = (stair.end - stair.start) / steps
    for (let step = 0; step < steps; step++) {
      const x = stair.start + step * run
      const rise = (step + 1) * levelHeight / steps
      box(x, rise - .205, stair.near, run + .004, .205, stair.far - stair.near, concrete)
      box(x, rise + .001, stair.near, .038, .009, stair.far - stair.near, screen)
      if (step % 4 === 0) {
        box(x, rise, stair.near, .044, .92, .044, legs)
        box(x, rise, stair.far - .044, .044, .92, .044, legs)
      }
      const slopeRail = (z: number) => {
        const y = rise + .92
        const lift = levelHeight / steps
        surfaces.push({ corners: [[x, y, z], [x + run, y + lift, z], [x + run, y + lift - .058, z], [x, y - .058, z]], normal: [0, 0, 1], fill: screen.front },
          { corners: [[x, y, z], [x + run, y + lift, z], [x + run, y + lift - .058, z], [x, y - .058, z]], normal: [0, 0, -1], fill: screen.side })
      }
      if (rebuildGeometry) {
        slopeRail(stair.near)
        slopeRail(stair.far)
      }
    }
    for (let post = 0; post <= 6; post++) {
      const x = stair.start + (stair.end - stair.start) * post / 6
      box(x, levelHeight, stair.near - .04, .04, 1.02, .044, legs)
    }
    box(stair.start, levelHeight + 1.01, stair.near - .04, stair.end - stair.start, .06, .06, screen)
    // The upstairs floor continues past the stair opening. A visible return guard protects its west edge.
    box(stair.start - .045, levelHeight + 1.01, stair.near, .060, .060, facade - stair.near, screen)
    for (const z of [stair.near, (stair.near + facade) / 2, facade - .045]) {
      box(stair.start - .045, levelHeight, z, .045, 1.02, .045, legs)
    }
    if (zone.kind === 'corridor') {
      if (eye.x > stair.start - 1 && eye.x < buildingWidth - .22) {
        sign([buildingWidth - .20, zone.level * levelHeight + 2.4, stair.near + .44],
          zone.level ? 'LEVEL 2' : 'LEVEL 1', '#284757',
          zone.level ? 'Classrooms on Level 1' : 'Classrooms ← · Stairs to Level 2')
      }
      if (zone.kind === 'corridor' && zone.level === 0 && eye.x >= layout.classroomWidth - 3 && eye.x < stair.start) {
        sign([stair.start + 1.0, 2.30, roomDepth + .15], 'STAIRS', '#284757', 'Level 2 →')
      }
    }
  }
  // Break the ceiling into bays so the clipped near edge doesn't cover nearer room fixtures.
  for (let x = 0; x < buildingWidth; x += 2) {
    for (let z = 0; z < facade; z += 2) {
      ceiling(x, buildingHeight - .16, z, Math.min(2, buildingWidth - x), Math.min(2, facade - z), '#e4e9eb')
    }
  }
  for (const { room, x, door, level } of layout.spaces) {
    if (inForecourt && !renderer) continue
    const base = level * levelHeight
    for (const fixtureX of [x + 2, x + 6.2]) {
      for (const fixtureZ of [1.25, 3.65, 6.05]) {
        ceiling(fixtureX, base + heightWall - .02, fixtureZ, 1.44, .32, '#fcfdff')
      }
    }
    doorway(layout.doors.find(item => item.id === room.id)!, x, roomWidth)
    const left = door - doorHalf
    const right = door + doorHalf
    box(x + .07, base + .042, roomDepth + .132, left - x - .07, .137, .031, interiorTrim)
    box(right, base + .042, roomDepth + .132, x + roomWidth - right - .07, .137, .031, interiorTrim)
    if (zone.kind === 'corridor' && zone.level === level && eye.z > roomDepth + .18) {
      sign([door, base + 2.53, roomDepth + .139], `${room.id.toUpperCase()} · ${room.name}`, '#21455a',
        reachableDoor === room.id ? doorSchedule(room) : `Level ${level + 1}`,
        room.bookable === true ? '#bcf0d6' : '#fff1cc')
    }
    if (x > 0) box(x - .13, base, 0, .13, heightWall, roomDepth, plaster)
    box(x + roomWidth, base, 0, .13, heightWall, roomDepth + .13, plaster)
    box(door - doorHalf, base + .017, roomDepth - .025, doorHalf * 2, .015, .18,
      { ...baseboard, top: room.bookable === true ? '#42866e' : room.bookable === false ? '#ac753e' : '#7b8b97' })
  }
  const seats: ProjectedSeat[] = []
  for (const { room, x: offset, level, furniture: furnitureLayout } of layout.spaces) {
    if (level !== zone.level || zone.kind === 'exterior' || zone.kind === 'stairs' || (zone.kind === 'corridor' && (doorProgress.get(room.id) ?? 0) <= .05)) continue
    const base = level * levelHeight
    const fixture = (x: number, y: number, z: number, w: number, h: number, d: number, material: Surface) =>
      box(x, base + y, z, w, h, d, material)
    fixture(offset + .12, 0, .02, roomWidth - .24, .13, .05, baseboard)
    fixture(offset + 2.05, .96, .03, 5.5, 1.32, .09, screen)
    fixture(offset + 2.15, 1.05, .129, 5.3, 1.14, .03, plaster)
    fixture(offset + 1.86, .87, .17, 5.88, .034, .11, legs)
    fixture(offset + .45, .002, .16, roomWidth - .90, .006, 1.26, { ...roomFloor, top: '#d2d5ce' })
    fixture(offset + 3.93, .002, 1.43, 1.32, .004, 6.44, { ...roomFloor, top: '#e8e9e3' })
    fixture(offset + .95, .04, .56, .60, 1.01, .42, timber)
    fixture(offset + lecternTop.x, 1.05, lecternTop.z, lecternTop.width, .055, lecternTop.depth, timber)
    const offWhite = { top: '#f8f6ef', front: '#e4e5dc', side: '#d8dcd4' }
    const aluminum = { top: '#e2e6e5', front: '#a4b1b3', side: '#829499' }
    const black = { top: '#4d5c60', front: '#344247', side: '#313a3d' }
    const windowGlass = { top: '#e2f0ee', front: '#acced3', side: '#a7c5ce' }
    // Model the glazed bays on the perimeter and separate frames, panes, sills and rails.
    const leftWindow = offset === 0
    const rightWindow = offset + roomWidth >= layout.classroomWidth - .20
    if (leftWindow || rightWindow) {
      // Both perimeter classrooms use the same trim, mirrored along their outer walls.
      const windowPart = (fromWall: number, y: number, z: number, thickness: number, h: number, d: number, material: Surface) =>
        fixture(leftWindow ? offset + fromWall : offset + roomWidth - fromWall - thickness, y, z, thickness, h, d, material)
      for (let section = 0; section < 3; section++) {
        const z = .77 + section * 2.20
        const span = 1.72
        windowPart(.012, .98, z, .058, 1.46, span, aluminum)
        windowPart(.074, 1.055, z + .067, .024, 1.28, span - .134, windowGlass)
        windowPart(.099, 1.06, z + .845, .040, 1.27, .052, aluminum)
        windowPart(.100, 1.74, z + .063, .037, .041, span - .126, aluminum)
        windowPart(.015, .97, z - .06, .239, .077, span + .12, offWhite)
        windowPart(.094, 2.41, z - .04, .081, .038, span + .08, aluminum)
        if (rebuildGeometry) {
          const sunlit = boxFaces(leftWindow ? offset + .14 : offset + roomWidth - 1.86, base + .006, z + .15, 1.72, .007, 1.20, { ...concrete, top: '#e5e7dc' })[0]
          if (sunlit) floorTops.push(sunlit)
        }
      }
    }
    fixture(.020 + offset, .245, .46, .056, .039, roomDepth - .79, aluminum)
    for (const z of [1.08, 3.69, 6.16]) {
      fixture(offset + .060, .233, z, .032, .146, .195, offWhite)
      fixture(offset + .093, .310, z + .088, .008, .032, .022, black)
      fixture(offset + .093, .269, z + .047, .008, .019, .029, black)
      fixture(offset + .093, .269, z + .116, .008, .019, .029, black)
    }
    // High-wall split unit above the teaching area, with a visible outlet grille and conduit.
    fixture(offset + 6.49, 2.53, .044, 1.56, .33, .29, offWhite)
    fixture(offset + 6.55, 2.59, .336, 1.43, .088, .012, black)
    for (let slat = 0; slat < 6; slat++) fixture(offset + 6.61 + slat * .227, 2.596, .349, .017, .072, .016, aluminum)
    fixture(offset + 7.81, 2.77, .338, .108, .023, .011, aluminum)
    fixture(offset + 8.05, 2.72, .063, 1.39, .041, .043, aluminum)
    fixture(offset + 9.41, 2.24, .063, .042, .51, .044, aluminum)
    const isActive = room.id === activeRoom
    const occupied = new Set(room.occupied)
    const simulated = new Set(room.demoReserved)
    const interactiveFixture = (number: number, x: number, y: number, z: number, w: number, h: number, d: number, material: Surface) => {
      if (!rebuildGeometry) return
      const faces = boxFaces(x, base + y, z, w, h, d, material)
      if (isActive) for (const face of faces) clickableFurniture.set(face, number)
      surfaces.push(...faces)
    }
    for (const furniture of furnitureLayout) {
      const { number, z, size } = furniture
      const x = offset + furniture.x
      const deskWidth = Math.max(.57, size * 1.18)
      interactiveFixture(number, x, .66, z, deskWidth, .056, Math.max(.28, size * .61), timber)
      fixture(x + .03, .04, z + .04, .035, .62, .20, legs)
      fixture(x + deskWidth - .072, .04, z + .04, .035, .62, .20, legs)
      const chairX = x + .13
      const chairZ = z + size * .68
      const material = seatMaterial(number, occupied, simulated, true, room.freeSeats !== undefined,
        isActive && number === selectedSeat)
      fixture(chairX, .04, chairZ + .04, .035, .37, .19, legs)
      fixture(chairX + .29, .04, chairZ + .04, .035, .37, .19, legs)
      interactiveFixture(number, chairX, .40, chairZ, .33, .065, .23, material)
      interactiveFixture(number, chairX, .46, chairZ + .22, .33, .29, .045, material)
      if (!isActive) continue
      const point = cameraSpace([chairX + .165, base + .62, chairZ + .24])
      if (point.depth > near + .17) {
        const at = screenPoint(point)
        if (at.x > 0 && at.x < width && at.y > 0 && at.y < height) {
          seats.push({ number, point: at, radius: Math.max(7, Math.min(24, focal * .16 / point.depth)) })
        }
      }
    }
  }
  draw(floorTops)
  draw(surfaces)
  if (renderer) {
    renderer.render(eye, focal, width, height, rebuildGeometry ? geometry : undefined)
    if (rebuildGeometry) depthCache.set(renderer, { rooms, key, furniture: clickableFurniture })
  }
  for (const [face, number] of clickableFurniture) {
    const polygon = projectFace(face)
    if (polygon) seatFaces.push({ number, polygon })
  }
  for (const { text, detail, position, color, tone } of signs) {
    ctx.font = '700 13px system-ui'
    const lineWidth = ctx.measureText(text).width
    ctx.font = '600 11px system-ui'
    const span = Math.max(lineWidth, detail ? ctx.measureText(detail).width : 0) + 18
    ctx.beginPath()
    ctx.roundRect(position.x - span / 2, position.y - (detail ? 20 : 11), span, detail ? 41 : 22, 4)
    ctx.fillStyle = color
    ctx.fill()
    ctx.fillStyle = '#fff'
    ctx.textBaseline = 'middle'
    ctx.textAlign = 'center'
    ctx.font = '700 13px system-ui'
    ctx.fillText(text, position.x, position.y - (detail ? 8 : 0))
    if (detail) {
      ctx.fillStyle = tone ?? '#e0ebef'
      ctx.font = '600 11px system-ui'
      ctx.fillText(detail, position.x, position.y + 9)
    }
  }

  const active = seats.find(seat => seat.number === (hoveredSeat ?? selectedSeat))
  if (active) {
    ctx.beginPath()
    ctx.roundRect(active.point.x - 14, active.point.y - 25, 28, 17, 3)
    ctx.fillStyle = '#173b57'
    ctx.fill()
    ctx.font = '650 10px system-ui'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = '#fff'
    ctx.fillText(String(active.number), active.point.x, active.point.y - 16)
  }
  if (!inForecourt && width >= 430) drawWalkMiniMap(ctx, width, layout, eye, activeRoom)
  return { doors: doorHits, seatFaces, seats: seats.filter(seat => width < 430 || seat.point.x < width - 162 || seat.point.y > 133) }
}

function drawWalkMiniMap(ctx: CanvasRenderingContext2D, width: number, layout: ReturnType<typeof walkLayout>, eye: RoomEye, activeRoom: string) {
  const scale = Math.min(124 / layout.width, 84 / (facade + 5.5))
  const originX = width - 84 - layout.width * scale / 2
  const originY = 37
  ctx.fillStyle = '#f3f7faed'
  ctx.strokeStyle = '#8098a8'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.roundRect(width - 154, 13, 140, 111, 5)
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = '#284b63'
  ctx.font = '650 10px system-ui'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  const onStair = eye.y > eyeHeight + .001 && eye.y < eyeHeight + levelHeight - .001
  const level = Number(eye.y >= eyeHeight + levelHeight - .001)
  ctx.fillText(onStair ? 'STAIRWELL' : `LEVEL ${level + 1} · WAYFINDING`, width - 143, 26)
  ctx.fillStyle = '#d2e0e8'
  ctx.fillRect(originX, originY + roomDepth * scale, layout.width * scale, (facade - roomDepth) * scale)
  if (layout.levels > 1) {
    const { start, end, near, far } = layout.stair
    ctx.fillStyle = '#889fae'
    ctx.fillRect(originX + start * scale, originY + near * scale, (end - start) * scale, (far - near) * scale)
  }
  for (const { room, x, door, level: roomLevel } of layout.spaces) {
    if (roomLevel !== level) continue
    const left = originX + x * scale
    ctx.fillStyle = room.id === activeRoom ? '#9bc2da' : '#e2ebef'
    ctx.fillRect(left, originY, roomWidth * scale, roomDepth * scale)
    ctx.strokeRect(left, originY, roomWidth * scale, roomDepth * scale)
    ctx.fillStyle = '#d2e0e8'
    ctx.fillRect(originX + (door - doorHalf) * scale, originY + roomDepth * scale - 1, doorHalf * 2 * scale, 2)
    ctx.fillStyle = '#284b63'
    ctx.font = '700 9px system-ui'
    ctx.textAlign = 'center'
    ctx.fillText(room.id.toUpperCase(), left + roomWidth * scale / 2, originY + 9)
  }
  ctx.strokeStyle = '#7995a6'
  const front = originY + facade * scale
  const entry = originX + layout.entrance * scale
  ctx.beginPath()
  ctx.moveTo(originX, front)
  ctx.lineTo(entry - entranceHalf * scale, front)
  ctx.moveTo(entry + entranceHalf * scale, front)
  ctx.lineTo(originX + layout.width * scale, front)
  ctx.stroke()
  const x = originX + eye.x * scale
  const y = originY + eye.z * scale
  ctx.fillStyle = '#165e97'
  ctx.beginPath()
  ctx.arc(x, y, 3.45, 0, Math.PI * 2)
  ctx.fill()
  ctx.beginPath()
  ctx.moveTo(x, y)
  ctx.lineTo(x + Math.sin(eye.yaw) * 10, y - Math.cos(eye.yaw) * 10)
  ctx.strokeStyle = '#165e97'
  ctx.lineWidth = 2
  ctx.stroke()
}

