import * as THREE from 'three'
import survey from './map.json'
import { defaults, type Settings } from './settings'
import { architecture } from './structures'
import { center, douroOrigin } from './view'
import { solidFragment, terrainFragment, vertex } from './shaders'

/** Grid coordinates are metres east/south of Santa Eulália. The survey is
 * denser near the Arda, where the bridges and banks are close together. */
export function relief(data: ArrayBuffer) {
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

export function buildModel(data: ArrayBuffer, banks: THREE.Texture) {
  banks.flipY = false
  banks.generateMipmaps = false
  banks.minFilter = THREE.LinearFilter
  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0xffffff)
  const uniforms = {
    center: { value: center },
    sphereOrigin: { value: douroOrigin },
    sphereRadius: { value: 0 },
    heightScale: { value: defaults.heightScale },
    drawRadius: { value: defaults.drawRadiusM },
    samplesPerPixel: { value: 1 },
  }
  const ground = new THREE.Mesh(relief(data), new THREE.ShaderMaterial({
    uniforms: {
      ...uniforms,
      banks: { value: banks },
      bounds: { value: new THREE.Vector4(...survey.mask) },
    },
    defines: { TERRAIN: 1 },
    vertexShader: vertex,
    fragmentShader: terrainFragment,
  }))
  const { geometry, ends } = architecture(ground.geometry)
  const blocks = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    uniforms,
    vertexShader: vertex,
    fragmentShader: solidFragment,
    side: THREE.DoubleSide,
  }))
  scene.add(ground, blocks)
  return {
    scene,
    uniforms,
    configure(values: Settings) {
      uniforms.heightScale.value = values.heightScale
      uniforms.drawRadius.value = values.drawRadiusM
      geometry.setDrawRange(0, ends[values.structureDetail - 1])
    },
    dispose() {
      for (const mesh of [ground, blocks]) {
        mesh.geometry.dispose()
        mesh.material.dispose()
      }
    },
  }
}
