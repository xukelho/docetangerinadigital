import { PATH } from '../../path'
import { reducedMotion, sim, span, TIMING } from '../sim'

// Branches share milestone steps. Count each step only once.
const steps = [...new Set(PATH.filter(stop => stop.milestone).map(stop => stop.step))]
export function portion(index: number) {
  const stop = PATH[index]
  return stop.milestone ? (steps.indexOf(stop.step) + 1) / steps.length : 0
}

// Metres to the quartiles of visible non-water surfaces, sampled from the
// depth buffer at the fixed bridge camera. Wider views include more banks.
const quartiles = [
  [.45, 293, 524, 837], [.65, 279, 520, 844], [1, 286, 503, 837],
  [1.3, 287, 502, 835], [1.6, 278, 475, 768], [1.8, 269, 440, 692],
  [2.2, 270, 424, 649], [3, 292, 443, 639],
]

function reach(area: number, aspect: number) {
  // Enclose the entire model, including its 500 m outer fade.
  if (area === 1) return 1900
  const i = area * 4
  for (let j = 1; j < quartiles.length; j++) {
    const a = quartiles[j - 1], b = quartiles[j]
    if (aspect <= b[0]) return a[i] + (b[i] - a[i]) * span(a[0], b[0], aspect)
  }
  return quartiles[quartiles.length - 1][i]
}

// Ease into the turnaround. Leaving early reverses the wave from its
// current radius, even if the player moves on during expansion.
export function pulseRadius(aspect: number) {
  const area = portion(sim.index)
  if (sim.phase !== 'playing' || !area) return 0
  const t = sim.pulseAge
  const final = area === 1
  const moving = sim.hopT >= 0
  if (reducedMotion()) return moving || (!final && t >= 2.8) ? 0 : reach(area, aspect)
  const departure = moving ? t - sim.hopT * (final ? TIMING.hopBack : TIMING.hop) : t
  const grow = span(0, final ? 2 : 1.25, departure)
  const retreat = Math.max(final ? 0 : span(1.85, 3.1, t), span(0, .95, sim.hopT))
  const wave = Math.sin(grow * Math.PI / 2) * Math.cos(retreat * Math.PI / 2)
  return retreat === 1 ? 0 : reach(area, aspect) * (final ? wave ** 2 : wave)
}
