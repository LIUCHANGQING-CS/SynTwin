export type TwinRoom = {
  id: string
  name: string
  seats: number
  bookable?: boolean
  status: string
  occupied?: number[]
  demoReserved?: number[]
  freeSeats?: number
}

export type Point = [number, number, number]
export type ScreenPoint = { x: number; y: number; depth: number }
export type Face = { corners: Point[]; normal: Point; fill: string }
export type Surface = { top: string; front: string; side: string }
type HitArea = { id: string; polygon: ScreenPoint[]; depth: number }
export type ProjectedSeat = { number: number; point: ScreenPoint; radius: number }
const openSeat = { top: '#459a7c', front: '#286950', side: '#34856a' }
const pickedSeat = { top: '#126caa', front: '#134d7b', side: '#1d6592' }
const offlineSeat = { top: '#aeb7bb', front: '#879495', side: '#9aa7a9' }

type SceneOptions = {
  rooms: TwinRoom[]
  selected: string
  hovered: string
  angle: number
  elevation: number
  zoom: number
  centerX: number
  centerZ: number
  seatLayer?: boolean
  selectedSeat?: number | null
  hoveredSeat?: number | null
}

const terrain = { top: '#cdd6dd', front: '#9caab5', side: '#afbcca' }
const slab = { top: '#f9faf9', front: '#b4babd', side: '#c2cbd0' }
const wall = { top: '#fffef9', front: '#b9c4c8', side: '#ccd4d8' }
const desk = { top: '#f5f2e9', front: '#b8aa97', side: '#d3c6b2' }
const chair = { top: '#789ab1', front: '#446578', side: '#567b90' }
const reserved = { top: '#bc7c2d', front: '#8b5124', side: '#a16b30' }
const demo = { top: '#8c7ba8', front: '#67577f', side: '#7a6894' }
const glass = { top: '#c3dbe5', front: '#8eb2c4', side: '#a1c5d5' }
const detail = { top: '#e7eced', front: '#a8b7bf', side: '#becbd0' }
const availability = {
  open: { top: '#1b7660', front: '#276955', side: '#2d8e76' },
  closed: { top: '#a65d26', front: '#8b5024', side: '#bf783d' },
  neutral: { top: '#576b7e', front: '#43576b', side: '#687e8d' },
}

export const roomWidth = 9.6
export const roomDepth = 8.1
export const seatsPerRow = 8
const pitchX = 10.4
const pitchZ = 9.7

function planSize(count: number) {
  const columns = Math.min(2, Math.max(1, count))
  return { columns, width: columns * pitchX, depth: Math.max(1, Math.ceil(count / columns)) * pitchZ + 1 }
}

function roomOrigin(index: number, plan: ReturnType<typeof planSize>) {
  return [(index % plan.columns) * pitchX - plan.width / 2 + .4,
    Math.floor(index / plan.columns) * pitchZ - plan.depth / 2 + .38] as const
}

export function focusCenter(rooms: TwinRoom[], selected: string) {
  const index = rooms.findIndex(room => room.id === selected)
  if (index < 0) return { centerX: 0, centerZ: 0 }
  const [x, z] = roomOrigin(index, planSize(rooms.length))
  return { centerX: x + roomWidth / 2, centerZ: z + roomDepth / 2 }
}

export function boxFaces(x: number, y: number, z: number, w: number, h: number, d: number, color: Surface): Face[] {
  const a: Point = [x, y, z]
  const b: Point = [x + w, y, z]
  const c: Point = [x + w, y, z + d]
  const e: Point = [x, y, z + d]
  const A: Point = [x, y + h, z]
  const B: Point = [x + w, y + h, z]
  const C: Point = [x + w, y + h, z + d]
  const E: Point = [x, y + h, z + d]
  return [
    { corners: [A, B, C, E], normal: [0, 1, 0], fill: color.top },
    { corners: [a, b, B, A], normal: [0, 0, -1], fill: color.front },
    { corners: [e, c, C, E], normal: [0, 0, 1], fill: color.front },
    { corners: [a, e, E, A], normal: [-1, 0, 0], fill: color.side },
    { corners: [b, c, C, B], normal: [1, 0, 0], fill: color.side },
  ]
}

export function roomFurniture(capacity: number) {
  const seats = Math.min(capacity, 144)
  const columns = seatsPerRow
  const rows = Math.max(1, Math.ceil(seats / columns))
  const rowSpacing = 5.25 / rows
  const columnSpacing = .93
  const size = Math.min(.47, rowSpacing * .75)
  return Array.from({ length: seats }, (_, index) => {
    const column = index % columns
    return {
      number: index + 1, size,
      x: .75 + column * columnSpacing + (column >= columns / 2 ? .79 : 0),
      z: 1.68 + Math.floor(index / columns) * rowSpacing,
    }
  })
}

