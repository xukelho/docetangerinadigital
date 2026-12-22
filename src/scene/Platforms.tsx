import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { FORK, LINKS, PATH, column } from '../path'
import { SLAB_DEPTH, SLAB_RADIUS, SLAB_SIZE, SLAB_Y, TIMING, easeOut, goTo, reducedMotion, sim, span } from './sim'
import { PALETTE } from './palette'
import { hairlineGeometry, hairlineMaterial, solidEdgeGeometry, solidEdgeMaterial } from './hairline'
import { BIT_LIFE, SWEEP, reach, tileBits, tileCut } from './tileCut'
import { glassMaterial, glassSideMaterial, type GlassTone } from './glass'
import { Celebration } from './Celebration'
import { outline, slabEdges, slabSide } from './shapes'

type Tone = { idle: string; lit: string; glass: GlassTone; bits: string[] }
const PLAIN: Tone = {
  idle: PALETTE.wireIdle,
  lit: PALETTE.accent,
  glass: { flat: '#bbccd2', body: '#deeef4', light: '#29c2ff', alpha: 0.8 },
  bits: ['#0070c8', '#3fcdf9', '#e1ffff'],
}
/** The light turns warm white here: cyan over orange goes grey. */
const MILESTONE: Tone = {
  idle: PALETTE.milestoneLine,
  lit: PALETTE.milestoneLine,
  glass: { flat: PALETTE.milestone, body: PALETTE.milestone, light: PALETTE.milestoneLight, alpha: 0.95 },
  bits: [PALETTE.milestoneLine, PALETTE.milestone, PALETTE.milestoneLight],
}

/** The hint on the next platform: a brief, faint outline, then a long rest. */
const HINT = { every: 4.5, lasts: 0.9, spread: 0.07, opacity: 0.55 }
const LANDING_SPREAD = 0.2

/** Seconds the connector takes to retract after the platform is gone. */
const RETRACT = 0.35
const POLISH_TIME = 0.9

/** The far ones are out of view, so they come in together. */
const appear = (i: number, extra = 0) => {
  const t = TIMING.platforms + Math.min(column(i), 5) * TIMING.platformStagger + extra
  return sim.phase === 'playing' ? 1 : sim.phase === 'idle' ? 0 : easeOut(span(t, t + 0.9, sim.t))
}

/** 0..1 while a platform is put together again. */
const regrow = (at: number) => easeOut(span(0, 0.9, sim.time - at))

function Platform({ index }: { index: number }) {
  const group = useRef<THREE.Group>(null!)
  const ring = useRef<THREE.Mesh>(null!)
  const solid = useRef<THREE.Group>(null!)
  const cloud = useRef<THREE.Mesh>(null!)
  const hover = useRef(false)
  const raise = useRef(0)
  const polish = useRef(0)
  const milestone = !!PATH[index].milestone
  const { rim, wireMat, edges, edgeMat, side, sideMat, ringMat, glass, cut, bits, idle, litColor } = useMemo(() => {
    const tone = milestone ? MILESTONE : PLAIN
    const cut = tileCut()
    const wireMat = hairlineMaterial(tone.idle, cut)
    const glass = glassMaterial(cut, tone.glass)
    return {
      rim: hairlineGeometry(outline(SLAB_SIZE, SLAB_RADIUS)),
      wireMat,
      edges: solidEdgeGeometry(slabEdges(SLAB_SIZE, SLAB_RADIUS, SLAB_DEPTH)),
      edgeMat: solidEdgeMaterial(wireMat),
      side: slabSide(SLAB_SIZE, SLAB_RADIUS, SLAB_DEPTH),
      sideMat: glassSideMaterial(glass.uniforms),
      ringMat: hairlineMaterial(tone.lit),
      glass,
      cut,
      bits: tileBits(cut, tone.bits),
      idle: new THREE.Color(tone.idle),
      litColor: new THREE.Color(tone.lit),
    }
  }, [milestone])

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05)
    const a = appear(index) * (sim.time < sim.backAt[index] ? 1 : regrow(sim.backAt[index]))
    const g = group.current
    const here = sim.phase === 'playing' && sim.index === index && sim.hopT < 0
    const reachable = sim.phase === 'playing' && sim.hopT < 0 && PATH[sim.index].next.includes(index)
    // At the split, pointing at one road lights all of it.
    const eyed = sim.index === FORK && sim.hopT < 0 && !!sim.eyed && PATH[index].route === sim.eyed
    const hovered = (hover.current && reachable) || eyed
    raise.current += ((hovered ? 0.1 : 0) - raise.current) * (1 - Math.exp(-dt * 10))
    // Floats up into place.
    g.position.y = SLAB_Y - (1 - a) * 0.8 + raise.current
    // Once left behind it digitizes: the scan follows the object's direction of
    // travel, and the bits stream off the opposite way.
    const gone = sim.gone[index]
    const leaving = gone >= 0
    let opacity = a
    if (leaving && reducedMotion()) opacity = 1 - span(0, 0.3, gone)
    else if (leaving) {
      const to = PATH[sim.leftFor[index]]
      cut.uDir.value.set(to ? to.x - PATH[index].x : 1, to ? to.z - PATH[index].z : 0).normalize()
      const r = reach(cut.uDir.value)
      cut.uCut.value = -r + (gone / SWEEP) * r * 2
      bits.material.uniforms.uT.value = gone
      bits.material.uniforms.uReach.value = r
    } else cut.uCut.value = -99
    solid.current.visible = opacity > 0 && gone < SWEEP + 0.1
    cloud.current.visible = leaving && !reducedMotion() && gone < SWEEP + BIT_LIFE + 0.1
    g.visible = a > 0
    wireMat.uniforms.uOpacity.value = opacity

    const lit = (sim.visited[index] && sim.t > TIMING.flight) || hovered
    wireMat.uniforms.uColor.value.lerp(lit ? litColor : idle, 1 - Math.exp(-dt * 6))

    glass.uniforms.uOpacity.value = opacity
    // Turns reflective the moment the object lands.
    if (!sim.visited[index]) polish.current = 0
    else if (sim.phase === 'playing') polish.current = Math.min(1, polish.current + dt / POLISH_TIME)
    glass.uniforms.uPolish.value = reducedMotion() ? Math.ceil(polish.current) : easeOut(polish.current)
    glass.uniforms.uTint.value.copy(wireMat.uniforms.uColor.value).convertLinearToSRGB()
    // During the rebuild the light comes on with the object.
    glass.uniforms.uGlow.value =
      sim.glow * (sim.phase === 'playing' ? 1 : span(0.35, 0.65, (sim.t - TIMING.flight) / TIMING.dissolve))

    // One outline spreads out on landing; the next platform hints now and then.
    const inviting = reachable
    const landing = here && !milestone && sim.landed < 1 && !reducedMotion()
    const k = inviting ? (sim.landed % HINT.every) / HINT.lasts : sim.landed
    ring.current.visible = (inviting && (k < 1 || reducedMotion())) || landing
    ring.current.scale.setScalar(reducedMotion() ? 1.05 : 1 + easeOut(Math.min(k, 1)) * (landing ? LANDING_SPREAD : HINT.spread))
    ringMat.uniforms.uOpacity.value = reducedMotion() ? 0.5 : (1 - k) ** 2 * (landing ? 0.8 : HINT.opacity)
  })

  return (
    <group ref={group} position={[PATH[index].x, -1, PATH[index].z]}>
      <group ref={solid}>
        <mesh geometry={side} material={sideMat} renderOrder={1} raycast={() => null} />
        <mesh geometry={edges} material={edgeMat} frustumCulled={false} renderOrder={2} raycast={() => null} />
        <mesh geometry={rim} material={wireMat} frustumCulled={false} renderOrder={2} raycast={() => null} />
        <mesh ref={ring} geometry={rim} material={ringMat} frustumCulled={false} renderOrder={2} raycast={() => null} />
        <mesh
          rotation-x={-Math.PI / 2}
          material={glass}
          renderOrder={1}
          onClick={() => goTo(index)}
          onPointerOver={() => {
            hover.current = true
            if (sim.phase !== 'playing' || !PATH[sim.index].next.includes(index)) return
            document.body.style.cursor = 'pointer'
            sim.eyed = PATH[index].route ?? null
          }}
          onPointerOut={() => {
            hover.current = false
            sim.eyed = null
            document.body.style.cursor = ''
          }}
        >
          <planeGeometry args={[SLAB_SIZE, SLAB_SIZE]} />
        </mesh>
      </group>
      <mesh
        ref={cloud}
        geometry={bits.geometry}
        material={bits.material}
        frustumCulled={false}
        renderOrder={7}
        raycast={() => null}
      />
      {milestone && <Celebration index={index} />}
    </group>
  )
}

