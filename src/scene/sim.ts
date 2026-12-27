import { useSyncExternalStore } from 'react'
import { Quaternion, Vector3 } from 'three'
import { FORK, LINKS, PATH, column, type Problem, type Route } from '../path'

// ---------- Dimensions (world units) ----------
export const GEM_RADIUS = 0.62
/** Distance from centre to a face of a dodecahedron with that outer radius. */
export const GEM_INRADIUS = GEM_RADIUS * 0.794654
export const SLAB_SIZE = 2.1
export const SLAB_RADIUS = 0.42
export const SLAB_DEPTH = 0.032
export const SLAB_Y = 0.42 // height of the slab's top surface
/** Hovers a hair above the slab so the bottom lines stay visible. */
export const GEM_REST_Y = SLAB_Y + GEM_INRADIUS + 0.035

// ---------- Timing (seconds after the first click) ----------
export const TIMING = {
  dissolve: 1.35, // scan line travels up the object
  flight: 1.5, // how long one voxel takes to reach the board
  fogStart: 0.55,
  fogEnd: 2.3,
  cameraStart: 0.35,
  cameraEnd: 2.9,
  platforms: 1.0,
  platformStagger: 0.17,
  done: 3.1,
  hop: 0.85,
  hopBack: 1.6,
}

/**
 * On the last tile the object rises and turns. Its edges come apart, then lock
 * together again with a flash: the problem, solved. Seconds within one round.
 */
export const FINALE = { delay: 0.6, rise: 1.3, every: 6, openFrom: 1.2, openTo: 2.8, closeFrom: 3.6, closeTo: 4.1 }

export type Phase = 'idle' | 'town' | 'digitizing' | 'playing'

export const INTRO_POS = new Vector3(PATH[0].x, 7, 1.5)
export const restPosition = (i: number, out = new Vector3()) =>
  out.set(PATH[i].x, GEM_REST_Y, PATH[i].z)

export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/** Mutable per-frame state. Read inside useFrame, never during React render. */
export const sim = {
  phase: 'idle' as Phase,
  time: 0,
  t: 0, // seconds since the click
  hover: 0,
  hoverTarget: 0,
  glow: 1,
  index: 0,
  next: 0,
  target: 0,
  hopT: -1, // 0..1 while hopping
  landed: 99, // seconds since the last landing
  gemPos: INTRO_POS.clone(),
  /** Orientation while spinning; the cubes leave from it. */
  introQuat: new Quaternion(),
  visited: PATH.map((_, i) => i === 0),
  /** When each platform starts to break up. */
  leaveAt: PATH.map(() => Infinity),
  /** Seconds since then, negative while it is in place. */
  gone: PATH.map(() => -Infinity),
  /** Where the object went from each platform. */
  leftFor: PATH.map((p) => p.next[0]),
  /** When each platform was, or will be, put together again. */
  backAt: PATH.map(() => -Infinity),
  /** 0..1 fill per connector */
  links: LINKS.map(() => 0),
  /** 0..1: the object takes the colour of the last tile. */
  warm: 0,
  /** Height above its resting place on the last tile, how far its edges are apart (0..1), and the flash as they lock. */
  lift: 0,
  open: 0,
  flash: 0,
  /** The road being pointed at while choosing. */
  eyed: null as Route | null,
}

// ---------- The small slice React needs to know about ----------
type View = { ready: boolean; phase: Phase; index: number; moving: boolean; problem: Problem; route: Route | null; skipped: boolean }
let view: View = { ready: false, phase: 'idle', index: 0, moving: false, problem: 'other', route: null, skipped: false }
const listeners = new Set<() => void>()
const setView = (patch: Partial<View>) => {
  view = { ...view, ...patch }
  listeners.forEach((l) => l())
}
export const useView = () =>
  useSyncExternalStore(
    (l) => (listeners.add(l), () => void listeners.delete(l)),
    () => view,
  )

// ---------- Actions ----------
export const markReady = () => setView({ ready: true })

/** Leaves the journey where it is and opens the website below it. */
export const skip = () => setView({ skipped: true })
/** Playing on closes the website again, so that scrolling moves along the road. */
function resume() {
  if (!view.skipped && !scrollY) return
  setView({ skipped: false })
  scrollTo({ top: 0 })
}
export const pickProblem = (problem: Problem) => setView({ problem })
export const pickRoute = (route: Route | null) => setView({ route })

export function start() {
  if (sim.phase !== 'idle') return
  resume()
  sim.hoverTarget = 0
  sim.phase = 'town'
  setView({ phase: 'town' })
}

export function continueJourney() {
  if (sim.phase !== 'town') return
  resume()
  sim.phase = 'digitizing'
  sim.t = 0
  setView({ phase: 'digitizing' })
}

/** Moves to a platform the road leads to from here. */
export function goTo(i: number) {
  if (sim.phase !== 'playing' || sim.hopT >= 0 || !PATH[sim.index].next.includes(i)) return
  resume()
  sim.target = i
  const route = PATH[i].route
  if (route) setView({ route })
}
/** Moves on, unless the visitor has to pick a road first. */
export const advance = () => {
  const { next } = PATH[sim.index]
  if (next.length === 1) goTo(next[0])
}
export function chooseProblem(problem: Problem) {
  setView({ problem })
  advance()
}
export const chooseRoute = (route: Route) => goTo(PATH[FORK].next.find((i) => PATH[i].route === route)!)

