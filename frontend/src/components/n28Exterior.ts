import { boxFaces, type Face, type Point, type Surface } from './spatialProjection'

const plaster = { top: '#f5ebd3', front: '#d9c8a2', side: '#bcab88' }
const podium = { top: '#c5baaa', front: '#918475', side: '#72695f' }
const burgundy = { top: '#8f5048', front: '#70362e', side: '#542920' }
const cream = { top: '#f3eddb', front: '#ded6c0', side: '#bbb49f' }
const tintedGlass = { top: '#82999b', front: '#4a636c', side: '#394f58' }
const darkGlass = { top: '#657b7b', front: '#34494a', side: '#273a3e' }
const pink = { top: '#ac6f83', front: '#8d495f', side: '#743c50' }
const metal = { top: '#bdcacb', front: '#8c9a9c', side: '#79888d' }
const roofRed = ['#92483f', '#a25248', '#703a33', '#7c3e37'] as const
const canopyRed = ['#a25148', '#ab6051', '#713631', '#804239'] as const
const asphalt = { top: '#9fa8a6', front: '#888e8a', side: '#90938a' }
const paving = { top: '#c7c4b5', front: '#aaa696', side: '#a19d91' }
const soil = { top: '#6e7353', front: '#595f47', side: '#646549' }
const foliage = ['#637a49', '#4a6841', '#3d573a', '#59734b', '#718651'] as const

type Part = { x: number; z: number; width: number; depth: number; angle: number }
type Quad = [Point, Point, Point, Point]
type RoofColors = readonly [string, string, string, string]

const leftWing: Part = { x: -7.7, z: 15.8, width: 7.7, depth: 7.6, angle: .17 }
const rightWing: Part = { x: 11.2, z: 13.2, width: 9.4, depth: 8, angle: -.21 }
const columns = [{ x: 1.42, z: 15.72 }, { x: 8.35, z: 15.72 }, { x: 1.42, z: 13.16 }, { x: 8.35, z: 13.16 }]
export const forecourtEnd = 25.8

export function isForecourtClear(x: number, z: number, radius: number) {
  if (z >= forecourtEnd || x <= -4.5 || x >= 14.8) return false
  if (columns.some(post => Math.abs(x - post.x) < .16 + radius && Math.abs(z - post.z) < .16 + radius)) return false
  return ![leftWing, rightWing].some(part => {
    const cosine = Math.cos(part.angle)
    const sine = Math.sin(part.angle)
    const u = (x - part.x) * cosine + (z - part.z) * sine
    const v = -(x - part.x) * sine + (z - part.z) * cosine
    return u > -radius && u < part.width + radius && v > -part.depth - radius && v < radius
  })
}

// Split the exterior shell at the walkthrough envelope. Each retained polygon
// lies wholly outside a wall, above the roof, or on the exterior side of the entrance.
function separateExterior(faces: Face[], width: number, depth: number, height: number) {
  const planes: Array<(point: Point) => number> = [
    point => -point[0] - .14,
    point => point[0] - width - .14,
    point => point[2] - depth - .13,
    point => -point[2] - .14,
    point => point[1] - height,
  ]
  const result: Face[] = []
  for (const face of faces) {
    let inside = face.corners
    for (const signedDistance of planes) {
      if (inside.length < 3) break
      const outside: Point[] = []
      const remainder: Point[] = []
      let previous = inside[inside.length - 1]!
      let priorDistance = signedDistance(previous)
      for (const current of inside) {
        const distance = signedDistance(current)
        if ((distance >= 0) !== (priorDistance >= 0)) {
          const ratio = priorDistance / (priorDistance - distance)
          const boundary: Point = [
            previous[0] + ratio * (current[0] - previous[0]),
            previous[1] + ratio * (current[1] - previous[1]),
            previous[2] + ratio * (current[2] - previous[2]),
          ]
          outside.push(boundary)
          remainder.push(boundary)
        }
        if (distance >= 0) outside.push(current)
        else remainder.push(current)
        previous = current
        priorDistance = distance
      }
      if (outside.length >= 3) result.push({ ...face, corners: outside })
      inside = remainder
    }
  }
  return result
}

