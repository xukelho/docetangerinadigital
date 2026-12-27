import { useSyncExternalStore } from 'react'

export const defaults = {
  cameraDistanceM: 300,
  cameraHeightM: 70,
  heightScale: 1,
  drawRadiusM: 2500,
  structureDetail: 1,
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