/** One line from edge to edge, with the travelled part drawn over it. */
function Connector({ link }: { link: number }) {
  const base = useRef<THREE.Mesh>(null!)
  const fill = useRef<THREE.Mesh>(null!)
  const { from: a0, to: b0 } = LINKS[link]
  const from = PATH[a0]
  const to = PATH[b0]
  const dist = Math.hypot(to.x - from.x, to.z - from.z)
  // Where the line leaves the platform's edge, as a share of the way. Holds for slanted ones too.
  const k = SLAB_SIZE / 2 / Math.max(Math.abs(to.x - from.x), Math.abs(to.z - from.z))
  const length = dist * (1 - 2 * k)
  const { line, baseMat, fillMat } = useMemo(
    () => ({
      // Starts at the left platform, so scaling draws it outwards.
      line: hairlineGeometry([[new THREE.Vector3(), new THREE.Vector3(length, 0, 0)]]),
      baseMat: hairlineMaterial(PALETTE.wireIdle),
      fillMat: hairlineMaterial(PALETTE.accent),
    }),
    [length],
  )

  useFrame(() => {
    const a = appear(a0, 0.35) * regrow(Math.max(sim.backAt[a0], sim.backAt[b0]))
    // Follows the object off the vanished platform.
    const left = 1 - easeOut(span(SWEEP, SWEEP + RETRACT, sim.gone[a0]))
    base.current.visible = a > 0.01 && left > 0.01
    base.current.scale.x = Math.max(a * left, 0.01)
    base.current.position.x = fill.current.position.x = (1 - left) * length
    // The object only crosses the gap in the middle of its hop.
    const f = span(k, 1 - k, sim.links[link])
    fill.current.visible = f > 0.01 && left > 0.01
    fill.current.scale.x = Math.max(f * left, 0.01)
  })

  return (
    <group
      position={[from.x + (to.x - from.x) * k, SLAB_Y, from.z + (to.z - from.z) * k]}
      rotation-y={-Math.atan2(to.z - from.z, to.x - from.x)}
    >
      <mesh ref={base} geometry={line} material={baseMat} frustumCulled={false} renderOrder={2} raycast={() => null} />
      <mesh ref={fill} geometry={line} material={fillMat} frustumCulled={false} renderOrder={3} raycast={() => null} />
    </group>
  )
}

export function Platforms() {
  return (
    <>
      {PATH.map((_, i) => (
        <Platform key={i} index={i} />
      ))}
      {LINKS.map((_, i) => (
        <Connector key={i} link={i} />
      ))}
    </>
  )
}