type Exterior = { ground: Face[]; architecture: Face[]; nameplate: Point }
let cached: { facade: number; entrance: number; width: number; height: number; exterior: Exterior } | undefined

export function buildN28Exterior(facade: number, entrance: number, width: number, height: number): Exterior {
  if (cached?.facade === facade && cached.entrance === entrance && cached.width === width && cached.height === height) return cached.exterior
  const ground: Face[] = []
  const architecture: Face[] = []
  const atOrigin: Part = { x: 0, z: 0, width: 0, depth: 0, angle: 0 }

  function space(part: Part) {
    const c = Math.cos(part.angle)
    const s = Math.sin(part.angle)
    const point = ([x, y, z]: Point): Point => [part.x + x * c - z * s, y, part.z + x * s + z * c]
    function face(target: Face[], corners: Point[], normal: Point, fill: string) {
      const [x, y, z] = normal
      target.push({ corners: corners.map(point), normal: [x * c - z * s, y, x * s + z * c], fill })
    }
    const solid = (x: number, y: number, z: number, w: number, h: number, d: number, color: Surface) => {
      for (const side of boxFaces(x, y, z, w, h, d, color)) face(architecture, side.corners, side.normal, side.fill)
    }
    const panel = (corners: Quad, fill: string) => face(architecture, corners, [0, 0, 1], fill)
    const hipRoof = (x: number, z: number, w: number, d: number, base: number, rise: number, colors: RoofColors = roofRed) => {
      const end = z + d
      const ridge = z + d / 2
      const inset = Math.min(w * .21, d * .39)
      const a: Point = [x, base, end]
      const b: Point = [x + w, base, end]
      const c: Point = [x + w, base, z]
      const d0: Point = [x, base, z]
      const highLeft: Point = [x + inset, base + rise, ridge]
      const highRight: Point = [x + w - inset, base + rise, ridge]
      face(architecture, [a, b, highRight, highLeft], [0, d / 2, rise], colors[0])
      face(architecture, [d0, highLeft, highRight, c], [0, d / 2, -rise], colors[2])
      face(architecture, [a, highLeft, d0], [-rise, inset, 0], colors[3])
      face(architecture, [b, c, highRight], [rise, inset, 0], colors[2])
      // Subdivide the long roof into narrow strips with alternating tile tones.
      const strips = Math.max(8, Math.floor(w / .42))
      for (let i = 1; i < strips; i++) {
        const t = i / strips
        const eave = x + w * t
        const peak = x + inset + (w - 2 * inset) * t
        face(architecture, [[eave, base + .006, end], [eave + .027, base + .006, end],
          [peak + .027, base + rise + .006, ridge], [peak, base + rise + .006, ridge]], [0, d / 2, rise], colors[1])
      }
      solid(x, base - .15, end - .07, w, .15, .10, burgundy)
    }
    return { face, solid, panel, hipRoof }
  }

  const origin = space(atOrigin)
  const flat = (x: number, z: number, w: number, d: number, y: number, fill: string) =>
    origin.face(ground, [[x, y, z], [x + w, y, z], [x + w, y, z + d], [x, y, z + d]], [0, 1, 0], fill)
  flat(-27, -22, 74, 71, -.15, '#8d9b73')
  flat(-5.75, facade, 20.5, 27, -.10, asphalt.top)
  flat(-1, facade, 12, 8.6, -.055, paving.top)
  flat(entrance - 1.45, facade, 2.9, 7.7, -.046, '#cfcabd')
  for (let i = 0; i < 12; i++) flat(entrance - 1.45, facade + .63 * i, 2.9, .017, -.041, '#a6a697')
  for (const x of [-3.4, -.8, 1.8, 4.4, 7.0, 9.6]) flat(x, 21.6, .05, 2.3, -.082, '#c7c6ad')
  flat(-4.7, 19.6, 16.6, .06, -.081, '#a6a493')
  // Roof and column shadows stay under the structure and leave the accessible path continuous.
  flat(.82, facade, 8.35, 5.5, -.038, '#a09d90')
  flat(entrance - 1.33, facade, 2.66, 5.5, -.033, '#bcb8aa')

  function wing(part: Part, accent: boolean) {
    const { solid, panel, hipRoof } = space(part)
    const { width: w, depth: d } = part
    const storey = 2.61
    const front = .012
    const cols = accent ? 5 : 6
    const bay = w / cols
    solid(0, 0, -d, w, .49, d, podium)
    solid(0, .49, -d, w, 7.44, d, plaster)
    for (let floor = 0; floor < 3; floor++) {
      const y = .50 + floor * storey
      solid(-.035, y, -.09, w + .07, .13, .24, burgundy)
      for (let col = 0; col < cols; col++) {
        const x = col * bay + .21
        const low = y + (floor ? .82 : .30)
        const glassHeight = floor ? .94 : 1.48
        const wall = accent && floor === 2 ? pink : cream
        solid(x - .12, low - .07, front, bay - .20, glassHeight + .14, .048, wall)
        solid(x, low, front + .052, bay - .43, glassHeight, .029, floor ? tintedGlass : darkGlass)
        for (let bar = 1; bar < 4; bar++) {
          solid(x + (bay - .43) * bar / 4 - .017, low, front + .084, .034, glassHeight, .017, metal)
        }
        solid(x, low + glassHeight * .54, front + .087, bay - .43, .028, .019, metal)
        solid(x - .08, low - .055, front + .048, bay - .28, .049, .15, cream)
        if (floor === 1) {
          const sill = low - .51
          for (let vent = 0; vent < 5; vent++) {
            const left = x + .04 + vent * .13
            panel([[left, sill, .027], [left + .04, sill, .027], [left + .11, sill + .30, .027],
              [left + .07, sill + .30, .027]], '#aa9877')
          }
        }
      }
    }
    for (let pier = 0; pier <= cols; pier++) {
      const x = Math.min(w - .17, pier * bay - .06)
      solid(x, .16, -.04, .18, 7.91, .22, burgundy)
    }
    const returnWallZ = [-.62, -2.18, -3.74, -5.30]
    for (let floor = 1; floor <= 2; floor++) {
      for (const z of returnWallZ) {
        for (const side of [-.055, w]) {
          solid(side, floor * storey + 1.06, z - .84, .054, .87, .94, tintedGlass)
          solid(side - .012, floor * storey + 1.06, z - .37, .078, .87, .033, metal)
        }
      }
    }
    hipRoof(-.25, -d - .26, w + .50, d + .58, 8.02, 1.24)
  }
  wing(leftWing, true)
  wing(rightWing, false)

  const towerWidth = 5.7
  const towerX = entrance - towerWidth / 2 + .53
  const towerZ = facade - .27
  origin.solid(towerX, 5.44, towerZ - 4.35, towerWidth, 4.98, 4.35, cream)
  origin.solid(towerX, 5.45, towerZ, .37, 5.15, .21, burgundy)
  origin.solid(towerX + towerWidth - .37, 5.45, towerZ, .37, 5.15, .21, burgundy)
  for (const y of [6.45, 8.29]) {
    const left = towerX + .54
    origin.solid(left, y, towerZ + .011, 4.62, 1.39, .053, tintedGlass)
    for (let i = 1; i < 10; i++) origin.solid(left + .462 * i, y, towerZ + .071, .041, 1.39, .03, metal)
    for (let i = 0; i < 4; i++) {
      const x = left + 1.12 + .64 * i
      const z = towerZ + .116
      origin.panel([[x, y + .06, z], [x + .068, y + .06, z], [x + .67, y + 1.34, z], [x + .602, y + 1.34, z]], '#c8c2a9')
      origin.panel([[x + .60, y + .06, z], [x + .67, y + .06, z], [x + .068, y + 1.34, z], [x, y + 1.34, z]], '#c8c2a9')
    }
  }
  origin.solid(towerX + 1.46, 10.37, towerZ - 1.83, 2.78, 1.10, 2.06, burgundy)
  origin.solid(towerX + 1.70, 10.53, towerZ + .25, 2.30, .63, .055, cream)
  origin.hipRoof(towerX + 1.30, towerZ - 1.98, 3.10, 2.45, 11.45, .47)

  // Two distinct entrance roofs, with a glazed volume and recessed lobby below them.
  origin.solid(.52, 2.46, facade + .19, 8.75, .18, .75, podium)
  origin.solid(.62, 3.22, facade + .11, 8.45, 1.68, .76, darkGlass)
  for (let i = 0; i < 12; i++) origin.solid(.68 + i * .73, 3.22, facade + .885, .052, 1.68, .036, metal)
  origin.solid(.62, 3.93, facade + .903, 8.45, .052, .031, metal)
  origin.hipRoof(.06, facade - .51, 9.65, 3.37, 5.22, .69)
  origin.hipRoof(1.02, facade + 1.70, 7.86, 3.70, 2.92, .58, canopyRed)
  origin.solid(1.02, 2.745, facade + 5.32, 7.86, .08, .13, metal)
  for (const post of columns) {
    origin.solid(post.x - .19, 0, post.z - .19, .38, .22, .38, podium)
    origin.solid(post.x - .135, .22, post.z - .135, .27, 2.72, .27, burgundy)
  }
  origin.solid(entrance - 1.32, 2.32, facade + .17, 2.64, .21, .25, cream)

  function planting(x: number, z: number, size: number) {
    origin.solid(x - .10 * size, -.03, z - .10 * size, .20 * size, 1.48 * size, .20 * size, soil)
    const count = 8
    for (let cluster = 0; cluster < 6; cluster++) {
      const centerX = x + Math.cos(cluster * 2.39) * size * .52
      const centerZ = z + Math.sin(cluster * 2.39) * size * .52
      const base = size * (1.06 + cluster * .17)
      const top: Point = [centerX, base + size * .75, centerZ]
      const bottom: Point = [centerX, base - size * .24, centerZ]
      const ring: Point[] = Array.from({ length: count }, (_, i) => {
        const angle = i * Math.PI * 2 / count
        const span = size * (.74 + ((cluster + i * 3) % 5) * .065)
        return [centerX + Math.cos(angle) * span, base + (i % 2) * .13 * size, centerZ + Math.sin(angle) * span]
      })
      for (let i = 0; i < count; i++) {
        const a = ring[i]!
        const b = ring[(i + 1) % count]!
        const direction = (i + .5) * Math.PI * 2 / count
        const normal: Point = [Math.cos(direction), .61, Math.sin(direction)]
        origin.face(architecture, [a, b, top], normal, foliage[(i + cluster) % foliage.length]!)
        origin.face(architecture, [a, bottom, b], [normal[0], -.63, normal[2]], foliage[(i + cluster + 1) % foliage.length]!)
      }
    }
  }
  const trees: [number, number, number][] = [
    [-9, 14, 2.4], [-7, 19, 1.65], [15.4, 15.7, 2.1],
    [15.7, 20.1, 2.7], [18, 14.1, 2.28], [-5.8, 22.8, 1.9],
  ]
  for (const [x, z, size] of trees) planting(x, z, size)

  // The court roof anchors use the same world depth as the walkthrough entrance.
  origin.solid(9.42, .03, facade + 1, 1.10, .38, 1.30, podium)
  const exterior: Exterior = { ground, architecture: separateExterior(architecture, width, facade, height), nameplate: [towerX + 2.85, 10.84, towerZ + .33] }
  cached = { facade, entrance, width, height, exterior }
  return exterior
}
