import { EDGES } from '../scene/frame'
import { GEM_RADIUS } from '../scene/sim'
import type { Figure, V3 } from './Wire'

/** The object from the road, scaled to a radius of 1. */
const GEM: [V3, V3][] = EDGES.map(([a, b]) => [
  a.clone().divideScalar(GEM_RADIUS).toArray() as V3,
  b.clone().divideScalar(GEM_RADIUS).toArray() as V3,
])

const TAU = Math.PI * 2
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
const times = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k]
const between = (a: V3, b: V3, k: number): V3 => add(times(a, 1 - k), times(b, k))
const ease = (t: number) => t * t * (3 - 2 * t)
const span = (a: number, b: number, v: number) => Math.max(0, Math.min(1, (v - a) / (b - a)))
/** 0 while together, 1 while apart: opens slowly, closes with a snap. */
const breathe = (t: number, every: number) => {
  const c = t % every
  return ease(span(0.8, 2.6, c)) * (1 - span(3.6, 4.1, c) ** 3)
}

/** The outline of a tile, lying flat. */
const tile = (half: number, y: number): V3[] => {
  const r = half * 0.4
  const c = half - r
  return [[1, 1], [-1, 1], [-1, -1], [1, -1]].flatMap(([sx, sz], q) =>
    Array.from({ length: 7 }, (_, i): V3 => {
      const a = ((q + i / 6) * Math.PI) / 2
      return [sx * c + Math.cos(a) * r, y, sz * c + Math.sin(a) * r]
    }),
  )
}

const orbit = (tilt: number, turn: number, r: number, a: number): V3 => {
  const x = Math.cos(a) * r
  const y = Math.sin(a) * r * Math.sin(tilt)
  const z = Math.sin(a) * r * Math.cos(tilt)
  return [x * Math.cos(turn) + z * Math.sin(turn), y, z * Math.cos(turn) - x * Math.sin(turn)]
}

/** Opening: the object, with three lights in orbit around it. */
export const world: Figure = (pen, t, [px, py]) => {
  pen.turn(t * 0.16 + px * 0.4, 0.3 + py * 0.2)
  GEM.forEach(([a, b]) => pen.line(times(a, 0.72), times(b, 0.72)))
  pen.light([0, 0, 0], 0.42 + 0.05 * Math.sin(t * 1.9))
  ;[[0.35, 0], [1.25, 1.1], [-0.8, 2.2]].forEach(([tilt, turn], k) => {
    pen.loop(Array.from({ length: 56 }, (_, i) => orbit(tilt, turn, 1.12, (i / 56) * TAU)), 0.34)
    pen.light(orbit(tilt, turn, 1.12, t * (0.5 + k * 0.13) + k * 2), 0.09)
  })
}

/** AI: twelve sources, and light that runs from each of them to the middle. */
const G = (1 + Math.sqrt(5)) / 2
const SOURCES: V3[] = [-1, 1].flatMap((a) =>
  [-G, G].flatMap((b): V3[] => [[0, a, b], [a, b, 0], [b, 0, a]]).map((p) => times(p, 1 / Math.hypot(1, G))),
)
export const mind: Figure = (pen, t, [px, py]) => {
  pen.turn(0.35 + t * 0.14 + px * 0.4, 0.25 + py * 0.2)
  SOURCES.forEach((p, i) => {
    pen.line(times(p, 0.14), times(p, 0.85))
    pen.ring(p, 0.15)
    const run = (t * 0.32 + i * 0.37) % 1
    pen.light(times(p, 1 - 0.9 * ease(run)), 0.1, Math.sin(run * Math.PI))
  })
  pen.light([0, 0, 0], 0.36 + 0.05 * Math.sin(t * 1.9))
}

/** Custom software: eight blocks that keep fitting themselves together. */
const CUBE: [V3, V3][] = [-1, 1].flatMap((a) =>
  [-1, 1].flatMap((b): [V3, V3][] => [
    [[-1, a, b], [1, a, b]],
    [[a, -1, b], [a, 1, b]],
    [[a, b, -1], [a, b, 1]],
  ]),
)
export const blocks: Figure = (pen, t, [px, py]) => {
  pen.turn(0.6 + t * 0.12 + px * 0.4, 0.45 + py * 0.2)
  for (let i = 0; i < 8; i++) {
    const at: V3 = [i & 1 ? 1 : -1, i & 2 ? 1 : -1, i & 4 ? 1 : -1]
    const apart = breathe(t + i * 0.09, 6)
    const middle = times(at, 0.335 + apart * 0.2)
    CUBE.forEach(([a, b]) => pen.line(add(middle, times(a, 0.31)), add(middle, times(b, 0.31)), 0.85))
  }
  pen.light([0, 0, 0], 0.34 + 0.05 * Math.sin(t * 1.9))
}

/** One object, four problems: typed twice, scattered, outgrown, or simply not right. */
export const trouble: Figure = (pen, t, [px, py]) => {
  pen.turn(t * 0.15 + px * 0.4, 0.3 + py * 0.2)
  const [twice, apart, tight, odd] = ['typing', 'answers', 'outgrown', 'other'].map((m) => pen.is(m))
  const size = 0.95 - 0.27 * twice - 0.2 * apart + tight * (0.02 + 0.07 * Math.sin(t * 1.6))
  const aside: V3 = [0.42 * twice, 0.16 * twice, 0]
  const twist = odd * 0.9 * Math.sin(t * 0.8)
  const bend = (p: V3): V3 => {
    const a = twist * p[1]
    return [p[0] * Math.cos(a) + p[2] * Math.sin(a), p[1], p[2] * Math.cos(a) - p[0] * Math.sin(a)]
  }
  GEM.forEach(([a, b], i) => {
    const out = times(between(a, b, 0.5), apart * (0.35 + 0.22 * Math.sin(i * 2.4 + t * 0.7)))
    const p = add(times(bend(a), size), out)
    const q = add(times(bend(b), size), out)
    pen.line(add(p, times(aside, -1)), add(q, times(aside, -1)))
    pen.line(add(p, aside), add(q, aside), twice)
    if (i % 2 === 0) pen.line(add(p, times(aside, -1)), add(p, aside), twice * 0.3)
  })
  CUBE.forEach(([a, b]) => pen.line(times(a, 0.62), times(b, 0.62), tight))
  const beat = 0.38 + 0.05 * Math.sin(t * 1.9)
  pen.light(times(aside, -1), beat)
  if (twice > 0.02) pen.light(aside, beat, twice)
}

/** Contact: the end of the road, in orange, with the last tile under it. */
export const arrival: Figure = (pen, t, [px, py]) => {
  const pitch = 0.5 + py * 0.08
  pen.turn(0.5 + px * 0.25, pitch)
  pen.loop(tile(0.95, -0.6))
  pen.loop(tile(0.95, -0.66), 0.5)
  for (const k of [0, 0.5]) {
    const go = (t * 0.22 + k) % 1
    pen.loop(tile(0.95 + 0.5 * go, -0.6), 0.34 * (1 - go))
  }
  pen.turn(t * 0.3 + px * 0.4, pitch)
  const apart = breathe(t, 6)
  const y = 0.45 + 0.04 * Math.sin(t * 1.3)
  GEM.forEach(([a, b], i) => {
    const out = add(times(between(a, b, 0.5), apart * (0.22 + 0.12 * Math.sin(i * 2.4))), [0, y, 0])
    pen.line(add(times(a, 0.62), out), add(times(b, 0.62), out))
  })
  pen.light([0, y, 0], 0.4 + 0.05 * Math.sin(t * 1.9))
}
