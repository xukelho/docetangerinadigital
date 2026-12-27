import { useSyncExternalStore } from 'react'

export const defaults = {
  cameraDistanceM: 300,
  cameraHeightM: 130,
  heightScale: 1.35,
  drawRadiusM: 1000,
  structureDetail: 4,
}

export const distanceRange = { min: 205, max: 725 }
export const heightRange = { min: 30, max: 190 }
export type Settings = typeof defaults

// Share the controls across the DOM and both renderers without
// rebuilding the scene or restarting a river when a slider moves.
const listeners = new Set<() => void>()
let settings = defaults
export const getSettings = () => settings
export function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}
export const useSettings = () => useSyncExternalStore(subscribe, getSettings)

export function adjust(values: Partial<Settings>) {
  settings = { ...settings, ...values }
  listeners.forEach(listener => listener())
}

export function setDistance(metres: number) {
  const { min, max } = distanceRange
  const cameraDistanceM = Math.max(min, Math.min(max, Math.round(metres)))
  if (cameraDistanceM !== settings.cameraDistanceM) adjust({ cameraDistanceM })
}

// Full opacity through the draw radius, then ease out over another half radius.
export function visibilityAt(distance: number, radius: number) {
  const t = Math.min(1, Math.max(0, (distance - radius) / (.5 * radius)))
  return 1 - t * t * (3 - 2 * t)
}
