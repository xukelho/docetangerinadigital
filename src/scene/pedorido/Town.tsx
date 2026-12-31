import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useLoader } from '@react-three/fiber'
import * as THREE from 'three'
import { positionView, resizeView } from './view'
import { sim, reducedMotion } from '../sim'
import { buildModel } from './model'
import { inkFragment, paperFragment, screenVertex } from './shaders'
import { particleFragment, particleSize, particleVertex, riverParticles } from './current'
import { activeStyle, palette } from './styles'
import { portion, pulseRadius } from './pulse'
import { defaults } from './settings'
import reliefUrl from './relief.bin?url'
import banksUrl from './banks.png'

const binary = (loader: THREE.FileLoader<unknown>) => loader.setResponseType('arraybuffer')

export function Town() {
  const data = useLoader(THREE.FileLoader, reliefUrl, binary) as ArrayBuffer
  const banks = useLoader(THREE.TextureLoader, banksUrl)

  const dirty = useRef(true)
  const map = useMemo(() => {
    const model = buildModel(data, banks)
    const camera = new THREE.PerspectiveCamera(42, 1, 5, 8900)
    positionView(camera, new THREE.Vector3(), defaults)
    const drawing = new THREE.WebGLRenderTarget(1, 1, {
      minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter,
    })
    const paper = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false })
    const uniforms = {
      drawing: { value: drawing.texture },
      pixel: { value: new THREE.Vector2() },
      ...model.uniforms,
      groundColor: { value: new THREE.Vector3() },
      structureColor: { value: new THREE.Vector3() },
      lineColor: { value: new THREE.Vector3() },
      particleColor: { value: new THREE.Vector3() },
      holographic: { value: false },
      particleSize: { value: particleSize },
      paper: { value: paper.texture },
      ratio: { value: 1 },
      resolution: { value: new THREE.Vector2() },
      viewProjection: { value: new THREE.Matrix4() },
    }
    const ink = new THREE.Scene()
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      vertexShader: screenVertex, fragmentShader: inkFragment, depthTest: false, uniforms,
    }))
    quad.frustumCulled = false
    ink.add(quad)
    // Keep the live pixel ratio uniform when the device scale changes.
    const sheet = new THREE.ShaderMaterial({
      uniforms, vertexShader: screenVertex, fragmentShader: paperFragment,
      transparent: true, depthTest: false, depthWrite: false,
    })
    const current = new THREE.ShaderMaterial({
      uniforms, vertexShader: particleVertex, fragmentShader: particleFragment,
      transparent: true, depthTest: false, depthWrite: false,
    })
    return { styleKey: '', camera, model, drawing, paper, uniforms, ink, quad, sheet, current, particles: riverParticles() }
  }, [data, banks])

  useEffect(() => {
    const { drawing, paper, model, quad, particles } = map
    return () => {
      drawing.dispose()
      paper.dispose()
      model.dispose()
      quad.geometry.dispose()
      quad.material.dispose()
      map.sheet.dispose()
      map.current.dispose()
      particles.geometry.dispose()
    }
  }, [map])

  useFrame(({ gl, size }, dt) => {
    const { camera, model, drawing, ink, paper, uniforms: u } = map
    const aspect = size.width / size.height
    const radius = pulseRadius(aspect)
    map.sheet.visible = map.current.visible = radius > 0
    if (!radius) return
    const key = activeStyle + sim.index
    if (key !== map.styleKey) {
      map.styleKey = key
      const colors = palette(activeStyle, portion(sim.index))
      u.groundColor.value.fromArray(colors.ground).divideScalar(255)
      u.structureColor.value.fromArray(colors.structure).divideScalar(255)
      u.lineColor.value.fromArray(colors.line).divideScalar(255)
      u.particleColor.value.fromArray(colors.particle).divideScalar(255)
      u.holographic.value = activeStyle === 'Holographic'
    }
    if (radius !== u.sphereRadius.value) {
      u.sphereRadius.value = radius
      dirty.current = true
    }
    const ratio = gl.getPixelRatio()
    const w = Math.round(size.width * ratio), h = Math.round(size.height * ratio)
    if (w !== u.resolution.value.x || h !== u.resolution.value.y) {
      resizeView(camera, aspect)
      u.resolution.value.set(w, h)
      u.ratio.value = ratio
      const scale = Math.min(2, 3200 / Math.max(size.width, size.height))
      u.samplesPerPixel.value = scale
      drawing.setSize(Math.round(size.width * scale), Math.round(size.height * scale))
      u.pixel.value.set(1 / drawing.width, 1 / drawing.height)
      paper.setSize(drawing.width, drawing.height)
      dirty.current = true
    }
    // Reuse the drawing while the sphere is stationary.
    if (dirty.current) {
      model.configure(defaults)
      const previous = gl.getRenderTarget()
      gl.setRenderTarget(drawing)
      gl.render(model.scene, camera)
      gl.setRenderTarget(paper)
      gl.render(ink, camera)
      gl.setRenderTarget(previous)
      u.viewProjection.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
      dirty.current = false
    }
    if (!reducedMotion()) map.particles.update(Math.min(dt, .1))
  })
  return (
    <>
      <mesh frustumCulled={false} renderOrder={-2} material={map.sheet} raycast={() => null}>
        <planeGeometry args={[2, 2]} />
      </mesh>
      <points raycast={() => null} renderOrder={-1} geometry={map.particles.geometry} material={map.current} frustumCulled={false} />
    </>
  )
}
