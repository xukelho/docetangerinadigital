import type { BufferGeometry } from 'three'
import survey from './map.json'

// An optional fourth coordinate anchors each vertex to its own terrain height.
export type Point = [number, number, number, number?]
export type Surface = (level: number, ...points: Point[]) => void
type Local = (x: number, z: number, y: number) => Point

function box(face: Surface, p: Local, x: number, z: number, w: number, d: number, low: number, high: number) {
  const ring = (y: number) => [
    p(x - w/2, z - d/2, y), p(x + w/2, z - d/2, y),
    p(x + w/2, z + d/2, y), p(x - w/2, z + d/2, y),
  ]
  const bottom = ring(low), top = ring(high)
  face(4, ...top)
  top.forEach((v, i) => {
    const j = (i + 1) % 4
    face(4, v, top[j], bottom[j], bottom[i])
  })
  return top
}

function cross(face: Surface, p: Local, x: number, z: number, y: number) {
  box(face, p, x, z, .24, .24, y, y + 2.4)
  box(face, p, x, z, 1.65, .25, y + 1.35, y + 1.59)
}

// Local axes follow the mapped long wall of Santa Eulália and the adjacent
// square tower. The upper storeys and openings are stylised reconstructions.
export function church(face: Surface, tower: boolean, top: number) {
  const p: Local = (x, z, y) => [x * .969 + z * .247, top + y, z * .969 - x * .247]
  if (tower) {
    const x = 11.6, z = -8.45
    box(face, p, x, z, 5.7, 5.7, -.3, 10.5)
    for (const y of [3.8, 10.5]) box(face, p, x, z, 6.4, 6.4, y, y + .45)
    // Round-headed bell openings on each face.
    for (let side = 0; side < 4; side++) {
      const a = side * Math.PI / 2
      const arch = (s: number, h: number) =>
        p(x + 2.9 * Math.cos(a) - s * Math.sin(a), z + 2.9 * Math.sin(a) + s * Math.cos(a), h)
      const curve = Array.from({ length: 9 }, (_, i) =>
        arch(1.35 * Math.cos(i * Math.PI / 8), 8 + 1.35 * Math.sin(i * Math.PI / 8)))
      face(4, arch(-1.35, 5.25), arch(1.35, 5.25), ...curve)
    }
    const eaves = box(face, p, x, z, 5.6, 5.6, 10.95, 11.65)
    eaves.forEach((v, i) => face(4, v, eaves[(i + 1) % 4], p(x, z, 16.25)))
    cross(face, p, x, z, 16.2)
    return
  }

  const west = -13, east = 15.6
  const ridgeA = p(west, 0, 5), ridgeB = p(east, 0, 5)
  for (const sign of [-1, 1]) {
    const z = sign * 7.9
    face(4, p(west, z, .15), p(east, z, .15), ridgeB, ridgeA)
    for (const t of [-9, -4, 1, 6]) {
      box(face, p, t, sign * 7.55, .7, .85, -7, .1)
      box(face, p, t + 2.4, sign * 7.59, 1.35, .28, -4.5, -1.4)
    }
  }
  for (const x of [west, east]) face(4, p(x, -7.9, .15), p(x, 7.9, .15), p(x, 0, 5))
  box(face, p, east, 0, .75, 3.3, -8, -2.6)
  box(face, p, east, 0, 1.25, 4.1, -2.6, -2.1)
  const oculus = Array.from({ length: 12 }, (_, i) =>
    p(east + .1, 1.1 * Math.cos(i * Math.PI / 6), 1.8 + 1.1 * Math.sin(i * Math.PI / 6)))
  face(4, ...oculus)
  for (let i = 0; i < 4; i++) box(face, p, east + .6 + i * .6, 0, .6, 5.2, -9, -6.5 - i * .23)
  cross(face, p, east, 0, 5)
}

export function beach(face: Surface, ground: BufferGeometry) {
  const { x, z } = survey
  const heights = ground.attributes.position
  // The central grid uses 6 m cells. Interpolate on the same triangle diagonal
  // as the terrain so the shoreline paths rise with the actual beach.
  function height(east: number, south: number) {
    const i = x.findIndex(n => n > east) - 1, j = z.findIndex(n => n > south) - 1
    const u = (east - x[i]) / (x[i+1] - x[i]), v = (south - z[j]) / (z[j+1] - z[j])
    const a = j * x.length + i
    return heights.getY(a) * (1 - Math.max(u, v)) + heights.getY(a + x.length + 1) * Math.min(u, v)
      + heights.getY(a + (u > v ? 1 : x.length)) * Math.abs(u - v)
  }
  function pathPoint(x: number, z: number): Point {
    const h = height(x, z)
    return [x, h + .23, z, h]
  }
  function walk(x: number, z: number, endX: number, endZ: number, width: number) {
    const len = Math.hypot(endX - x, endZ - z), steps = Math.ceil(len / 5)
    const dx = (endX - x) / len, dz = (endZ - z) / len
    function edge(i: number, side: number) {
      return pathPoint(x + dx * len * i / steps - dz * side, z + dz * len * i / steps + dx * side)
    }
    for (let i = 0; i < steps; i++) {
      face(4, edge(i, -width/2), edge(i, width/2), edge(i+1, width/2), edge(i+1, -width/2))
    }
  }
  // Rua Entre Pontes and two short access walks towards the water.
  walk(250, -94.6, 310, -106.3, 2.5)
  walk(310, -106.3, 331.5, -87.8, 2.5)
  walk(288, -102, 283, -125, 2)
  walk(309, -106, 305, -131, 2)
  walk(310, -106, 327, -110, 2.5)

  // Two groups of open-sided sunshades on the mapped sand polygon.
  for (const [cx, cz] of [[266,-114],[274,-117],[292,-121],[300,-123],[313,-126],[321,-128],[330,-128],[339,-128]]) {
    const h = height(cx, cz)
    const p: Local = (x, z, y) => [cx + x, h + y, cz + z, h]
    box(face, p, 0, 0, .22, .22, -.45, 3)
    const rim = Array.from({ length: 8 }, (_, i) =>
      p(2.15 * Math.cos(i * Math.PI / 4), 2.15 * Math.sin(i * Math.PI / 4), 2.45))
    rim.forEach((v, i) => face(4, v, rim[(i+1) % 8], p(0, 0, 3.4)))
  }

  // Raised lookout with a short ladder facing the river.
  const stand: Local = (x, z, y) => [316 + x, 2.8 + y, -121 + z, 2.8]
  for (const x of [-.85, .85]) {
    for (const z of [-.7, .7]) box(face, stand, x, z, .15, .15, -1, 4.1)
  }
  box(face, stand, 0, 0, 2.1, 1.8, 2, 2.2)
  box(face, stand, 0, 0, 2.7, 2.4, 4.1, 4.3)
  for (let i = 1; i < 5; i++) box(face, stand, 0, .7, 1.7, .19, i * .45, i * .45 + .09)

  // A waterside terrace in front of the mapped Aqua Pura building.
  const terrace: Local = (x, z, y) => [333 + x * .968 + z * .25, 4.9 + y, -115 - x * .25 + z * .968, 4.9]
  box(face, terrace, 0, 0, 15, 5, -3, 0)
  for (const x of [-7, -3.5, 0, 3.5, 7]) box(face, terrace, x, -2, .2, .2, 0, 3.3)
  face(4, terrace(-7.6,-2.5,3.2), terrace(7.6,-2.5,3.2), terrace(7.6,2.5,4.4), terrace(-7.6,2.5,4.4))
}
