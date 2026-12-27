import * as THREE from 'three'
import { defaults, type Settings } from './settings'

export const target = new THREE.Vector3(190, 65, 35)
export const cameraPosition = (distance: number) =>
  new THREE.Vector3(248, 192, -472).sub(target).setLength(distance).add(target)

// Downstream cross-sections [east, south, half-width] in local metres.
// The Arda bends west into the Douro at the end of its run.
const douro = [
  [1230, -75, 181], [930, -300, 144], [750, -358, 136], [510, -312, 135],
  [325, -293, 164], [160, -257, 185], [35, -226, 164], [-165, -196, 160],
  [-360, -223, 145], [-615, -245, 120], [-850, -308, 137], [-1150, -390, 148],
]
const arda = [
  [880, 810, 21], [836, 705, 31], [797, 580, 21], [811, 450, 35],
  [750, 360, 42], [630, 290, 40], [468, 184, 45], [343, 71, 36],
  [264, -3, 30], [206, -76, 35], [152, -143, 40], [56, -184, 48], [-90, -203, 54],
]

/** Sample the routes once. An individual cross keeps the same lane and
 * speed through bends, including the turn downstream at the confluence. */
export function riverParticles() {
  const geometry = new THREE.BufferGeometry()
  const streams: Array<(dt: number, values: Settings) => void> = []
  let seed = 41
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  let total = 0

  function stream(path: number[][], speed: 'douroMps' | 'ardaMps', count: number) {
    const start = total
    total += count
    const curve = new THREE.CatmullRomCurve3(path.map(([x, z, width]) => new THREE.Vector3(x, width, z)))
    const length = curve.getLength()
    const samples = curve.getSpacedPoints(Math.ceil(length / 3))
    const end = samples.length - 1
    const banks = samples.map((p, i) => {
      const a = samples[Math.max(0, i - 1)], b = samples[Math.min(end, i + 1)]
      return new THREE.Vector2(a.z - b.z, b.x - a.x).setLength(p.y)
    })
    const lanes = Array.from({ length: count }, (_, i) => ({
      offset: random() * 2 - 1, phase: (i + random()) / count, rate: (.85 + random() * .3) / length,
    }))
    // Integrate distance so changing the speed never relocates particles.
    let distance = 0
    streams.push((dt, values) => {
      distance += dt * values[speed]
      for (let i = 0; i < count; i++) {
        const { offset, phase, rate } = lanes[i]
        const t = (phase + distance * rate) % 1
        const j = Math.floor(t * end)
        const f = t * end - j
        const a = samples[j], b = samples[j + 1], u = banks[j], v = banks[j + 1]
        const x = THREE.MathUtils.lerp(a.x + offset * u.x, b.x + offset * v.x, f)
        const z = THREE.MathUtils.lerp(a.z + offset * u.y, b.z + offset * v.y, f)
        position.setXYZ(start + i, x, 0, z)
        fade.setX(start + i, THREE.MathUtils.smoothstep(Math.min(t, 1 - t), 0, .065))
      }
    })
  }
  stream(douro, 'douroMps', 2260)
  stream(arda, 'ardaMps', 335)
  const position = new THREE.BufferAttribute(new Float32Array(total * 3), 3).setUsage(THREE.DynamicDrawUsage)
  const fade = new THREE.BufferAttribute(new Float32Array(total), 1).setUsage(THREE.DynamicDrawUsage)
  geometry.setAttribute('position', position)
  geometry.setAttribute('fade', fade)
  const update = (dt: number, values: Settings) => {
    for (const move of streams) move(dt, values)
    position.needsUpdate = fade.needsUpdate = true
  }
  update(0, defaults)
  return { geometry, update }
}

export const particleVertex = /* glsl */ `
  attribute float fade;
  uniform mat4 viewProjection;
  uniform float ratio;
  uniform float particleSize;
  varying float opacity;
  void main() {
    gl_Position = viewProjection * vec4(position, 1.);
    gl_PointSize = (particleSize + 2.) * ratio;
    opacity = fade;
  }
`

export const particleFragment = /* glsl */ `
  uniform sampler2D paper;
  uniform vec2 resolution;
  uniform float ratio;
  uniform float particleSize;
  varying float opacity;
  void main() {
    float water = texture2D(paper, gl_FragCoord.xy / resolution).g;
    vec2 p = abs(gl_PointCoord - 0.5) * (particleSize + 2.);
    float d = max(min(p.x, p.y) - .5, max(p.x, p.y) - particleSize * .5);
    float alpha = clamp(.5 - d * ratio, 0., 1.);
    gl_FragColor = vec4(vec3(.69), water * alpha * opacity);
  }
`
