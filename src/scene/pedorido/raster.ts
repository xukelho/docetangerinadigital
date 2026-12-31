import type { BufferGeometry, PerspectiveCamera } from 'three'
import survey from './map.json'
import { visibilityAt, type Settings } from './settings'
import { center, douroOrigin } from './view'

export type Lens = Pick<PerspectiveCamera, 'near' | 'projectionMatrix' | 'matrixWorld' | 'matrixWorldInverse'>

/** Software fallback for browsers without WebGL. Rasterize the same triangles
 * and use inverse depth to reconstruct map coordinates for each visible pixel.
 * Only view changes require a raster pass. The water stays transparent. */
export function rasterizer(width: number, height: number, banks: Uint8ClampedArray) {
  const size = width * height
  const ranges = new Uint16Array(size)
  const depth = new Float32Array(size)
  const surface = new Uint8Array(size)
  const visibility = new Uint8ClampedArray(size)
  const elevation = new Float32Array(size)
  const [left, top, stride, rows] = survey.mask
  const road = 254
  let projected = new Float32Array(0)

  function mesh(g: BufferGeometry, count: number, camera: Lens, f: number, values: Settings) {
    const xyz = g.attributes.position.array
    const base = g.attributes.baseY?.array
    const ids = g.attributes.faceId?.array
    const index = g.index?.array
    const m = camera.matrixWorldInverse.elements
    const limit = 1 / camera.near
    if (projected.length < xyz.length) projected = new Float32Array(xyz.length)
    const p = projected
    const end = index ? xyz.length : count * 3
    const extent = (1.5 * values.drawRadiusM + 32) ** 2

    for (let i = 0; i < end; i += 3) {
      const x = xyz[i], z = xyz[i + 2]
      const y = xyz[i + 1] + (base ? base[i / 3] : xyz[i + 1]) * (values.heightScale - 1)
      const d = -(m[2] * x + m[6] * y + m[10] * z + m[14])
      if (d <= 0 || (index && (x - center.x) ** 2 + (z - center.y) ** 2 > extent)) {
        p[i + 2] = 0
        continue
      }
      p[i] = width * .5 - .5 + f * (m[0] * x + m[4] * y + m[8] * z + m[12]) / d
      p[i + 1] = height * .5 - .5 - f * (m[1] * x + m[5] * y + m[9] * z + m[13]) / d
      p[i + 2] = 1 / d
    }

    for (let i = 0; i < count; i += 3) {
      const a = 3 * (index ? index[i] : i)
      const b = index ? 3 * index[i + 1] : a + 3
      const c = index ? 3 * index[i + 2] : a + 6
      const za = p[a + 2], zb = p[b + 2], zc = p[c + 2]
      if (!za || !zb || !zc) continue
      const ax = p[a], ay = p[a + 1], bx = p[b], by = p[b + 1], cx = p[c], cy = p[c + 1]
      const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx)))
      const x1 = Math.min(width - 1, Math.floor(Math.max(ax, bx, cx)))
      if (x1 < x0) continue
      const y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy)))
      const y1 = Math.min(height - 1, Math.floor(Math.max(ay, by, cy)))
      if (y1 < y0) continue

      const det = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)
      if (!det) continue
      const ux = (cy - ay) / det, uy = (ax - cx) / det
      const vx = (ay - by) / det, vy = (bx - ax) / det
      const id = ids ? ids[i] : 1
      for (let y = y0; y <= y1; y++) {
        let u = (x0 - ax) * ux + (y - ay) * uy
        let v = (x0 - ax) * vx + (y - ay) * vy
        for (let j = y * width + x0, last = y * width + x1; j <= last; j++, u += ux, v += vx) {
          if (u < -1e-6 || v < -1e-6 || u + v > 1.000001) continue
          const q = za + u * (zb - za) + v * (zc - za)
          if (q > depth[j] && q <= limit) {
            depth[j] = q
            surface[j] = id
          }
        }
      }
    }
  }

  function classify(camera: Lens, f: number, radius: number) {
    const m = camera.matrixWorld.elements
    const radius2 = (1.5 * radius) ** 2
    for (let y = 0, i = 0; y < height; y++) {
      const v = (height * .5 - y - .5) / f
      for (let x = 0; x < width; x++, i++) {
        if (!surface[i]) continue
        const u = (x + .5 - width * .5) / f
        const d = 1 / depth[i]
        const east = m[12] + d * (u * m[0] + v * m[4] - m[8])
        const south = m[14] + d * (u * m[2] + v * m[6] - m[10])
        const r2 = (east - center.x) ** 2 + (south - center.y) ** 2
        if (r2 >= radius2) {
          surface[i] = 0
          continue
        }
        visibility[i] = r2 <= radius * radius ? 255 : 255 * visibilityAt(Math.sqrt(r2), radius)
        const altitude = m[13] + d * (u * m[1] + v * m[5] - m[9])
        ranges[i] = Math.round(10 * Math.sqrt((east - douroOrigin.x) ** 2 + (altitude - douroOrigin.y) ** 2 + (south - douroOrigin.z) ** 2))
        if (surface[i] !== 1) continue
        depth[i] = Math.sqrt(d)
        elevation[i] = altitude
        const s = east - left - .5, t = south - top - .5
        if (s < 0 || t < 0 || s >= stride - 1 || t >= rows - 1) continue
        const a = s | 0, b = t | 0, dx = s - a, dy = t - b
        const j = (a + b * stride) * 4, k = j + stride * 4
        for (let channel = 0; channel < 2; channel++) {
          const r = j + channel, l = k + channel
          const near = banks[r] + (banks[r + 4] - banks[r]) * dx
          const far = banks[l] + (banks[l + 4] - banks[l]) * dx
          if (near + (far - near) * dy > 128) {
            surface[i] = channel === 0 ? 2 : road
            break
          }
        }
      }
    }
  }

  function ink(out: Uint8ClampedArray, scale: number) {
    for (let i = 0; i < size; i++) {
      const id = surface[i]
      const right = i % width + 1 < width ? i + 1 : i
      const below = i + width < size ? i + width : i
      const edge = id !== surface[right] || id !== surface[below] ||
        (id === 1 && (Math.abs(depth[i] - depth[right]) > 3 || Math.abs(depth[i] - depth[below]) > 3))
      let light = 255
      if (edge) light = 0
      else if (id === 1) {
        const h = elevation[i]
        const slope = Math.sqrt((elevation[right] - h) ** 2 + (elevation[below] - h) ** 2) * scale
        if (slope > 0 && slope < 4) {
          const contour = Math.max(0, 1 - Math.abs(h % 5 - 2.5) / slope)
          light -= 69 * contour * Math.min(1, (4 - slope) / 2.75)
        }
      }
      out[i * 4] = out[i * 4 + 1] = out[i * 4 + 2] = light
      out[i * 4 + 3] = id === 2 && !edge ? 0 : 255
    }
    // A one-pixel stroke at 2× resolution straddles both sides of each edge.
    if (scale > 1) {
      for (let i = size - 1; i >= 0; i--) {
        if (out[i * 4] !== 0) continue
        for (const j of [i + 1, i + width]) {
          if (j >= size || surface[j] === surface[i]) continue
          out[j * 4] = out[j * 4 + 1] = out[j * 4 + 2] = 255 * (2 - scale)
          out[j * 4 + 3] = 255
        }
      }
    }
  }

  return (camera: Lens, terrain: BufferGeometry, blocks: BufferGeometry, values: Settings,
    frame: ImageData, scale: number) => {
    ranges.fill(65535)
    depth.fill(0)
    surface.fill(0)
    visibility.fill(0)
    const f = camera.projectionMatrix.elements[5] * height * .5
    mesh(terrain, terrain.index!.count, camera, f, values)
    mesh(blocks, blocks.drawRange.count, camera, f, values)
    classify(camera, f, values.drawRadiusM)
    const out = frame.data
    ink(out, scale)
    // Composite after outlining so the outer boundary leaves no black ring.
    for (let i = 0; i < size; i++) {
      const j = i * 4
      if (visibility[i] === 255 || out[j] === 255) continue
      const alpha = Math.max(visibility[i], visibility[i + 1] ?? 0, visibility[i + width] ?? 0)
      out[j] = out[j + 1] = out[j + 2] = 255 - (255 - out[j]) * alpha / 255
    }
    // Encode the material alongside the original ink brightness for live recolouring.
    for (let i = 0; i < size; i++) out[4 * i + 1] = surface[i] > 2 && surface[i] !== road ? 1 : 0
    return ranges
  }
}
