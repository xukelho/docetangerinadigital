import { sim } from '../sim'
import { portion } from './pulse'

export const styles = ['Blueprint', 'Progressive', 'Holographic'] as const
export type TownStyle = typeof styles[number]
export let activeStyle: TownStyle = 'Blueprint'

export function previewStyle(style: TownStyle) {
  activeStyle = style
  if (sim.phase === 'playing' && portion(sim.index) && sim.hopT < 0) sim.pulseAge = 0
}

// Shared display RGB values for the GPU and software renderers.
const blueprint = {
  ground: [207, 226, 232], structure: [229, 240, 244], line: [6, 58, 99], particle: [255, 255, 255],
}
const mono = {
  ground: [255, 255, 255], structure: [255, 255, 255], line: [0, 0, 0], particle: [176, 176, 176],
}
const hologram = {
  ground: [190, 245, 255], structure: [231, 253, 255], line: [0, 119, 194], particle: [255, 255, 255],
}

export function palette(style: TownStyle, area: number) {
  if (style === 'Holographic') return hologram
  if (style === 'Blueprint') return blueprint
  const t = Math.max(0, (area * 4 - 1) / 3)
  const mix = (key: keyof typeof blueprint) =>
    blueprint[key].map((v, i) => Math.round(v + t * (mono[key][i] - v)))
  return { ground: mix('ground'), structure: mix('structure'), line: mix('line'), particle: mix('particle') }
}
