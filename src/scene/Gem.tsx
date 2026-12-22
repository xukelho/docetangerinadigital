import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { PATH } from '../path'
import { FINALE, GEM_RADIUS, TIMING, easeInOut, reducedMotion, sim, span } from './sim'
import { EDGES, REST } from './frame'
import { hairlineAlphaChunk, hairlineChunk, hairlineGeometry, viewUniforms } from './hairline'

const cutChunk = /* glsl */ `
  uniform float uCut;
  uniform float uMode;
  uniform float uCenterY;
  float hash3(vec3 p) {
    p = fract(p * vec3(443.897, 441.423, 437.195));
    p += dot(p, p.yzx + 19.19);
    return fract((p.x + p.y) * p.z);
  }
  // The scan line rises: first it removes what is below it (uMode 0), then it
  // rebuilds what is below it (uMode 1). Distance to the scan line. Negative means "not here".
  float cutDistance(vec3 local, float worldY) {
    float cell = hash3(floor(local * 11.0) + 0.5);
    float y = worldY - uCenterY + (cell - 0.5) * 0.3;
    return uMode > 0.5 ? uCut - y : y - uCut;
  }
`

/** On the last tile each edge moves out and turns, like a puzzle piece, then goes back. */
const partChunk = /* glsl */ `
  attribute vec3 aA;
  attribute vec3 aB;
  uniform float uOpen;
  vec3 part(float side) {
    vec3 mid = (aA + aB) * 0.5;
    vec3 n = normalize(mid);
    vec3 d = (aB - aA) * 0.5 * side;
    float own = 0.5 + 0.5 * sin(dot(mid, vec3(37.0, 61.0, 83.0)));
    float turn = uOpen * (0.25 + 0.4 * own);
    return mid + n * uOpen * (0.13 + 0.17 * own) + d * cos(turn) + cross(n, d) * sin(turn);
  }
`

/** Fades what is on the far side, so the open shape still reads as 3D. */
const wireChunk = /* glsl */ `
  uniform vec3 uCenter;
  varying vec3 vL;
  varying float vWY;
  varying float vNear;
  void place(vec3 local) {
    vec3 w = (modelMatrix * vec4(local, 1.0)).xyz;
    vL = local;
    vWY = w.y;
    vNear = 0.5 + 0.5 * dot(w - uCenter, normalize(cameraPosition - uCenter)) / ${GEM_RADIUS.toFixed(3)};
  }
`

const lineVertex = /* glsl */ `
  ${partChunk}
  ${hairlineChunk.replace(/attribute vec3 a[AB];/g, '')}
  ${wireChunk}
  void main() {
    vec3 from = part(-1.0), to = part(1.0);
    place(mix(from, to, position.x));
    gl_Position = hairline(from, to);
  }
`

const lineFragment = /* glsl */ `
  ${hairlineAlphaChunk}
  uniform float uWarm;
  varying vec3 vL;
  varying float vWY;
  varying float vNear;
  ${cutChunk}
  void main() {
    float cut = cutDistance(vL, vWY);
    if (cut < 0.0) discard;
    float near = smoothstep(0.1, 0.8, vNear);
    vec3 col = mix(vec3(0.10, 0.47, 0.68), vec3(0.0, 0.33, 0.62), near);
    col = mix(col, mix(vec3(0.80, 0.42, 0.26), vec3(0.62, 0.22, 0.08), near), uWarm);
    col = mix(col, vec3(0.85, 1.0, 1.0), exp(-cut * 9.0));
    float a = hairlineAlpha() * mix(0.42, 1.0, near);
    gl_FragColor = vec4(col, a);
  }
`

/** The neon glow around the wires. Reach in CSS pixels; strength 0 to 1. */
const NEON_REACH = 7
const NEON_STRENGTH = 0.4

/** Each wire again as a wide soft strip, with room for round ends so the corners join. */
const neonVertex = /* glsl */ `
  ${partChunk}
  uniform vec2 uRes;
  uniform float uLinePx;
  varying vec2 vPx;
  varying float vLen;
  ${wireChunk}
  void main() {
    vec3 from = part(-1.0), to = part(1.0);
    place(mix(from, to, position.x));
    mat4 m = projectionMatrix * viewMatrix * modelMatrix;
    vec4 a = m * vec4(from, 1.0);
    vec4 b = m * vec4(to, 1.0);
    a.xyz /= a.w;
    b.xyz /= b.w;
    vec2 along = (b.xy - a.xy) * uRes * 0.5;
    vLen = length(along);
    vec2 dir = along / max(vLen, 1e-3);
    float reach = uLinePx * ${NEON_REACH.toFixed(1)};
    vPx = vec2(mix(-reach, vLen + reach, position.x), position.y * reach);
    vec2 p = a.xy + (dir * vPx.x + vec2(-dir.y, dir.x) * vPx.y) * 2.0 / uRes;
    gl_Position = vec4(p, mix(a.z, b.z, position.x), 1.0);
  }
`

