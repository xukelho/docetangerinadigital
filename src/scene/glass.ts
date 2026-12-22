import * as THREE from 'three'
import { SLAB_RADIUS, SLAB_SIZE, sim } from './sim'
import { tileCutChunk, type TileCut } from './tileCut'

/**
 * Starts as a flat, opaque surface. `uPolish` (0 to 1) turns it reflective from
 * the centre outwards. Polished, it is a pane of glass for the top of a platform: a pale, nearly opaque tint, a soft sheen that
 * shifts with the camera, and a true mirror image of the object's light.
 */
export type GlassTone = { flat: string; body: string; light: string; alpha: number }

const srgb = (hex: string) => ({ value: new THREE.Color(hex).convertLinearToSRGB() })

export const glassMaterial = (cut: TileCut, tone: GlassTone) =>
  new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      ...cut,
      uTint: { value: new THREE.Color() },
      uOpacity: { value: 0 },
      uGem: { value: sim.gemPos },
      uGlow: { value: 0 },
      uPolish: { value: 0 },
      uFlat: srgb(tone.flat), // before the object lands
      uBody: srgb(tone.body), // the glass itself, after
      uLight: srgb(tone.light), // the object's light on it
      uAlpha: { value: tone.alpha },
    },
    vertexShader: /* glsl */ `
      varying vec2 vP;
      varying vec3 vW;
      void main() {
        vP = position.xy;
        vec4 w = modelMatrix * vec4(position, 1.0);
        vW = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uTint, uGem, uFlat, uBody, uLight;
      uniform float uOpacity, uGlow, uPolish, uAlpha;
      varying vec2 vP;
      varying vec3 vW;
      ${tileCutChunk}
      void main() {
        float ahead = tileAhead(vec2(vP.x, -vP.y));
        if (ahead < 0.0) discard;
        // Rounded square, negative inside.
        vec2 q = abs(vP) - ${(SLAB_SIZE / 2 - SLAB_RADIUS).toFixed(4)};
        float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - ${SLAB_RADIUS.toFixed(4)};
        float inside = clamp(0.5 - d / max(fwidth(d), 1e-5), 0.0, 1.0);
        if (inside <= 0.0) discard;

        vec3 v = normalize(vW - cameraPosition);
        vec3 r = reflect(v, vec3(0.0, 1.0, 0.0));

        // Glass is clearest in the middle and gathers colour at its rim.
        float rim = exp(d * 5.0);
        vec3 col = mix(uBody, uTint, 0.10 + 0.32 * rim);
        float a = uAlpha + 0.12 * rim;

        // Two broad streaks of reflected sky.
        float s = vP.x * 0.8 - vP.y * 0.6 + r.x * 1.6;
        float sheen = smoothstep(0.30, 0.0, abs(s + 0.30)) + 0.55 * smoothstep(0.12, 0.0, abs(s - 0.22));
        col = mix(col, vec3(1.0), sheen * 0.55);
        a += sheen * 0.20;

        // The object's light: mirrored in the surface, and spilling onto it.
        vec3 to = uGem - vW;
        float miss = length(to - r * max(dot(to, r), 0.0));
        float mirror = exp(-miss * miss * 60.0) + 0.35 * exp(-miss * miss * 9.0);
        float spill = exp(-dot(to, to) * 1.5) * 0.5;
        float light = clamp((mirror * 0.75 + spill) * uGlow, 0.0, 1.0);
        col = mix(col, uLight, light * 0.75);
        a = mix(a, 0.96, light);

        // Not visited yet: one flat colour, no reflections, nothing showing through.
        float front = uPolish * 2.0;
        float polish = 1.0 - smoothstep(front - 0.45, front, length(vP));
        float edge = smoothstep(front - 0.5, front - 0.2, length(vP)) * polish * (1.0 - uPolish);
        col = mix(uFlat, col, polish);
        col = mix(col, vec3(0.85, 1.0, 1.0), edge);
        a = mix(1.0, min(a, 0.97), polish);

        // The scan line.
        col = mix(col, vec3(0.75, 1.0, 1.0), exp(-ahead * 9.0));

        gl_FragColor = vec4(col, a * inside * uOpacity);
      }
    `,
  })

/** The cut edge of the glass, a deeper shade of the same tint. Only its near side is drawn. */
export const glassSideMaterial = (uniforms: THREE.ShaderMaterial['uniforms']) =>
  new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
    uniforms,
    vertexShader: `varying vec2 vTile; void main() { vTile = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uTint;
      uniform float uOpacity;
      varying vec2 vTile;
      ${tileCutChunk}
      void main() { if (tileAhead(vTile) < 0.0) discard; gl_FragColor = vec4(mix(vec3(0.80, 0.90, 0.94), uTint, 0.5), 0.95 * uOpacity); }
    `,
  })
