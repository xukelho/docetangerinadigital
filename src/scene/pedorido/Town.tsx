import { useEffect, useImperativeHandle, useMemo, useRef, type Ref } from 'react'
import { useFrame, useLoader, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { bindView, resizeView } from './view'
import { reducedMotion } from '../sim'
import { buildModel } from './model'
import { inkFragment, paperFragment, screenVertex } from './shaders'
import { particleFragment, particleSize, particleVertex, riverParticles } from './current'
import { getSettings } from './settings'
import reliefUrl from './relief.bin?url'
import banksUrl from './banks.png'

export type TownControls = { reset(): void }

const binary = (loader: THREE.FileLoader<unknown>) => loader.setResponseType('arraybuffer')

export function Town({ controls }: { controls: Ref<TownControls> }) {
  const renderer = useThree((s) => s.gl)
  const data = useLoader(THREE.FileLoader, reliefUrl, binary) as ArrayBuffer
  const banks = useLoader(THREE.TextureLoader, banksUrl)
  const orbit = useRef<ReturnType<typeof bindView> | null>(null)
  const dirty = useRef(true)
  const map = useMemo(() => {
    const model = buildModel(data, banks)
    const camera = new THREE.PerspectiveCamera(42, 1, 5, 8900)
    const drawing = new THREE.WebGLRenderTarget(1, 1, {
      minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter,
    })
    const paper = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false })
    const uniforms = {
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
    const current = new THREE.ShaderMaterial({
      uniforms, vertexShader: particleVertex, fragmentShader: particleFragment,
      transparent: true, depthTest: false, depthWrite: false,
    })
    return { camera, model, drawing, paper, uniforms, ink, quad, current, particles: riverParticles() }
  }, [data, banks])

  useImperativeHandle(controls, () => ({
    reset: () => orbit.current?.reset(),
  }), [map])

  useEffect(() => {
    const { camera, drawing, paper, model, quad, particles } = map
    const navigation = bindView(camera, renderer.domElement, () => { dirty.current = true })
    orbit.current = navigation
    return () => {
      orbit.current = null
      navigation.dispose()
      drawing.dispose()
      paper.dispose()
      model.dispose()
      quad.geometry.dispose()
      quad.material.dispose()
      map.current.dispose()
      particles.geometry.dispose()
    }
  }, [map, renderer])

  useFrame(({ gl, size }, dt) => {
    const { camera, model, drawing, ink, paper, uniforms: u } = map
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
    // frames unless the visitor changes the view or map settings.
    if (dirty.current) {
      model.configure(getSettings())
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
      <mesh frustumCulled={false}>
        <planeGeometry args={[2, 2]} />
        <shaderMaterial vertexShader={screenVertex} fragmentShader={paperFragment} uniforms={map.uniforms}
          depthWrite={false} depthTest={false} />
      </mesh>
      <points geometry={map.particles.geometry} material={map.current} frustumCulled={false} />
    </>
  )
}
