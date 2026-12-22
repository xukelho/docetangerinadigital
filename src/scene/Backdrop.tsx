import { useMemo } from 'react'
import * as THREE from 'three'
import { PALETTE } from './palette'

/** An empty, softly lit space behind the platforms. */
export function Backdrop() {
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        depthTest: false,
        depthWrite: false,
        uniforms: {
          uInner: { value: new THREE.Color(PALETTE.haze) },
          uOuter: { value: new THREE.Color(PALETTE.cloudMid) },
        },
        vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy * 2.0, 0.0, 1.0); }`,
        fragmentShader: /* glsl */ `
          uniform vec3 uInner, uOuter;
          varying vec2 vUv;
          void main() {
            float d = length((vUv - vec2(0.45, 0.6)) * vec2(1.0, 1.1));
            gl_FragColor = vec4(mix(uInner, uOuter, smoothstep(0.1, 0.95, d)), 1.0);
            #include <colorspace_fragment>
            // A trace of noise keeps the gradient from banding.
            gl_FragColor.rgb += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
          }
        `,
      }),
    [],
  )
  return (
    <mesh material={material} frustumCulled={false} renderOrder={-1} raycast={() => null}>
      <planeGeometry />
    </mesh>
  )
}
