import { Suspense, lazy, useEffect, useMemo, useRef, useState, type Ref } from 'react'
import type { TownControls } from './pedorido/Town'
import { Canvas, useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { END_X, FORK, PATH, SPREAD } from '../path'
import { GEM_RADIUS, INTRO_POS, SLAB_SIZE, TIMING, debug, easeInOut, markReady, reducedMotion, sim, span, tick } from './sim'
import { PALETTE } from './palette'
import { Gem } from './Gem'
import { Voxels } from './Voxels'
import { Fog } from './Fog'
import { Backdrop } from './Backdrop'
import { LINE_WIDTH, viewUniforms } from './hairline'
import { Platforms } from './Platforms'

const Town = lazy(() => import('./pedorido/Town').then(({ Town }) => ({ default: Town })))
const FOV = 32
const TAN = Math.tan(THREE.MathUtils.degToRad(FOV / 2))
const PITCH = THREE.MathUtils.degToRad(40)
/** Share of the viewport the object would fill at INTRO_DISTANCE = 1. Mirrored in styles.css (--gem). */
const INTRO_H = 0.36
const INTRO_W = 0.56
/** How far back the opening camera sits. */
const INTRO_DISTANCE = 5
/** How far back the camera sits during the level. 1 fills the width with BOARD_WIDTH. */
const BOARD_DISTANCE = 2
/** How far below the middle the path sits during the level, as a share of the viewport height. Leaves room for text above. */
const BOARD_DROP = 0.23
/** Pixels at the bottom kept free of tiles, for the arrow button. Short windows drop the path less. */
const BOARD_CLEAR = 100
/** The same below the lower road at the split, where there is no arrow button. */
const FORK_CLEAR = 24

/** Sets the size of the tiles on wide screens. */
const BOARD_WIDTH = 11.4
/** Space from the left edge to the object when the rest of the path does not fit. */
const FOLLOW_MARGIN = 1.9

function Rig() {
  const v = useMemo(
    () => ({ c0: new THREE.Vector3(), l0: new THREE.Vector3(), c1: new THREE.Vector3(), l1: new THREE.Vector3(), look: new THREE.Vector3() }),
    [],
  )
  const followX = useRef(PATH[0].x)
  const followZ = useRef(PATH[0].z)
  const lift = useRef(0)
  const sway = useRef(new THREE.Vector2())

  // Runs before every other useFrame because the rig is mounted first.
  const frames = useRef(0)
  useFrame(({ camera, gl, size, pointer }, dt) => {
    // The second frame means shaders are compiled and the first one was shown.
    if (++frames.current === 2) markReady()
    tick(dt * debug.speed)
    gl.getDrawingBufferSize(viewUniforms.uRes.value)
    viewUniforms.uLinePx.value = LINE_WIDTH * gl.getPixelRatio()
    const aspect = size.width / size.height
    if (!reducedMotion()) sway.current.lerp(pointer, 1 - Math.exp(-dt * 2.5))

    // Intro: straight on, object centred.
    const fill = Math.min(INTRO_H, INTRO_W * aspect)
    const d0 = (GEM_RADIUS / (TAN * fill)) * INTRO_DISTANCE
    v.l0.copy(INTRO_POS)
    v.c0.set(INTRO_POS.x + sway.current.x * 0.25, INTRO_POS.y + 0.5 + sway.current.y * 0.15, INTRO_POS.z + d0)

    // Board: follow the object along the path, and onto the branch it takes.
    const fits = span(0.75, 1.15, aspect)
    const width = THREE.MathUtils.lerp(5.6, BOARD_WIDTH, fits)
    const d1 = Math.max(9.5, width / (2 * TAN * aspect)) * BOARD_DISTANCE
    const want = Math.min(
      // Too long to fit: keep the object near the left edge, with the path ahead in view.
      sim.gemPos.x + d1 * TAN * aspect - FOLLOW_MARGIN,
      // Centre what is still standing. Waits for the landing, so the bits stay in view.
      (PATH[sim.index].x + END_X) / 2,
    )
    followX.current += (want - followX.current) * (1 - Math.exp(-dt * 2.2))
    followZ.current += (sim.gemPos.z - followZ.current) * (sim.phase === 'playing' ? 1 - Math.exp(-dt * 2.2) : 0)
    v.l1.set(followX.current, 0.35, followZ.current)
    v.c1.set(
      followX.current + sway.current.x * 0.5,
      0.35 + Math.sin(PITCH) * d1 + sway.current.y * 0.3,
      followZ.current + Math.cos(PITCH) * d1,
    )

    const k =
      sim.phase === 'idle' ? 0 : reducedMotion() ? 1 : easeInOut(span(TIMING.cameraStart, TIMING.cameraEnd, sim.t))
    camera.position.lerpVectors(v.c0, v.c1, k)
    camera.lookAt(v.look.lerpVectors(v.l0, v.l1, k))
    camera.updateMatrixWorld()
    // Slide the picture down instead of tilting the camera, so the tiles keep their shape.
    // Eases in with the camera move: the intro object stays centred on its button.
    // 0.435 is the middle of the page less the near half of a tile.
    const level = Math.max(0, Math.min(BOARD_DROP * size.height, 0.435 * size.height - BOARD_CLEAR))
    // Around the split a road lies below the main one. Lift the picture where that would hide it,
    // or put it behind the arrow button, which is there until the split itself.
    const near = SPREAD + SLAB_SIZE / 2
    const below = ((near * Math.sin(PITCH)) / (TAN * (d1 - near * Math.cos(PITCH)))) * (size.height / 2)
    const at = sim.hopT < 0 ? sim.index : sim.next
    const clear = at === FORK ? FORK_CLEAR : BOARD_CLEAR
    const nearFork = sim.phase === 'playing' && at <= FORK && at >= FORK - 3
    const wanted = nearFork ? Math.max(0, level - Math.max(0, size.height / 2 - clear - below)) : 0
    lift.current += (wanted - lift.current) * (1 - Math.exp(-dt * 3))
    const drop = level - lift.current
    ;(camera as THREE.PerspectiveCamera).setViewOffset(size.width, size.height, 0, -drop * k, size.width, size.height)
  })
  return null
}

export default function Scene({ town, controls }: { town: boolean; controls: Ref<TownControls> }) {
  // Rests while the visitor is further down the page.
  const [seen, setSeen] = useState(true)
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => setSeen(e.isIntersecting))
    io.observe(document.querySelector('.journey')!)
    return () => io.disconnect()
  }, [])

  return (
    <Canvas
      frameloop={seen ? 'always' : 'never'}
      flat
      dpr={[1, 1.75]}
      camera={{ fov: FOV, near: 0.1, far: 90, position: [INTRO_POS.x, INTRO_POS.y, INTRO_POS.z + 6] }}
      gl={{ antialias: true, powerPreference: 'high-performance' }}
      aria-hidden
      onCreated={(state) => {
        if (import.meta.env.DEV) Object.assign(window, { __three: state })
      }}
    >
      {town ? (
        <Suspense fallback={null}><Town controls={controls} /></Suspense>
      ) : (
        <>
          <Rig />
          <color attach="background" args={[PALETTE.haze]} />
          <Backdrop />
          <Platforms />
          <Fog />
          <Voxels />
          <Gem />
        </>
      )}
    </Canvas>
  )
}