export function seatMaterial(number: number, occupied: Set<number>, simulated: Set<number>, availableLayer: boolean, bookable: boolean, highlighted: boolean) {
  return highlighted && bookable && !occupied.has(number) ? pickedSeat
    : simulated.has(number) ? demo : occupied.has(number) ? reserved
    : availableLayer ? (bookable ? openSeat : offlineSeat) : chair
}

export function drawProjection(context: CanvasRenderingContext2D, width: number, height: number, options: SceneOptions) {
  const { rooms, angle, elevation, zoom } = options
  const plan = planSize(rooms.length)
  const { width: planWidth, depth: planDepth } = plan
  const scale = zoom * Math.min(width / (planWidth * 1.21 + planDepth * .32), height / (planDepth * .81 + planWidth * .44))
  const cosine = Math.cos(angle)
  const sine = Math.sin(angle)
  const lift = Math.cos(elevation)
  const tilt = Math.sin(elevation)
  const view = [sine * lift, tilt, cosine * lift]

  function project([x, y, z]: Point): ScreenPoint {
    x -= options.centerX
    z -= options.centerZ
    const vertical = x * sine + z * cosine
    return {
      x: width / 2 + (x * cosine - z * sine) * scale,
      y: height * .51 + (vertical * tilt - y * lift) * scale,
      depth: vertical * lift + y * tilt,
    }
  }

  function path(points: ScreenPoint[]) {
    context.beginPath()
    points.forEach(({ x, y }, index) => index ? context.lineTo(x, y) : context.moveTo(x, y))
    context.closePath()
  }

  const faces: Face[] = []
  function box(x: number, y: number, z: number, w: number, h: number, d: number, color: Surface) {
    faces.push(...boxFaces(x, y, z, w, h, d, color))
  }

  function drawFaces(faces: Face[]) {
    const visibleFaces = faces.filter(({ normal }) => normal.some((value, axis) => value * (view[axis] ?? 0) > .0001))
      .map(face => {
        const points = face.corners.map(project)
        return { ...face, points, depth: points.reduce((sum, point) => sum + point.depth, 0) / points.length }
      }).sort((a, b) => a.depth - b.depth)
    for (const face of visibleFaces) {
      path(face.points)
      context.fillStyle = face.fill
      context.fill()
      if (scale >= 14) {
        context.strokeStyle = '#36526824'
        context.lineWidth = .65
        context.stroke()
      }
    }
  }

  context.clearRect(0, 0, width, height)
  context.fillStyle = '#e9eef1'
  context.fillRect(0, 0, width, height)
  context.strokeStyle = '#95a7b536'
  context.lineWidth = 1
  const gridMax = Math.ceil(Math.max(planWidth, planDepth) * 1.25)
  for (let line = -gridMax; line <= gridMax; line += 2) {
    const grid: [Point, Point][] = [
      [[line, -1.32, -gridMax], [line, -1.32, gridMax]],
      [[-gridMax, -1.32, line], [gridMax, -1.32, line]],
    ]
    for (const segment of grid) {
      const [start, end] = segment.map(project)
      context.beginPath()
      context.moveTo(start!.x, start!.y)
      context.lineTo(end!.x, end!.y)
      context.stroke()
    }
  }

  box(-planWidth / 2 - .45, -1.22, -planDepth / 2 - .42, planWidth + .9, .43, planDepth + .84, terrain)
  box(-planWidth / 2, -.78, -planDepth / 2, planWidth, .72, planDepth, slab)

  box(-planWidth / 2 + .32, -.07, planDepth / 2 - 1.47, planWidth - .64, .062, 1.19, detail)
  drawFaces(faces.splice(0))
  const floors: Face[] = []
  const hits: HitArea[] = []
  const seatHits: ProjectedSeat[] = []
  const labels: { room: TwinRoom; point: ScreenPoint; color: string; selected: boolean }[] = []
  rooms.forEach((room, index) => {
    const [x, z] = roomOrigin(index, plan)
    const color = room.bookable === undefined ? availability.neutral : room.bookable ? availability.open : availability.closed
    const selected = room.id === options.selected
    const active = selected || room.id === options.hovered
    const floor = { ...slab, top: selected ? '#dcecf6' : active ? '#ebf4f9' : '#f5f4ee' }
    const start = faces.length
    box(x, 0, z, roomWidth, .19, roomDepth, floor)
    floors.push(...faces.splice(start))
    box(x, .19, z, roomWidth, .85, .22, wall)
    box(x, 1.04, z, roomWidth, .17, .23, wall)
    box(x, 1.21, z, roomWidth, .75, .12, glass)
    box(x, 1.96, z, roomWidth, .14, .25, wall)
    box(x, .19, z + .22, .22, .60, roomDepth - .22, wall)
    box(x + roomWidth - .22, .19, z + .22, .22, .60, roomDepth - .22, wall)
    box(x, .19, z + roomDepth - .16, roomWidth * .69, .39, .16, wall)
    box(x + roomWidth * .83, .19, z + roomDepth - .16, roomWidth * .17, .39, .16, wall)

    for (let panel = 0; panel < 6; panel++) {
      box(x + .25 + 1.79 * panel, 1.15, z + .10, .11, .90, .15, wall)
    }
    box(x + 1.42, .19, z + .53, roomWidth - 2.84, .16, .78, { ...slab, top: '#d4dfe4' })
    box(x + 2.25, .49, z + .24, roomWidth - 4.50, .59, .13, { ...glass, front: '#3d627e', side: '#4b7289' })
    box(x + 1.28, .35, z + .81, .38, .41, .36, detail)

    const occupied = new Set(room.occupied)
    const simulated = new Set(room.demoReserved)
    for (const furniture of roomFurniture(room.seats)) {
      const { number, size } = furniture
      const px = x + furniture.x
      const pz = z + furniture.z
      box(px, .20, pz, size * 1.17, .25, size * .58, desk)
      const inspect = !!options.seatLayer && selected
      const highlighted = inspect && (number === options.selectedSeat || number === options.hoveredSeat)
      const seatColor = seatMaterial(number, occupied, simulated, inspect, room.freeSeats !== undefined, highlighted)
      const chairX = px + size * .19
      const chairZ = pz + size * .67
      box(chairX, .20, chairZ, size * .77, .17, size * .52, seatColor)
      if (inspect) {
        const point = project([chairX + size * .385, .37, chairZ + size * .26])
        seatHits.push({ number, point, radius: Math.max(7, size * scale * .43) })
      }
    }

    box(x + roomWidth * .71, .19, z + roomDepth - .37, roomWidth * .10, .035, .36, color)
    if (active) {
      const edge = selected ? { top: '#176198', front: '#25567f', side: '#3b759f' } : glass
      box(x, .19, z + roomDepth + .04, roomWidth, .036, .08, edge)
      box(x + roomWidth + .02, .19, z, .08, .036, roomDepth, edge)
    }
    const polygon = ([[x, .19, z], [x + roomWidth, .19, z], [x + roomWidth, .19, z + roomDepth], [x, .19, z + roomDepth]] as Point[]).map(project)
    const center = project([x + roomWidth / 2, .19, z + roomDepth / 2])
    hits.push({ id: room.id, polygon, depth: center.depth })
    labels.push({ room, point: project([x + roomWidth / 2, .36, z + roomDepth + (cosine > 0 ? .67 : .34)]), color: color.top, selected })
  })

  drawFaces(floors)
  drawFaces(faces)

  for (const { room, point, color, selected } of labels) {
    const title = room.id.toUpperCase()
    context.font = '650 12px system-ui'
    const badgeWidth = Math.max(56, context.measureText(title).width + 32)
    context.beginPath()
    context.roundRect(point.x - badgeWidth / 2, point.y - 11, badgeWidth, 24, 4)
    context.fillStyle = selected ? '#1a4468' : '#fafcfb'
    context.fill()
    context.strokeStyle = selected ? '#1a4468' : '#9cabb6'
    context.lineWidth = 1
    context.stroke()
    context.beginPath()
    context.arc(point.x - badgeWidth / 2 + 11, point.y + 1, 2.75, 0, Math.PI * 2)
    context.fillStyle = selected && room.bookable === undefined ? '#d6eafb' : color
    context.fill()
    context.fillStyle = selected ? '#fff' : '#21394d'
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    context.fillText(title, point.x + 5, point.y + 1)
  }
  return { rooms: hits.sort((a, b) => b.depth - a.depth), seats: seatHits }
}

export function pickProjectedRoom(areas: HitArea[], x: number, y: number) {
  return areas.find(({ polygon }) => {
    let inside = false
    for (let index = 0, previous = polygon.length - 1; index < polygon.length; previous = index++) {
      const a = polygon[index]!
      const b = polygon[previous]!
      if ((a.y > y) !== (b.y > y) && x < a.x + (b.x - a.x) * (y - a.y) / (b.y - a.y)) inside = !inside
    }
    return inside
  })?.id
}

export function pickProjectedSeat(seats: ProjectedSeat[], x: number, y: number) {
  let bestDistance = Infinity
  let number: number | undefined
  for (const seat of seats) {
    const distance = Math.hypot(seat.point.x - x, seat.point.y - y)
    if (distance <= seat.radius && distance < bestDistance) {
      bestDistance = distance
      number = seat.number
    }
  }
  return number
}
