import { MathUtils, PerspectiveCamera, Vector2, Vector3 } from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import survey from './map.json'
import { adjust, distanceRange, getSettings, heightRange, subscribe, type Settings } from './settings'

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

export function bindView(camera: PerspectiveCamera, element: HTMLElement, invalidate: () => void) {
  const orbit = new OrbitControls(camera, element)
  orbit.enablePan = false
  orbit.minDistance = distanceRange.min
  orbit.maxDistance = distanceRange.max
  orbit.minAzimuthAngle = 2.35
  orbit.maxAzimuthAngle = 3.65
  orbit.rotateSpeed = .32
  let angle = bearing
  let syncing = false

  function sync() {
    syncing = true
    positionView(camera, orbit.target, getSettings(), angle)
    orbit.update()
    syncing = false
    invalidate()
  }
  function navigate() {
    if (syncing) return
    angle = orbit.getAzimuthalAngle()
    const { cameraDistanceM, cameraHeightM } = getSettings()
    const distance = Math.round(orbit.getDistance())
    // Zoom changes only range. Vertical drags change only eye height.
    const height = distance !== cameraDistanceM ? cameraHeightM :
      MathUtils.clamp(Math.round(camera.position.y), heightRange.min, heightRange.max)
    if (distance !== cameraDistanceM || height !== cameraHeightM) {
      adjust({ cameraDistanceM: distance, cameraHeightM: height })
    } else sync()
  }
  sync()
  orbit.addEventListener('change', navigate)
  const unsubscribe = subscribe(sync)
  return {
    reset() { angle = bearing; sync() },
    dispose() {
      unsubscribe()
      orbit.removeEventListener('change', navigate)
      orbit.dispose()
    },
  }
}
