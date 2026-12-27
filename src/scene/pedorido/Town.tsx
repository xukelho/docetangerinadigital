import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useLoader } from '@react-three/fiber'
import * as THREE from 'three'
import { positionView, resizeView } from './view'
import { sim, reducedMotion } from '../sim'
import { buildModel } from './model'
import { inkFragment, paperFragment, screenVertex } from './shaders'
import { particleFragment, particleSize, particleVertex, riverParticles } from './current'
import { createPulse } from './pulse'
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
      pulse: { value: new THREE.Vector4(0, 0, 0, 0) },
      drawing: { value: drawing.texture },
      pixel: { value: new THREE.Vector2() },
      ...model.uniforms,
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
    return { reveal: createPulse(), origin: new THREE.Vector3(), camera, model, drawing, paper, uniforms, ink, quad, sheet, current, particles: riverParticles() }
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

  useFrame(({ gl, size, camera: board }, dt) => {
    const { camera, model, drawing, ink, paper, uniforms: u } = map
    // Rig has already advanced the simulation and positioned the board camera.
    const origin = map.origin.copy(sim.gemPos).project(board)
    u.pulse.value.copy(map.reveal(size.width, size.height,
      (1 + origin.x) * size.width / 2, (1 - origin.y) * size.height / 2))
    map.sheet.visible = map.current.visible = u.pulse.value.w > 0
    if (!map.sheet.visible) return
    const ratio = gl.getPixelRatio()
    const aspect = size.width / size.height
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
    // Cache the line drawing. Only the tiny river sprites change between
    // frames unless the viewport changes.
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
