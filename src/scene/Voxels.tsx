import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { GEM_RADIUS, INTRO_POS, TIMING, restPosition, sim } from './sim'
import { REST, framePoints } from './frame'

/** The object's frame and light as small cubes that fly from the intro to platform one. */
export function Voxels() {
  const mesh = useRef<THREE.Mesh>(null!)

  const { geometry, material } = useMemo(() => {
    const off: number[] = []
    const rnd: number[] = []
    for (const p of framePoints(30)) {
      off.push(p.x, p.y, p.z)
      rnd.push(Math.random(), Math.random(), Math.random())
    }
    // A handful of bright cubes carry the light in the middle.
    const p = new THREE.Vector3()
    for (let i = 0; i < 110; i++) {
      p.randomDirection().multiplyScalar(GEM_RADIUS * 0.34 * Math.cbrt(Math.random()))
      off.push(p.x, p.y, p.z)
      rnd.push(Math.random(), Math.random(), 0.85 + Math.random() * 0.15)
    }

    const box = new THREE.BoxGeometry(1, 1, 1)
    const geometry = new THREE.InstancedBufferGeometry()
    geometry.index = box.index
    geometry.setAttribute('position', box.getAttribute('position'))
    geometry.setAttribute('normal', box.getAttribute('normal'))
    geometry.setAttribute('aOff', new THREE.InstancedBufferAttribute(new Float32Array(off), 3))
    geometry.setAttribute('aRnd', new THREE.InstancedBufferAttribute(new Float32Array(rnd), 3))
    geometry.instanceCount = off.length / 3

    const material = new THREE.ShaderMaterial({
      transparent: true,
      uniforms: {
        uT: { value: 0 },
        uA: { value: INTRO_POS },
        uB: { value: restPosition(0) },
        uR: { value: GEM_RADIUS },
        uSize: { value: 0.045 },
        uQA: { value: sim.introQuat },
        uQB: { value: REST },
        uDissolve: { value: TIMING.dissolve },
        uFlight: { value: TIMING.flight },
      },
      vertexShader: /* glsl */ `
        attribute vec3 aOff;
        attribute vec3 aRnd;
        uniform float uT, uR, uSize, uDissolve, uFlight;
        uniform vec3 uA, uB;
        uniform vec4 uQA, uQB;
        vec3 turn(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
        varying vec3 vN;
        varying float vMix;
        void main() {
          vec3 from = turn(uQA, aOff);
          // Bottom leaves first, and arrives first.
          float leave = (0.5 + 0.5 * from.y / uR) * uDissolve * 0.92 + aRnd.x * 0.08;
          float k = clamp((uT - leave) / uFlight, 0.0, 1.0);
          float e = k * k * (3.0 - 2.0 * k);
          e = mix(k * k, e, k);
          vec3 p = mix(uA + from, uB + turn(uQB, aOff), e);
          float mid = sin(3.14159 * k);
          float ang = aRnd.y * 6.283 + k * 5.0;
          p += vec3(cos(ang), 0.0, sin(ang)) * mid * mid * (0.25 + 0.95 * aRnd.z);
          p.y += mid * (aRnd.x - 0.5) * 0.9;
          float grow = smoothstep(0.0, 0.07, k) * (1.0 - smoothstep(0.93, 1.0, k));
          vMix = aRnd.z;
          vN = normal;
          gl_Position = projectionMatrix * viewMatrix * vec4(p + position * uSize * grow * (0.6 + 0.6 * aRnd.y), 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vN;
        varying float vMix;
        void main() {
          vec3 c = mix(vec3(0.0, 0.16, 0.58), vec3(0.05, 0.62, 0.95), vMix);
          c = mix(c, vec3(0.75, 1.0, 1.0), smoothstep(0.8, 0.82, vMix));
          c *= 0.72 + 0.35 * vN.y + 0.12 * vN.z;
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
        }
      `,
    })
    return { geometry, material }
  }, [])

  useFrame(() => {
    mesh.current.visible = sim.phase === 'digitizing'
    material.uniforms.uT.value = sim.t
  })

  return <mesh ref={mesh} geometry={geometry} material={material} frustumCulled={false} renderOrder={12} />
}