/** From the end of one road back to the split, which is put together again. */
export function returnToFork() {
  if (sim.phase !== 'playing' || sim.hopT >= 0 || PATH[sim.index].next.length) return
  resume()
  sim.target = FORK
  sim.eyed = null
  sim.backAt[FORK] = sim.time + 0.1
  // The last tiles wait until the one being left has finished breaking up.
  PATH.forEach((p, i) => p.route && (sim.backAt[i] = sim.time + 1.5 + 0.2 * (column(i) - column(FORK))))
}

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2)
export const span = (a: number, b: number, v: number) => Math.max(0, Math.min(1, (v - a) / (b - a)))
export const easeInOut = ease
export const easeOut = (t: number) => 1 - (1 - t) ** 4

const a = new Vector3()
const b = new Vector3()

/** Advances everything. Called once per frame before any object reads `sim`. */
export function tick(rawDt: number) {
  const dt = Math.min(rawDt, 0.05)
  sim.time += dt
  sim.landed += dt
  PATH.forEach((_, i) => {
    if (sim.leaveAt[i] < sim.backAt[i] && sim.time >= sim.backAt[i]) {
      sim.leaveAt[i] = Infinity
      sim.visited[i] = false
      LINKS.forEach((l, k) => l.to === i && (sim.links[k] = 0))
    }
    sim.gone[i] = sim.time - sim.leaveAt[i]
  })
  sim.hover += (sim.hoverTarget - sim.hover) * (1 - Math.exp(-dt * 7))

  // Slow breathing glow, present in every phase.
  sim.glow = 0.78 + 0.42 * Math.sin(sim.time * 1.9) + sim.hover * 0.35

  const final = sim.phase === 'playing' && sim.hopT < 0 && !PATH[sim.index].next.length
  sim.warm += ((final ? 1 : 0) - sim.warm) * (1 - Math.exp(-dt * 3.5))
  sim.flash *= Math.exp(-dt * 2.6)
  if (final && !reducedMotion()) {
    const t = sim.landed - FINALE.delay
    sim.lift = easeInOut(span(0, 1.6, t)) * (FINALE.rise + 0.06 * Math.sin(t * 1.3))
    const c = Math.max(t, 0) % FINALE.every
    const closing = span(FINALE.closeFrom, FINALE.closeTo, c)
    const open = easeInOut(span(FINALE.openFrom, FINALE.openTo, c)) * (1 - closing ** 3)
    if (sim.open > 0 && open === 0) sim.flash = 1
    sim.open = open
    restPosition(sim.index, sim.gemPos).y += sim.lift
  } else sim.open *= Math.exp(-dt * 8)
  sim.glow += sim.flash * 0.9 + sim.open * 0.15

  if (sim.phase === 'digitizing') {
    // Reduced motion: skip the flight, go straight to the reassembly.
    if (sim.t === 0 && reducedMotion()) sim.t = TIMING.flight
    sim.t += dt
    if (sim.t < TIMING.dissolve + 0.08) sim.gemPos.copy(INTRO_POS)
    else restPosition(0, sim.gemPos)
    if (sim.t >= TIMING.done) {
      sim.phase = 'playing'
      sim.landed = 0
      setView({ phase: 'playing' })
    }
  }

  if (sim.phase === 'playing') {
    if (sim.hopT < 0 && sim.target !== sim.index) {
      sim.next = sim.target
      sim.hopT = 0
      sim.leftFor[sim.index] = sim.next
      sim.leaveAt[sim.index] = sim.time // it breaks up behind the object
      // So does the road not taken, tile after tile.
      if (sim.index === FORK)
        PATH.forEach((p, i) => {
          if (p.route && p.route !== PATH[sim.next].route) sim.leaveAt[i] = sim.time + 0.25 * (column(i) - column(FORK))
        })
      setView({ moving: true })
    }
    if (sim.hopT >= 0) {
      const link = LINKS.findIndex((l) => l.from === sim.index && l.to === sim.next)
      const back = link < 0
      sim.hopT = Math.min(1, sim.hopT + dt / (reducedMotion() ? 0.3 : back ? TIMING.hopBack : TIMING.hop))
      const e = ease(sim.hopT)
      restPosition(sim.index, a)
      restPosition(sim.next, b)
      sim.gemPos.lerpVectors(a, b, e)
      sim.gemPos.y += sim.lift * (1 - e)
      if (!reducedMotion()) sim.gemPos.y += Math.sin(Math.PI * e) * (back ? 1.6 : 0.5)
      if (!back) sim.links[link] = e
      if (sim.hopT >= 1) {
        sim.index = sim.next
        sim.hopT = -1
        sim.landed = 0
        sim.lift = 0
        sim.visited[sim.index] = true
        setView({ index: sim.index, moving: false, ...(back && { route: null }) })
      }
    }
  }

}

/** Dev-only handle for freezing and stepping the animation. */
export const debug = { speed: 1 }
if (import.meta.env.DEV) Object.assign(window, { __sim: { sim, debug, tick, start, goTo } })
