// The intermediate drawing stores paper brightness, a surface ID and depth.
// Only the drawing pass uses this encoding. The final image is monochrome.
export const vertex = /* glsl */ `
  uniform float heightScale;
  #ifndef TERRAIN
    attribute float faceId;
    attribute float baseY;
  #endif
  varying float id;
  varying vec3 world;
  varying float distanceToEye;
  void main() {
    world = position;
    #ifdef TERRAIN
      world.y *= heightScale;
    #else
      id = faceId;
      world.y += baseY * (heightScale - 1.);
    #endif
    vec4 p = modelViewMatrix * vec4(world, 1.);
    distanceToEye = -p.z;
    gl_Position = projectionMatrix * p;
  }
`

export const solidFragment = /* glsl */ `
  uniform vec2 center;
  uniform float drawRadius;
  varying vec3 world;
  varying float distanceToEye;
  varying float id;
  void main() {
    float rangeM = distance(world.xz, center);
    if (rangeM >= 1.5 * drawRadius) discard;
    float visibility = 1. - smoothstep(drawRadius, 1.5 * drawRadius, rangeM);
    gl_FragColor = vec4(1., id / 255., sqrt(distanceToEye / 9000.), visibility);
  }
`

export const terrainFragment = /* glsl */ `
  uniform sampler2D banks;
  uniform vec4 bounds;
  uniform float samplesPerPixel;
  uniform vec2 center;
  uniform float drawRadius;
  varying vec3 world;
  varying float distanceToEye;
  float gradient(float v) {
    return max(0.0001, length(vec2(dFdx(v), dFdy(v))));
  }
  void main() {
    vec2 uv = (world.xz - bounds.xy) / bounds.zw;
    vec2 sdf = (texture2D(banks, uv).rg * 255. - 128.) / 6.;
    if (any(lessThan(uv, vec2(0.))) || any(greaterThan(uv, vec2(1.)))) sdf = vec2(-22.);

    // One-pixel isolines only on the ground. Fade out below the sampling limit.
    float spacing = 5.;
    float slope = gradient(world.y) * samplesPerPixel;
    float d = abs(fract(world.y / spacing) - 0.5) * spacing / slope;
    float contour = (1. - smoothstep(0., 1., d)) * (1. - smoothstep(1.25, 4., slope));
    float paper = 1. - 0.27 * contour;
    // Signed distances let streets follow the exact terrain without z-fighting.
    vec2 stepUV = 1.5 / bounds.zw;
    vec2 normal = vec2(
      texture2D(banks, uv + vec2(stepUV.x, 0.)).g - texture2D(banks, uv - vec2(stepUV.x, 0.)).g,
      texture2D(banks, uv + vec2(0., stepUV.y)).g - texture2D(banks, uv - vec2(0., stepUV.y)).g
    ) * (255. / 18.);
    float width = length(vec2(dot(normal, dFdx(world.xz)), dot(normal, dFdy(world.xz))));
    float aa = clamp(width * .55, .05, 2.);
    float stroke = min(.5 * width * samplesPerPixel, 1.45);
    paper = mix(paper, 1., smoothstep(-aa, aa, sdf.y));
    paper *= smoothstep(stroke - aa, stroke + aa, abs(sdf.y));
    bool river = sdf.x > 0.;
    float rangeM = distance(world.xz, center);
    if (rangeM >= 1.5 * drawRadius) discard;
    float visibility = 1. - smoothstep(drawRadius, 1.5 * drawRadius, rangeM);
    gl_FragColor = vec4(river ? 1. : paper, (river ? 2. : 1.) / 255., sqrt(distanceToEye / 9000.), visibility);
  }
`

export const screenVertex = /* glsl */ `
  varying vec2 coord;
  void main() {
    coord = uv;
    gl_Position = vec4(position.xy, 0., 1.);
  }
`

export const inkFragment = /* glsl */ `
  uniform sampler2D drawing;
  uniform vec2 pixel;
  uniform float samplesPerPixel;
  varying vec2 coord;
  void main() {
    vec4 surface = texture2D(drawing, coord);
    // The white background has no model coverage. Fade the ink as well as the paper.
    float visibility = surface.g == 1. ? 0. : surface.a;
    // Measure coverage in supersampled texels. Sampling at least one full
    // texel away keeps even fractional widths from losing thin edges.
    float ink = 0.;
    for (int i = 0; i < 8; i++) {
      float a = float(i) * .78539816;
      vec2 dir = vec2(cos(a), sin(a));
      vec4 other = texture2D(drawing, coord + dir * pixel);
      float coverage = max(visibility, other.g == 1. ? 0. : other.a);
      float different = step(0.5 / 255., abs(surface.g - other.g));
      float ridge = smoothstep(0.024, 0.045, abs(surface.b - other.b));
      ink = max(ink, coverage * max(different, ridge));
    }
    float light = mix(1., surface.r, visibility) * (1. - ink * .5 * samplesPerPixel);
    // Keep a water mask so even a particle at the bridge edge is clipped.
    gl_FragColor = vec4(light, abs(surface.g * 255. - 2.) < 0.5 ? light : 0., 0., 1.);
  }
`

// Only reveal the model inside the expanding front. Leave a light wash
// behind the journey copy so the hills never compete with the text.
export const pulseFragment = /* glsl */ `
  uniform vec4 pulse;
  uniform vec2 resolution;
  uniform float ratio;
  float front() {
    vec2 p = vec2(gl_FragCoord.x, resolution.y - gl_FragCoord.y) / ratio;
    return distance(p, pulse.xy) - pulse.z;
  }
`

export const paperFragment = /* glsl */ `
  ${pulseFragment}
  uniform sampler2D paper;
  varying vec2 coord;
  void main() {
    if (pulse.w <= 0.) discard;
    float d = front();
    float wash = smoothstep(.44, .85, coord.y) * .83;
    float value = mix(texture2D(paper, coord).r, 1., wash);
    float ring = 1. - smoothstep(.55, 2., abs(d));
    vec3 color = mix(vec3(value), vec3(.85, .47, .34), ring);
    gl_FragColor = vec4(color, pulse.w * (1. - smoothstep(-24., 24., d)));
  }
`
