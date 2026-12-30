import type { Face } from './spatialProjection'
import type { RoomEye } from './walkScene'

export const walkNearPlane = .10
const farPlane = 100
const depthScale = (farPlane + walkNearPlane) / (farPlane - walkNearPlane)
const depthOffset = 2 * farPlane * walkNearPlane / (farPlane - walkNearPlane)

const vertexSource = `
  attribute vec3 aPosition;
  attribute vec3 aColor;
  uniform vec3 uEye;
  uniform vec4 uRotation;
  uniform vec2 uScale;
  varying vec3 vColor;
  void main() {
    vec3 delta = aPosition - uEye;
    float forward = delta.x * uRotation.x - delta.z * uRotation.y;
    float right = delta.x * uRotation.y + delta.z * uRotation.x;
    float up = delta.y * uRotation.w - forward * uRotation.z;
    float depth = forward * uRotation.w + delta.y * uRotation.z;
    gl_Position = vec4(right * uScale.x, up * uScale.y, ${depthScale} * depth - ${depthOffset}, depth);
    vColor = aColor;
  }`
const fragmentSource = `
  precision mediump float;
  varying vec3 vColor;
  void main() { gl_FragColor = vec4(vColor, 1.0); }`

export function createWalkDepthRenderer(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext('webgl', { alpha: true, antialias: true, depth: true, powerPreference: 'low-power' })
  if (!gl) return
  const program = gl.createProgram()
  if (!program) return
  for (const [kind, source] of [[gl.VERTEX_SHADER, vertexSource], [gl.FRAGMENT_SHADER, fragmentSource]] as const) {
    const shader = gl.createShader(kind)
    if (!shader) { gl.deleteProgram(program); return }
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
    gl.deleteShader(shader)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { gl.deleteProgram(program); return }
  const buffer = gl.createBuffer()
  if (!buffer) { gl.deleteProgram(program); return }
  const position = gl.getAttribLocation(program, 'aPosition')
  const color = gl.getAttribLocation(program, 'aColor')
  const eyeUniform = gl.getUniformLocation(program, 'uEye')
  const rotation = gl.getUniformLocation(program, 'uRotation')
  const scale = gl.getUniformLocation(program, 'uScale')
  const palette = new Map<string, [number, number, number]>()
  let vertices = new Float32Array(262144)
  let used = 0

  function upload(groups: readonly Face[][]) {
    used = 0
    for (const faces of groups) {
      for (const { corners, fill } of faces) {
        let rgb = palette.get(fill)
        if (!rgb) {
          const value = Number.parseInt(fill.substring(1), 16)
          rgb = [(value >> 16) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255]
          palette.set(fill, rgb)
        }
        const required = used + (corners.length - 2) * 18
        if (required > vertices.length) {
          const expanded = new Float32Array(Math.max(vertices.length * 2, required))
          expanded.set(vertices)
          vertices = expanded
        }
        const [r, g, b] = rgb
        for (let triangle = 1; triangle + 1 < corners.length; triangle++) {
          for (const index of [0, triangle, triangle + 1]) {
            const point = corners[index]!
            vertices[used++] = point[0]
            vertices[used++] = point[1]
            vertices[used++] = point[2]
            vertices[used++] = r
            vertices[used++] = g
            vertices[used++] = b
          }
        }
      }
    }
    gl!.bindBuffer(gl!.ARRAY_BUFFER, buffer)
    gl!.bufferData(gl!.ARRAY_BUFFER, vertices.subarray(0, used), gl!.DYNAMIC_DRAW)
  }

  return {
    render(eye: RoomEye, focal: number, width: number, height: number, geometry?: readonly Face[][]) {
      if (geometry) upload(geometry)
      gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight)
      gl.clearColor(0, 0, 0, 0)
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
      gl.enable(gl.DEPTH_TEST)
      gl.depthFunc(gl.LEQUAL)
      gl.useProgram(program)
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
      gl.vertexAttribPointer(position, 3, gl.FLOAT, false, 24, 0)
      gl.vertexAttribPointer(color, 3, gl.FLOAT, false, 24, 12)
      gl.enableVertexAttribArray(position)
      gl.enableVertexAttribArray(color)
      gl.uniform3f(eyeUniform, eye.x, eye.y, eye.z)
      gl.uniform4f(rotation, Math.sin(eye.yaw), Math.cos(eye.yaw), Math.sin(eye.pitch), Math.cos(eye.pitch))
      gl.uniform2f(scale, 2 * focal / width, 2 * focal / height)
      gl.drawArrays(gl.TRIANGLES, 0, used / 6)
    },
    dispose() {
      gl.deleteBuffer(buffer)
      gl.deleteProgram(program)
    },
  }
}

export type WalkDepthRenderer = NonNullable<ReturnType<typeof createWalkDepthRenderer>>
