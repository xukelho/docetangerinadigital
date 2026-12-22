import { useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { PALETTE } from './palette'
import { TIMING, sim, span } from './sim'

/** The clouded, out-of-focus layer that hides the board until the click. */
export function Fog() {
  const mesh = useRef<THREE.Mesh>(null!)
  const { size } = useThree()
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthTest: false,
        depthWrite: false,
        uniforms: { uTime: { value: 0 }, uClear: { value: 0 }, uAspect: { value: 1 }, uDrift: { value: new THREE.Vector2() },
          uDeep: { value: new THREE.Color(PALETTE.cloudDeep) },
          uMid: { value: new THREE.Color(PALETTE.cloudMid) },
          uLight: { value: new THREE.Color(PALETTE.cloudLight) },
          uShape: { value: new THREE.Color(PALETTE.shapeDark) },
        },
        vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy * 2.0, 0.0, 1.0); }`,
        fragmentShader: /* glsl */ `
          uniform float uTime, uClear, uAspect;
          uniform vec2 uDrift;
          uniform vec3 uDeep, uMid, uLight, uShape;
          varying vec2 vUv;
          // Integer hash: float hashes crack along cell borders on some GPUs.
          float h(vec2 p){
            uvec2 q = uvec2(ivec2(floor(p * 10.0 + 0.5))) * uvec2(1597334673u, 3812015801u);
            uint n = (q.x ^ q.y) * 1597334673u;
            n ^= n >> 15; n *= 2246822519u; n ^= n >> 13;
            return float(n >> 8) / 16777215.0;
          }
          float noise(vec2 p){
            vec2 i = floor(p), f = fract(p); f = f*f*f*(f*(f*6.0-15.0)+10.0);
            return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y);
          }
          float fbm(vec2 p){ float s=0.0, a=0.5; for(int i=0;i<3;i++){ s+=a*noise(p); p=mat2(1.6,1.2,-1.2,1.6)*p; a*=0.42; } return s; }
          float square(vec2 p, float r, float blur){
            vec2 q = abs(p) - r * 0.7;
            float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r * 0.3;
            return 1.0 - smoothstep(-blur, blur, d);
          }
          void main() {
            vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0);
            vec2 c = p * 1.5 + uDrift * 0.15;
            vec2 w = vec2(fbm(c + uTime * 0.035), fbm(c + 7.3 - uTime * 0.028));
            float f = fbm(c + w * 1.1 + vec2(uTime * 0.02, 0.0));
            vec3 col = mix(uDeep, uMid, smoothstep(0.25, 0.6, f));
            col = mix(col, uLight, smoothstep(0.45, 0.85, f + w.x * 0.18));

            // The board, far out of focus.
            for (int i = 0; i < 7; i++) {
              float fi = float(i);
              float depth = 0.5 + 0.5 * h(vec2(fi, 3.1));
              vec2 o = vec2(h(vec2(fi, 1.7)) - 0.5, h(vec2(fi, 9.2)) - 0.5) * vec2(uAspect * 1.15, 1.1);
              o += vec2(sin(uTime * 0.11 + fi * 2.1), cos(uTime * 0.09 + fi * 1.3)) * 0.05 + uDrift * depth * 0.06;
              float s = square(p - o, 0.07 + 0.11 * depth, 0.045 + 0.05 * (1.0 - depth));
              col = mix(col, mix(uLight, uShape, step(0.55, h(vec2(fi, 5.5)))), s * 0.34);
            }

            // Clears from bottom to top, in step with the scan line.
            float edge = vUv.y * 0.62 + f * 0.38;
            float a = smoothstep(0.0, 0.32, edge - uClear * 1.35 + 0.32);
            gl_FragColor = vec4(col, a);
            #include <colorspace_fragment>
          }
        `,
      }),
    [],
  )
  useFrame(({ pointer }, dt) => {
    const u = material.uniforms
    u.uTime.value = sim.time
    u.uAspect.value = size.width / size.height
    u.uClear.value = sim.phase === 'idle' ? 0 : span(TIMING.fogStart, TIMING.fogEnd, sim.t)
    u.uDrift.value.lerp(pointer, 1 - Math.exp(-dt * 2))
    mesh.current.visible = u.uClear.value < 1
  })
  return (
    <mesh ref={mesh} material={material} frustumCulled={false} renderOrder={5}>
      <planeGeometry />
    </mesh>
  )
}
