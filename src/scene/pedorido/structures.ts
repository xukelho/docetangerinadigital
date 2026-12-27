import { BufferGeometry, Float32BufferAttribute, ShapeUtils, Vector2 } from 'three'
import survey from './map.json'
import { center, deckOffset } from './view'

type Point = [number, number, number]
type Surface = (level: number, ...points: Point[]) => void
const at = (p: Vector2, height: number): Point => [p.x, height, p.y]

// Level 1 uses the mapped extrusions. The higher levels are architectural
// conventions inferred from each footprint, not surveyed façade features.
function house(face: Surface, ring: Vector2[], base: number, top: number) {
  const corner = ring[0]
  if (corner.distanceTo(center) > 800) return
  const clockwise = ShapeUtils.isClockWise(ring)
  if (ring.length === 4) {
    // Put the ridge along the longer axis of a roughly rectangular house.
    const [a, b, c, d] = corner.distanceTo(ring[1]) < corner.distanceTo(ring[3])
      ? ring : [ring[1], ring[2], ring[3], ring[0]]
    const l = a.distanceTo(d), w = a.distanceTo(b)
    if (w >= 4 && w < 22 && l < 36 && Math.abs(c.distanceTo(d) - w) < 2) {
      const start = a.clone().lerp(b, .5)
      const end = d.clone().lerp(c, .5)
      const rise = Math.min(3, w * .23)
      const u = at(start.clone().lerp(end, .15), top + rise)
      const v = at(end.clone().lerp(start, .15), top + rise)
      face(2, at(a, top), at(b, top), u)
      face(2, at(b, top), at(c, top), v, u)
      face(2, at(c, top), at(d, top), v)
      face(2, at(d, top), at(a, top), u, v)
    }
  }

  if (corner.distanceTo(center) > 500) return
  const floors = Math.max(1, Math.min(4, Math.floor((top - base) / 3)))
  const storey = (top - base) / floors
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length]
    const len = a.distanceTo(b)
    if (len < 5) continue
    const columns = Math.min(10, Math.floor(len / 3.8))
    const dx = (b.x - a.x) / len, dz = (b.y - a.y) / len
    function point(s: number, y: number, depth: number): Point {
      const offset = clockwise ? -depth : depth
      return [a.x + s * dx + offset * dz, y, a.y + s * dz - offset * dx]
    }
    for (let floor = 0; floor < floors; floor++) {
      for (let col = 0; col < columns; col++) {
        const s = len * (col + .5) / columns
        const door = floor === 0 && col === Math.floor(columns / 2)
        const y = base + floor * storey
        const low = door ? y - .35 : y + .95
        const high = y + Math.min(2.4, storey - .45)
        face(3, point(s - .68, low, .08), point(s + .68, low, .08),
          point(s + .68, high, .08), point(s - .68, high, .08))
        if (corner.distanceTo(center) < 335) {
          face(4, point(s - .8, high, .09), point(s + .8, high, .09),
            point(s + .8, high, .38), point(s - .8, high, .38))
        }
      }
    }
  }
}

function bridge(face: Surface, deck: typeof survey.decks[number]) {
  const { ends: [[x, z], [otherX, otherZ]], index, width } = deck
  const len = Math.hypot(otherX - x, otherZ - z)
  const dx = (otherX - x) / len, dz = (otherZ - z) / len
  const top = survey.blocks[index][1]
  function point(s: number, lateral: number, y: number): Point {
    return [x + dx * s - dz * lateral, top + y, z + dz * s + dx * lateral]
  }

  // Along-deck dimensions, lateral offsets and heights are all in metres.
  function beam(level: number, from: number, to: number, side: number, breadth: number, low: number, high: number) {
    const p = [[from, side - breadth / 2], [to, side - breadth / 2],
      [to, side + breadth / 2], [from, side + breadth / 2]]
    const top = p.map(([s, t]) => point(s, t, high))
    face(level, ...top)
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4
      face(level, top[i], top[j], point(p[j][0], p[j][1], low), point(p[i][0], p[i][1], low))
    }
  }

  for (const t of [.18, .4, .6, .82]) {
    beam(2, t * len - 2, t * len + 2, 0, width - .8, -3.1, -2.18)
  }
  for (const side of [-1, 1]) {
    const edge = side * (width / 2 - .45)
    beam(2, 0, len, edge, .6, 0, .18)
    beam(3, 0, len, edge, .15, 1.37, 1.53)
    const spans = Math.ceil(len / 6)
    for (let i = 0; i <= spans; i++) {
      const s = i * len / spans
      beam(3, s - .12, s + .12, edge, .24, .18, 1.4)
    }
    beam(4, 0, len, edge * .8, .5, -2.75, -2.19)
  }
  for (let s = 2; s + 3 < len; s += 7) {
    face(4, point(s, -.1, .035), point(s + 3, -.1, .035),
      point(s + 3, .1, .035), point(s, .1, .035))
  }
}

/** Batch by detail level. A draw-range change reveals the next set of faces
 * without rebuilding the mesh or changing the IDs of existing surfaces. */
export function architecture() {
  const layers = Array.from({ length: 4 }, () => ({
    positions: [] as number[], faces: [] as number[], bases: [] as number[],
  }))
  let id = 0, base = 0
  function triangle(level: number, a: Point, b: Point, c: Point, foundation?: number) {
    const layer = layers[level - 1]
    for (const p of [a, b, c]) {
      layer.positions.push(...p)
      layer.faces.push(3 + id % 251)
      layer.bases.push(foundation !== undefined && p[1] === foundation ? Math.max(0, foundation + 3) : base)
    }
  }
  function face(level: number, ...p: Point[]) {
    for (let i = 1; i < p.length - 1; i++) triangle(level, p[0], p[i], p[i + 1])
    id++
  }

  for (const [index, [bottom, top, ...footprint]] of survey.blocks.entries()) {
    const deck = survey.decks.find(d => d.index === index)
    const building = index < survey.bases.length
    if (building) base = survey.bases[index]
    else if (deck) base = top - deckOffset
    // Each deck is followed by its piers, which share the abutment elevation.
    const ring = []
    for (let i = 0; i < footprint.length; i += 2) ring.push(new Vector2(footprint[i], footprint[i + 1]))
    for (const [a, b, c] of ShapeUtils.triangulateShape(ring, [])) {
      triangle(1, at(ring[a], top), at(ring[b], top), at(ring[c], top))
    }
    id++
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length]
      const foot = deck ? undefined : bottom
      triangle(1, at(a, bottom), at(b, bottom), at(b, top), foot)
      triangle(1, at(a, bottom), at(b, top), at(a, top), foot)
      id++
    }
    if (building) house(face, ring, base, top)
    else if (deck) bridge(face, deck)
  }
  const ends: number[] = []
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(layers.flatMap(l => l.positions), 3))
  geometry.setAttribute('faceId', new Float32BufferAttribute(layers.flatMap(l => l.faces), 1))
  geometry.setAttribute('baseY', new Float32BufferAttribute(layers.flatMap(l => l.bases), 1))
  let count = 0
  for (const layer of layers) ends.push(count += layer.faces.length)
  return { geometry, ends }
}
