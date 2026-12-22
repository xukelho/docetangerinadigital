import { useEffect, useRef } from 'react'
import { reducedMotion } from '../scene/sim'

export type V3 = readonly [number, number, number]
export type Tint = 'cool' | 'warm' | 'dark'

/** The same thin line, neon glow and light as the object on the road. */
const TINTS = {
  cool: { line: '0, 84, 158', glow: '0, 184, 255', glowA: 0.09, core: '26, 200, 255' },
  warm: { line: '158, 56, 20', glow: '255, 128, 51', glowA: 0.11, core: '255, 140, 60' },
  dark: { line: '150, 226, 255', glow: '0, 164, 255', glowA: 0.13, core: '60, 200, 255' },
}
const GLOW_WIDTHS = [11, 7, 3.5]
const CAMERA = 4.2

/** Turn first, then draw. Units: the object is about 1 from its centre to its edge. */
export class Pen {
  lines: number[][] = []
  lights: number[][] = []
  weights: Record<string, number> = {}
  private m = [1, 0, 0, 1]

  turn(yaw: number, pitch: number) {
    this.m = [Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch)]
  }
  /** x and y on screen (y down), and nearness. */
  private place([x, y, z]: V3) {
    const [cy, sy, cp, sp] = this.m
    const x1 = x * cy + z * sy
    const z1 = z * cy - x * sy
    const y1 = y * cp - z1 * sp
    const z2 = z1 * cp + y * sp
    const s = CAMERA / (CAMERA - z2)
    return [x1 * s, -y1 * s, z2]
  }
  line(a: V3, b: V3, alpha = 1) {
    if (alpha > 0.01) this.lines.push([...this.place(a), ...this.place(b), alpha])
  }
  loop(points: V3[], alpha = 1) {
    points.forEach((p, i) => this.line(p, points[(i + 1) % points.length], alpha))
  }
  /** A circle that always faces the visitor. */
  ring(at: V3, radius: number, alpha = 1) {
    const [x, y, z] = this.place(at)
    const r = (radius * CAMERA) / (CAMERA - z)
    for (let i = 0; i < 24; i++) {
      const [a, b] = [(i / 12) * Math.PI, ((i + 1) / 12) * Math.PI]
      this.lines.push([x + Math.cos(a) * r, y + Math.sin(a) * r, z, x + Math.cos(b) * r, y + Math.sin(b) * r, z, alpha])
    }
  }
  light(at: V3, size: number, strength = 1) {
    this.lights.push([...this.place(at), size, strength])
  }
  /** How far the figure has changed into one of its shapes, 0..1. */
  is(mode: string) {
    return this.weights[mode] ?? 0
  }
}

export type Figure = (pen: Pen, t: number, pointer: readonly [number, number]) => void

/** Draws a figure on a small canvas. Only runs while it is on screen. */
export function Wire({ figure, tint, mode = '', scale = 0.33 }: { figure: Figure; tint: Tint; mode?: string; scale?: number }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const wanted = useRef(mode)
  const redraw = useRef<() => void>(undefined)

  useEffect(() => {
    wanted.current = mode
    if (reducedMotion()) redraw.current?.()
  }, [mode])

  useEffect(() => {
    const el = canvas.current!
    const g = el.getContext('2d')!
    const c = TINTS[tint]
    const still = reducedMotion()
    const pointer: [number, number] = [0, 0]
    const aim: [number, number] = [0, 0]
    const weights: Record<string, number> = { [wanted.current]: 1 }
    let t = 0
    let last = 0
    let frame = 0

    const draw = (dt: number) => {
      t += dt
      weights[wanted.current] ??= 0
      for (const k in weights) weights[k] += ((k === wanted.current ? 1 : 0) - weights[k]) * (still ? 1 : 1 - Math.exp(-dt * 4))
      for (const i of [0, 1] as const) pointer[i] += (aim[i] - pointer[i]) * (1 - Math.exp(-dt * 3))

      const ratio = Math.min(devicePixelRatio, 2)
      const w = el.clientWidth
      const h = el.clientHeight
      if (el.width !== Math.round(w * ratio) || el.height !== Math.round(h * ratio)) {
        el.width = Math.round(w * ratio)
        el.height = Math.round(h * ratio)
      }
      g.setTransform(ratio, 0, 0, ratio, 0, 0)
      g.clearRect(0, 0, w, h)
      g.translate(w / 2, h / 2)
      const s = Math.min(w, h) * scale

      const pen = new Pen()
      pen.weights = weights
      figure(pen, still ? 2 : t, pointer)

      g.lineCap = 'round'
      g.lineJoin = 'round'
      // One path for the whole glow, so corners do not turn into dots.
      g.beginPath()
      for (const [x1, y1, , x2, y2, , a] of pen.lines) {
        if (a < 0.35) continue
        g.moveTo(x1 * s, y1 * s)
        g.lineTo(x2 * s, y2 * s)
      }
      g.strokeStyle = `rgba(${c.glow}, ${c.glowA})`
      for (const width of GLOW_WIDTHS) {
        g.lineWidth = width
        g.stroke()
      }
      g.lineWidth = 1
      for (const [x1, y1, z1, x2, y2, z2, a] of pen.lines) {
        const near = Math.max(0, Math.min(1, 0.5 + (z1 + z2) * 0.42))
        g.strokeStyle = `rgba(${c.line}, ${a * (0.32 + 0.68 * near)})`
        g.beginPath()
        g.moveTo(x1 * s, y1 * s)
        g.lineTo(x2 * s, y2 * s)
        g.stroke()
      }
      for (const [x, y, , size, strength] of pen.lights) {
        const r = size * s
        const light = g.createRadialGradient(x * s, y * s, 0, x * s, y * s, r)
        light.addColorStop(0, `rgba(255, 255, 255, ${strength})`)
        light.addColorStop(0.16, `rgba(255, 255, 255, ${0.85 * strength})`)
        light.addColorStop(0.34, `rgba(${c.core}, ${0.6 * strength})`)
        light.addColorStop(1, `rgba(${c.core}, 0)`)
        g.fillStyle = light
        g.beginPath()
        g.arc(x * s, y * s, r, 0, Math.PI * 2)
        g.fill()
      }
    }

    const run = (now: number) => {
      draw(Math.min((now - last) / 1000, 0.05))
      last = now
      frame = requestAnimationFrame(run)
    }
    redraw.current = () => draw(0)
    const io = new IntersectionObserver(([e]) => {
      cancelAnimationFrame(frame)
      if (!e.isIntersecting) return
      last = performance.now()
      if (still) draw(0)
      else frame = requestAnimationFrame(run)
    })
    io.observe(el)
    const onResize = () => still && draw(0)
    const onMove = (e: PointerEvent) => {
      aim[0] = (e.clientX / innerWidth) * 2 - 1
      aim[1] = (e.clientY / innerHeight) * 2 - 1
    }
    addEventListener('resize', onResize)
    if (!still) addEventListener('pointermove', onMove)
    return () => {
      cancelAnimationFrame(frame)
      io.disconnect()
      removeEventListener('resize', onResize)
      removeEventListener('pointermove', onMove)
    }
  }, [figure, tint, scale])

  return <canvas className="wire" ref={canvas} aria-hidden />
}