const neonFragment = /* glsl */ `
  uniform float uLinePx, uNeon, uWarm;
  varying vec2 vPx;
  varying float vLen;
  varying vec3 vL;
  varying float vWY;
  varying float vNear;
  ${cutChunk}
  void main() {
    if (cutDistance(vL, vWY) < 0.0) discard;
    float d = length(vec2(vPx.x - clamp(vPx.x, 0.0, vLen), vPx.y)) / (uLinePx * ${NEON_REACH.toFixed(1)});
    float fall = pow(max(1.0 - d, 0.0), 2.0);
    // Three wires overlap at every corner. Dim the ends so the corners don't turn into dots.
    float inward = min(vPx.x, vLen - vPx.x) / (uLinePx * ${NEON_REACH.toFixed(1)});
    fall *= mix(0.36, 1.0, smoothstep(-0.2, 1.0, inward));
    gl_FragColor = vec4(mix(vec3(0.0, 0.72, 1.0), vec3(1.0, 0.50, 0.20), uWarm), fall * uNeon * mix(0.35, 1.0, smoothstep(0.1, 0.8, vNear)));
  }
`

const billboardVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv * 2.0 - 1.0;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

/** The light itself: white-hot centre, cyan body, fading before it meets the wires. */
const coreFragment = /* glsl */ `
  uniform float uGlow, uPresence, uWarm;
  varying vec2 vUv;
  void main() {
    float d = length(vUv);
    float edge = smoothstep(1.0, 0.35, d);
    float body = exp(-d * d * (13.0 - 4.5 * uGlow)) * edge;
    float heart = exp(-d * d * (75.0 - 28.0 * uGlow));
    vec3 col = mix(vec3(0.0, 0.56, 1.0), vec3(0.10, 0.84, 1.0), body);
    col = mix(col, mix(vec3(0.90, 0.36, 0.12), vec3(1.0, 0.62, 0.28), body), uWarm);
    col = mix(col, vec3(1.0), clamp(heart * 1.5, 0.0, 1.0));
    float a = clamp(body * (0.6 + 0.6 * uGlow) + heart, 0.0, 1.0);
    gl_FragColor = vec4(col, a * uPresence);
  }
`

const haloFragment = /* glsl */ `
  uniform float uA, uWarm;
  varying vec2 vUv;
  void main() {
    float a = pow(max(1.0 - length(vUv), 0.0), 2.0);
    gl_FragColor = vec4(mix(vec3(0.86, 1.0, 1.0), vec3(1.0, 0.90, 0.78), uWarm), a * uA);
  }
`

const INTRO_TILT = 0.36
/** Everything visible / nothing visible, past the jittered scan line. */
const LIMIT = GEM_RADIUS + 0.2

