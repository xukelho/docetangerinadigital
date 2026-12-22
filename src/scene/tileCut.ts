import * as THREE from 'three'
import { SLAB_RADIUS, SLAB_SIZE } from './sim'

/** Seconds the scan line takes to cross a platform, and one bit takes to fly off. */
export const SWEEP = 0.75
export const BIT_LIFE = 1.05

/** Which way the scan travels over a platform (x, z), and how far it has got. */
export type TileCut = { uDir: { value: THREE.Vector2 }; uCut: { value: number } }
export const tileCut = (): TileCut => ({ uDir: { value: new THREE.Vector2(1, 0) }, uCut: { value: -99 } })

/** Distance from a platform's centre to its last corner along `dir`, plus the ragged edge. */
export const reach = (dir: THREE.Vector2) => (SLAB_SIZE / 2) * (Math.abs(dir.x) + Math.abs(dir.y)) + 0.16

/** tileAhead(): distance in front of the scan line. Negative is already gone. */
export const tileCutChunk = /* glsl */ `
  uniform vec2 uDir;
  uniform float uCut;
  float tileAhead(vec2 p) {
    vec2 c = floor(p * 11.0) + 0.5;
    float h = fract(sin(dot(c, vec2(12.9898, 78.233))) * 43758.5453);
    return dot(p, uDir) + (h - 0.5) * 0.3 - uCut;
  }
`

const STEP = 0.072

/** The platform as small cubes, each released when the scan line reaches it. */
export function tileBits(cut: TileCut, [deep, main, pale]: string[]) {
  const off: number[] = []
  const rnd: number[] = []
  const half = SLAB_SIZE / 2
  const inner = half - SLAB_RADIUS
  for (let x = -half + STEP / 2; x < half; x += STEP)
    for (let z = -half + STEP / 2; z < half; z += STEP) {
      if (Math.hypot(Math.max(Math.abs(x) - inner, 0), Math.max(Math.abs(z) - inner, 0)) > SLAB_RADIUS) continue
      off.push(x, z)
      rnd.push(Math.random(), Math.random(), Math.random())
    }
  const box = new THREE.BoxGeometry(1, 1, 1)
  const geometry = new THREE.InstancedBufferGeometry()
  geometry.index = box.index
  geometry.setAttribute('position', box.getAttribute('position'))
  geometry.setAttribute('normal', box.getAttribute('normal'))
  geometry.setAttribute('aOff', new THREE.InstancedBufferAttribute(new Float32Array(off), 2))
  geometry.setAttribute('aRnd', new THREE.InstancedBufferAttribute(new Float32Array(rnd), 3))
  geometry.instanceCount = off.length / 2

  const material = new THREE.ShaderMaterial({
    transparent: true,
    uniforms: { uDir: cut.uDir, uT: { value: 0 }, uReach: { value: 1 },
      uDeep: { value: new THREE.Color(deep) }, uMain: { value: new THREE.Color(main) }, uPale: { value: new THREE.Color(pale) } },
    vertexShader: /* glsl */ `
      attribute vec2 aOff;
      attribute vec3 aRnd;
      uniform vec2 uDir;
      uniform float uT, uReach;
      varying vec3 vN;
      varying float vMix;
      void main() {
        float leave = (dot(aOff, uDir) / uReach * 0.5 + 0.5) * ${SWEEP.toFixed(3)} + (aRnd.x - 0.5) * 0.06;
        float k = clamp((uT - leave) / (${BIT_LIFE.toFixed(3)} * (0.65 + 0.35 * aRnd.y)), 0.0, 1.0);
        // Against the direction of travel: a slow start, then streaming away.
        float go = k * k * (1.6 + 1.9 * aRnd.z);
        vec2 side = vec2(-uDir.y, uDir.x);
        vec2 p = aOff - uDir * go + side * (aRnd.x - 0.5) * k * 0.7;
        float y = (aRnd.y - 0.35) * k * 0.7 + 0.05 * sin(k * 9.0 + aRnd.x * 6.283);
        float size = 0.056 * (0.65 + 0.6 * aRnd.x) * smoothstep(0.0, 0.05, k) * (1.0 - smoothstep(0.55, 1.0, k));
        vN = normal;
        vMix = aRnd.z;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(vec3(p.x, y, p.y) + position * size, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uDeep, uMain, uPale;
      varying vec3 vN;
      varying float vMix;
      void main() {
        vec3 c = mix(uDeep, uMain, vMix);
        c = mix(c, uPale, step(0.74, vMix));
        c *= 0.72 + 0.35 * vN.y + 0.12 * vN.z;
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }
    `,
  })
  return { geometry, material }
}
