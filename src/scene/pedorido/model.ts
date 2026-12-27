import * as THREE from 'three'
import survey from './map.json'
import { defaults } from './settings'
import { solidFragment, terrainFragment, vertex } from './shaders'

/** Grid coordinates are metres east/south of Santa Eulália. The survey is
 * denser near the Arda, where the bridges and banks are close together. */
function relief(data: ArrayBuffer) {
  const { x, z } = survey
  const heights = new Uint16Array(data)
  const positions = new Float32Array(heights.length * 3)
  const indices = new Uint32Array((x.length - 1) * (z.length - 1) * 6)
  let i = 0, k = 0
  for (const south of z) {
    for (const east of x) {
      positions[3 * i] = east
      positions[3 * i + 1] = heights[i] / 10
      positions[3 * i + 2] = south
      const next = i + x.length
      if (next < heights.length && (i + 1) % x.length) {
        indices[k++] = i
        indices[k++] = next
        indices[k++] = next + 1
        indices[k++] = i
        indices[k++] = next + 1
        indices[k++] = i + 1
      }
      i++
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  g.setIndex(new THREE.BufferAttribute(indices, 1))
  return g
}

/** Batch the whole town into one mesh. A flat face ID lets the ink pass
 * outline corners without showing triangulation or hidden edges. */
function architecture() {
  const positions: number[] = []
  const faces: number[] = []
  let face = 0
  function polygon(points: THREE.Vector2[], bottom: number, top: number) {
    const add = (point: THREE.Vector2, height: number) => {
      positions.push(point.x, height, point.y)
      faces.push(3 + face % 251)
    }
    for (const triangle of THREE.ShapeUtils.triangulateShape(points, [])) {
      for (const i of triangle) add(points[i], top)
    }
    face++
    for (let i = 0; i < points.length; i++) {
      const a = points[i], b = points[(i + 1) % points.length]
      add(a, bottom)
      add(b, bottom)
      add(b, top)
      add(a, bottom)
      add(b, top)
      add(a, top)
      face++
    }
  }
  for (const [bottom, top, ...footprint] of survey.blocks) {
    const points = []
    for (let i = 0; i < footprint.length; i += 2) points.push(new THREE.Vector2(footprint[i], footprint[i + 1]))
    polygon(points, bottom, top)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  g.setAttribute('faceId', new THREE.Float32BufferAttribute(faces, 1))
  return g
}

export function buildModel(data: ArrayBuffer, banks: THREE.Texture) {
  banks.flipY = false
  banks.generateMipmaps = false
  banks.minFilter = THREE.LinearFilter
  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0xffffff)
  const ground = new THREE.Mesh(relief(data), new THREE.ShaderMaterial({
    uniforms: {
      banks: { value: banks },
      bounds: { value: new THREE.Vector4(...survey.mask) },
      samplesPerPixel: { value: 1 },
      outline: { value: defaults.outlinePx },
    },
    vertexShader: vertex,
    fragmentShader: terrainFragment,
  }))
  const blocks = new THREE.Mesh(architecture(), new THREE.ShaderMaterial({
    vertexShader: vertex,
    fragmentShader: solidFragment,
    side: THREE.DoubleSide,
  }))
  scene.add(ground, blocks)
  return {
    scene,
    samplesPerPixel: ground.material.uniforms.samplesPerPixel,
    outline: ground.material.uniforms.outline,
    dispose() {
      for (const mesh of [ground, blocks]) {
        mesh.geometry.dispose()
        mesh.material.dispose()
      }
    },
  }
}
