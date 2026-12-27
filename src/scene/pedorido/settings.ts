export const defaults = {
  cameraDistanceM: 300,
  cameraHeightM: 130,
  heightScale: 1.35,
  drawRadiusM: 1000,
  structureDetail: 4,
}

export type Settings = typeof defaults

// Full opacity through the draw radius, then ease out over another half radius.
export function visibilityAt(distance: number, radius: number) {
  const t = Math.min(1, Math.max(0, (distance - radius) / (.5 * radius)))
  return 1 - t * t * (3 - 2 * t)
}
