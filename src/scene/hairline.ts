import * as THREE from 'three'
import { tileCut, tileCutChunk, type TileCut } from './tileCut'

/** Line width in CSS pixels, for the object, platforms and connectors alike. */
export const LINE_WIDTH = 1

/** Updated once per frame by the camera rig. */
export const viewUniforms = {
  uRes: { value: new THREE.Vector2(1, 1) },
  uLinePx: { value: 1 },
}

/** Camera-facing strips: the same width on screen at any distance. */
export const hairlineChunk = /* glsl */ `
  attribute vec3 aA;
  attribute vec3 aB;
  uniform vec2 uRes;
  uniform float uLinePx;
  varying float vSide;
  varying vec2 vTile;
  vec4 hairline(vec3 from, vec3 to) {
    vTile = mix(from, to, position.x).xz;
    mat4 m = projectionMatrix * viewMatrix * modelMatrix;
    vec4 a = m * vec4(from, 1.0);
    vec4 b = m * vec4(to, 1.0);
    vec2 dir = normalize((b.xy / b.w - a.xy / a.w) * uRes + 1e-5);
    vec4 p = mix(a, b, position.x);
    vSide = position.y * (uLinePx * 0.5 + 1.0); // room for a soft edge
    p.xy += vec2(-dir.y, dir.x) * vSide * 2.0 / uRes * p.w;
    return p;
  }
  vec4 hairline() { return hairline(aA, aB); }
`
export const hairlineAlphaChunk = /* glsl */ `
  uniform float uLinePx;
  varying float vSide;
  float hairlineAlpha() { return clamp(uLinePx * 0.5 + 0.5 - abs(vSide), 0.0, 1.0); }
`

export type Segment = [THREE.Vector3, THREE.Vector3]

export function hairlineGeometry(segments: Segment[]) {
  const strip = new THREE.PlaneGeometry(1, 2).translate(0.5, 0, 0)
  const g = new THREE.InstancedBufferGeometry()
  g.index = strip.index
  g.setAttribute('position', strip.getAttribute('position'))
  const pack = (i: 0 | 1) =>
    new THREE.InstancedBufferAttribute(new Float32Array(segments.flatMap((s) => s[i].toArray())), 3)
  g.setAttribute('aA', pack(0))
  g.setAttribute('aB', pack(1))
  g.instanceCount = segments.length
  return g
}

/** Pass a platform's `cut` to have its lines digitize with it. */
export const hairlineMaterial = (color: string, cut: TileCut = tileCut()) =>
  new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: { ...viewUniforms, ...cut, uColor: { value: new THREE.Color(color) }, uOpacity: { value: 1 } },
    vertexShader: `${hairlineChunk}\nvoid main() { gl_Position = hairline(); }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vTile;
      ${hairlineAlphaChunk}
      ${tileCutChunk}
      void main() {
        if (tileAhead(vTile) < 0.0) discard;
        gl_FragColor = vec4(uColor, uOpacity * hairlineAlpha());
        #include <colorspace_fragment>
      }
    `,
  })

/**
 * Lines on a solid shape, with hidden ones removed. An edge shows if a face it
 * borders looks at the camera; an upright shows only on the silhouette, where
 * one neighbour looks at the camera and the other looks away.
 */
export function solidEdgeGeometry(e: { segments: Segment[]; n1: THREE.Vector3[]; n2: THREE.Vector3[] }) {
  const g = hairlineGeometry(e.segments)
  const pack = (v: THREE.Vector3[]) =>
    new THREE.InstancedBufferAttribute(new Float32Array(v.flatMap((n) => n.toArray())), 3)
  g.setAttribute('aN1', pack(e.n1))
  g.setAttribute('aN2', pack(e.n2))
  return g
}

/** Shares colour and opacity with `base`. */
export function solidEdgeMaterial(base: THREE.ShaderMaterial) {
  const m = base.clone()
  m.uniforms = base.uniforms
  m.vertexShader = /* glsl */ `
    attribute vec3 aN1;
    attribute vec3 aN2;
    ${hairlineChunk}
    void main() {
      vec3 toCamera = cameraPosition - (modelMatrix * vec4((aA + aB) * 0.5, 1.0)).xyz;
      bool f1 = dot(mat3(modelMatrix) * aN1, toCamera) > 0.0;
      bool f2 = dot(mat3(modelMatrix) * aN2, toCamera) > 0.0;
      bool upright = abs(aA.y - aB.y) > 1e-5;
      bool shown = upright ? f1 != f2 : f1;
      gl_Position = shown ? hairline() : vec4(2.0, 2.0, 2.0, 1.0);
    }
  `
  return m
}
