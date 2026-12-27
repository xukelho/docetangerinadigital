import { Vector4 } from 'three'
import { PATH } from '../../path'
import { reducedMotion, sim, span } from '../sim'

// Branches share milestone steps. Count each step only once.
const steps = [...new Set(PATH.filter(stop => stop.milestone).map(stop => stop.step))]
export function portion(index: number) {
  const stop = PATH[index]
  return stop.milestone ? (steps.indexOf(stop.step) + 1) / steps.length : 0
}

// Solve for the area inside the viewport, including off-centre landings.
// This only runs at a new milestone or when the viewport changes.
function radiusFor(area: number, x: number, y: number, w: number, h: number) {
  let high = Math.hypot(Math.max(x, w - x), Math.max(y, h - y))
  if (area === 1) return high + 48
  let low = 0
  for (let pass = 0; pass < 12; pass++) {
    const radius = (low + high) / 2
    let covered = 0
    for (let i = 0; i < 64; i++) {
      const dx = (i + .5) * w / 64 - x
      const dy = Math.sqrt(Math.max(0, radius ** 2 - dx ** 2))
      covered += Math.min(h, y + dy) - Math.max(0, y - dy)
    }
    if (covered < area * h * 64) low = radius
    else high = radius
  }
  return high
}

/** Centre in CSS pixels from top left, radius in pixels, and opacity. */
export function createPulse() {
  const pulse = new Vector4(0, 0, 0, 0)
  let index = -1, width = 0, height = 0, radius = 0
  return (w: number, h: number, x: number, y: number) => {
    const area = portion(sim.index)
    if (sim.phase !== 'playing' || !area) {
      index = -1
      return pulse.set(0, 0, 0, 0)
    }
    if (index !== sim.index || w !== width || h !== height) {
      index = sim.index
      width = w
      height = h
      pulse.set(x, y, 0, 0)
      radius = radiusFor(area, x, y, w, h)
    }
    const progress = reducedMotion() ? 1 : 1 - (1 - span(0, 1.15, sim.landed)) ** 3
    const hold = area === 1 ? 1 : 1 - span(1.7, 2.8, sim.landed)
    pulse.z = radius * progress
    pulse.w = Math.min(hold, 1 - span(0, .85, sim.hopT), progress * 5)
    return pulse
  }
}
