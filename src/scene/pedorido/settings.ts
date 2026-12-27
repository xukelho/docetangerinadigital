import { useSyncExternalStore } from 'react'

export const defaults = {
  outlinePx: 1,
  cameraDistanceM: 460,
  particleSizePx: 3.5,
  douroMps: 6,
  ardaMps: 3.75,
}

export const distanceRange = { min: 205, max: 725 }
export type Settings = typeof defaults

// Share the controls across the DOM, Three's canvas and the panorama without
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