export function Gem() {
  const mesh = useRef<THREE.Mesh>(null!)
  const core = useRef<THREE.Mesh>(null!)
  const halo = useRef<THREE.Mesh>(null!)
  const neon = useRef<THREE.Mesh>(null!)
  const spin = useRef(0)
  const finalTurn = useRef(0)

  const { lines, u, lineMat, neonMat, coreMat, haloMat } = useMemo(() => {
    const cut = { uCut: { value: -LIMIT }, uMode: { value: 0 }, uCenterY: { value: 0 } }
    const uWarm = { value: 0 }
    const u = {
      uWarm,
      uOpen: { value: 0 },
      ...cut,
      ...viewUniforms,
      uCenter: { value: new THREE.Vector3() },
      uNeon: { value: 0 },
    }
    const wire = { uniforms: u, transparent: true, depthWrite: false, side: THREE.DoubleSide }
    const lineMat = new THREE.ShaderMaterial({ ...wire, vertexShader: lineVertex, fragmentShader: lineFragment })
    const neonMat = new THREE.ShaderMaterial({ ...wire, vertexShader: neonVertex, fragmentShader: neonFragment })
    const lines = hairlineGeometry(EDGES)
    const coreMat = new THREE.ShaderMaterial({
      vertexShader: billboardVertex,
      fragmentShader: coreFragment,
      transparent: true,
      depthWrite: false,
      uniforms: { uWarm, uGlow: { value: 1 }, uPresence: { value: 1 } },
    })
    const haloMat = new THREE.ShaderMaterial({
      vertexShader: billboardVertex,
      fragmentShader: haloFragment,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      uniforms: { uWarm, uA: { value: 0 } },
    })
    return { lines, u, lineMat, neonMat, coreMat, haloMat }
  }, [])

  const q = useMemo(() => ({ roll: new THREE.Quaternion(), e: new THREE.Euler(), axis: new THREE.Vector3(), final: new THREE.Quaternion() }), [])

  useFrame(({ camera }, dt) => {
    const m = mesh.current
    const reassembling = sim.phase === 'digitizing' && sim.t >= TIMING.dissolve + 0.08

    m.position.copy(sim.gemPos)
    if (sim.phase === 'idle') m.position.y += Math.sin(sim.time * 0.9) * 0.04

    if (sim.phase === 'playing' || reassembling) {
      m.quaternion.copy(REST)
      if (sim.hopT >= 0 && !reducedMotion()) {
        // One full roll per hop, so it lands on the same face.
        const from = PATH[sim.index]
        const to = PATH[sim.next]
        q.axis.set(to.z - from.z, 0, from.x - to.x).normalize()
        q.roll.setFromAxisAngle(q.axis, easeInOut(sim.hopT) * Math.PI * 2)
        m.quaternion.premultiply(q.roll)
        // Leaving the last tile: blend out of the slow turn instead of jumping.
        if (sim.lift > 0) m.quaternion.slerp(q.final, 1 - span(0, 0.4, sim.hopT))
      } else if (sim.lift > 0) {
        const up = Math.min(sim.lift / FINALE.rise, 1)
        finalTurn.current += Math.min(dt, 0.05) * up * (0.45 + sim.open * 0.5)
        q.roll.setFromEuler(q.e.set(INTRO_TILT * up, finalTurn.current, 0.18 * up))
        q.final.copy(m.quaternion.premultiply(q.roll))
      } else finalTurn.current = 0
    } else {
      spin.current += Math.min(dt, 0.05) * (0.38 + sim.hover * 0.8)
      m.quaternion.setFromEuler(q.e.set(INTRO_TILT, spin.current, 0.18))
      sim.introQuat.copy(m.quaternion)
    }

    let presence = 1
    if (sim.phase === 'digitizing') {
      const local = reassembling ? sim.t - TIMING.flight : sim.t
      u.uMode.value = reassembling ? 1 : 0
      u.uCut.value = (local / TIMING.dissolve) * LIMIT * 2 - LIMIT
      // The light goes out, and comes back, as the scan line crosses it.
      const crossing = span(0.35, 0.65, local / TIMING.dissolve)
      presence = reassembling ? crossing : 1 - crossing
    } else {
      u.uMode.value = 0
      u.uCut.value = -LIMIT
    }
    u.uWarm.value = sim.warm
    u.uOpen.value = sim.open
    u.uCenterY.value = m.position.y
    u.uCenter.value.copy(m.position)

    // Breathes with the light inside.
    neon.current.position.copy(m.position)
    neon.current.quaternion.copy(m.quaternion)
    u.uNeon.value = NEON_STRENGTH * (0.6 + 0.4 * sim.glow)

    // Small enough that the disc never reaches the platform below it.
    core.current.position.copy(m.position)
    core.current.quaternion.copy(camera.quaternion)
    core.current.scale.setScalar(GEM_RADIUS * 1.92)
    coreMat.uniforms.uGlow.value = sim.glow
    coreMat.uniforms.uPresence.value = presence

    halo.current.position.copy(m.position)
    halo.current.quaternion.copy(camera.quaternion)
    halo.current.scale.setScalar(GEM_RADIUS * 4.6)
    haloMat.uniforms.uA.value = (0.25 + 0.45 * sim.glow) * presence
  })

  return (
    <>
      <mesh ref={halo} material={haloMat} renderOrder={8}>
        <planeGeometry />
      </mesh>
      <mesh ref={core} material={coreMat} renderOrder={9}>
        <planeGeometry />
      </mesh>
      <mesh ref={neon} geometry={lines} material={neonMat} frustumCulled={false} renderOrder={9.5} raycast={() => null} />
      <mesh ref={mesh} geometry={lines} material={lineMat} frustumCulled={false} renderOrder={10} raycast={() => null} />
    </>
  )
}
