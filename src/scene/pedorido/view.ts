import { MathUtils, PerspectiveCamera, Vector2, Vector3 } from 'three'
import survey from './map.json'
import type { Settings } from './settings'

// Local metres east and south. Pick the deck nearest the original Rio Mau eye.
const rioMau = new Vector2(248, -472)
const nearest = survey.decks.map(({ index, ends: [[x1, z1], [x2, z2]] }) => ({
  center: new Vector2((x1 + x2) / 2, (z1 + z2) / 2),
  elevation: survey.blocks[index][1],
})).sort((a, b) => a.center.distanceTo(rioMau) - b.center.distanceTo(rioMau))[0]

export const center = nearest.center
const bearing = Math.atan2(rioMau.x - center.x, rioMau.y - center.y)
// Deck surfaces sit 60 cm above their terrain abutments.
export const deckOffset = .6

export function positionView(camera: PerspectiveCamera, target: Vector3, values: Settings, angle = bearing) {
  const { cameraDistanceM: distance, cameraHeightM: height, heightScale } = values
  target.set(center.x, (nearest.elevation - deckOffset) * heightScale + deckOffset, center.y)
  const horizontal = Math.sqrt(distance ** 2 - (height - target.y) ** 2)
  camera.position.set(center.x + horizontal * Math.sin(angle), height, center.y + horizontal * Math.cos(angle))
  // At long range, cut away the near hillside behind the Rio Mau bank.
  camera.near = Math.max(2, distance - 410)
  camera.lookAt(target)
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld()
}

export function resizeView(camera: PerspectiveCamera, aspect: number) {
  camera.aspect = aspect
  // Keep the church in the landscape composition without moving the bridge.
  const churchFov = MathUtils.radToDeg(2 * Math.atan(.82 / aspect))
  camera.fov = MathUtils.clamp(Math.max(48 * Math.pow((1400 / 850) / aspect, .36), churchFov), 46, 77)
  camera.updateProjectionMatrix()
}

// Water level on the Douro centreline, opposite the nearest bridge.
export const douroOrigin = new Vector3(241, 0, -275)
