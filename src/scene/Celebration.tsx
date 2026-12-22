import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { SLAB_RADIUS, SLAB_SIZE, easeOut, reducedMotion, sim } from './sim'
import { PALETTE } from './palette'
import { hairlineGeometry, hairlineMaterial } from './hairline'
import { outline } from './shapes'

/** Outlines that spread from a milestone, one after the other. */
const RIPPLES = [0, 1, 2]
const RIPPLE = { gap: 0.2, lasts: 1.3, spread: 0.75, opacity: 0.9 }
/** Cubes thrown up from its rim. */
const CUBES = 130
const BURST = 1.5

function burst() {
  const rim = outline(SLAB_SIZE, SLAB_RADIUS)
  const off: number[] = []
  const rnd: number[] = []
  const p = new THREE.Vector3()
  // Corners are made of many short segments, so pick by length for an even spread.
  const lengths = rim.map(([a, b]) => a.distanceTo(b))
  const total = lengths.reduce((s, l) => s + l, 0)
  for (let i = 0; i < CUBES; i++) {
    let at = ((i + Math.random()) / CUBES) * total
    let s = 0
    while (s < rim.length - 1 && at > lengths[s]) at -= lengths[s++]
    p.lerpVectors(rim[s][0], rim[s][1], lengths[s] ? Math.min(at / lengths[s], 1) : 0)
    off.push(p.x, p.z)
    rnd.push(Math.random(), Math.random(), Math.random())
  }
  const box = new THREE.BoxGeometry(1, 1, 1)
  const geometry = new THREE.InstancedBufferGeometry()
  geometry.index = box.index
  geometry.setAttribute('position', box.getAttribute('position'))
  geometry.setAttribute('normal', box.getAttribute('normal'))
  geometry.setAttribute('aOff', new THREE.InstancedBufferAttribute(new Float32Array(off), 2))
  geometry.setAttribute('aRnd', new THREE.InstancedBufferAttribute(new Float32Array(rnd), 3))
  geometry.instanceCount = CUBES

  const material = new THREE.ShaderMaterial({
    transparent: true,
    uniforms: {
      uT: { value: 0 },
      uDeep: { value: new THREE.Color(PALETTE.milestoneLine) },
      uMain: { value: new THREE.Color(PALETTE.milestone) },
      uPale: { value: new THREE.Color(PALETTE.milestoneLight) },
    },
    vertexShader: /* glsl */ `
      attribute vec2 aOff;
      attribute vec3 aRnd;
      uniform float uT;
      varying vec3 vN;
      varying float vMix;
      void main() {
        float t = max(uT - aRnd.y * 0.12, 0.0);
        float k = clamp(t / (${BURST.toFixed(2)} * (0.6 + 0.3 * aRnd.x)), 0.0, 1.0);
        vec2 out2 = normalize(aOff) * (0.25 + 0.75 * aRnd.z) * t;
        float y = (1.9 + 1.6 * aRnd.x) * t - 2.3 * t * t;
        float size = 0.075 * (0.55 + 0.7 * aRnd.y) * smoothstep(0.0, 0.08, k) * (1.0 - smoothstep(0.55, 1.0, k));
        vN = normal;
        vMix = aRnd.z;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(vec3(aOff.x + out2.x, y, aOff.y + out2.y) + position * size, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uDeep, uMain, uPale;
      varying vec3 vN;
      varying float vMix;
      void main() {
        vec3 c = mix(uDeep, uMain, smoothstep(0.0, 0.5, vMix));
        c = mix(c, uPale, step(0.78, vMix));
        c *= 0.78 + 0.3 * vN.y + 0.12 * vN.z;
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }
    `,
  })
  return { geometry, material }
}

/** Plays when the object lands on a milestone. */
export function Celebration({ index }: { index: number }) {
  const cubes = useRef<THREE.Mesh>(null!)
  const rings = useRef<THREE.Group>(null!)
  const since = useRef(-1)
  const { rim, ringMats, bits } = useMemo(
    () => ({
      rim: hairlineGeometry(outline(SLAB_SIZE, SLAB_RADIUS)),
      ringMats: RIPPLES.map(() => hairlineMaterial(PALETTE.milestoneLine)),
      bits: burst(),
    }),
    [],
  )

  useFrame((_, dt) => {
    // Its own clock, so moving on early does not cut the effect short.
    if (!sim.visited[index]) since.current = -1
    else if (since.current >= 0) since.current += Math.min(dt, 0.05)
    else if (sim.phase === 'playing') since.current = 0
    const t = since.current
    const on = t >= 0 && !reducedMotion()
    cubes.current.visible = on && t < BURST
    bits.material.uniforms.uT.value = t
    rings.current.children.forEach((ring, i) => {
      const k = (t - i * RIPPLE.gap) / RIPPLE.lasts
      ring.visible = on && k > 0 && k < 1
      if (!ring.visible) return
      ring.scale.setScalar(1 + easeOut(k) * RIPPLE.spread)
      ringMats[i].uniforms.uOpacity.value = (1 - k) ** 2 * RIPPLE.opacity
    })
  })

  return (
    <>
      <group ref={rings}>
        {RIPPLES.map((i) => (
          <mesh key={i} geometry={rim} material={ringMats[i]} visible={false} frustumCulled={false} renderOrder={2} raycast={() => null} />
        ))}
      </group>
      <mesh ref={cubes} geometry={bits.geometry} material={bits.material} visible={false} frustumCulled={false} renderOrder={11} raycast={() => null} />
    </>
  )
}
