import { useEffect, useImperativeHandle, useRef, type Ref } from 'react'
import { MathUtils, PerspectiveCamera, Vector3 } from 'three'
import { reducedMotion } from '../sim'
import type { TownControls } from './Town'
import { cameraPosition, riverParticles, target } from './current'
import { getSettings, subscribe } from './settings'
import panorama from './panorama.png'

// For browsers without WebGL the model is projected once, at 2× resolution.
// Keep the contours, distance to a black edge and water mask independent.
const width = 2080, height = 1220
const projectionDistance = 460
const fov = 2 * Math.atan(height / 850 * Math.tan(Math.PI * 24 / 180)) * 180 / Math.PI

function paper(canvas: HTMLCanvasElement, image: HTMLImageElement) {
  const ctx = canvas.getContext('2d')!
  ctx.drawImage(image, 0, 0)
  const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height)
  const frame = ctx.createImageData(canvas.width, canvas.height)
  const rgba = frame.data
  let previous = -1
  return (radius: number) => {
    if (radius === previous) return
    previous = radius
    const coverage = new Float32Array(256)
    for (let d = 0; d < 255; d++) coverage[d] = MathUtils.clamp(radius - d / 16, 0, 1)
    for (let i = 0; i < rgba.length; i += 4) {
      const ink = coverage[data[i + 1]]
      const water = data[i + 2]
      const light = water ? 0 : data[i] * (1 - ink)
      rgba[i] = rgba[i + 1] = rgba[i + 2] = light
      rgba[i + 3] = water ? ink * 255 : 255
    }
    ctx.putImageData(frame, 0, 0)
  }
}

export default function Panorama({ controls }: { controls: Ref<TownControls> }) {
  const panel = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const map = useRef<HTMLCanvasElement>(null)
  const offset = useRef({ x: 0, y: 0 })
  const repaint = useRef<() => void>(() => {})

  useImperativeHandle(controls, () => ({
    reset() {
      offset.current = { x: 0, y: 0 }
      repaint.current()
    },
  }), [])

  useEffect(() => {
    const el = panel.current!
    const ctx = canvas.current!.getContext('2d')!
    const camera = new PerspectiveCamera(fov, width / height, 5, 8900)
    camera.position.copy(cameraPosition(projectionDistance))
    camera.lookAt(target)
    camera.updateMatrixWorld()
    const point = new Vector3()
    const { geometry, update } = riverParticles()
    const { position, fade } = geometry.attributes
    let frame = 0, last = 0, scale = 1
    let visible = false, dirty = true
    let drawPaper: ReturnType<typeof paper> | undefined
    const image = new Image()
    image.onload = () => {
      drawPaper = paper(map.current!, image)
      invalidate()
    }
    image.src = panorama

    function draw(ms: number) {
      frame = 0
      const values = getSettings()
      if (dirty) {
        const { clientWidth: w, clientHeight: h } = el.parentElement!
        // Match the apparent zoom of the 3D camera around its target.
        const zoom = projectionDistance / values.cameraDistanceM
        scale = Math.max(w / width, Math.min(h / 850, w / 640) * zoom)
        const x = Math.max(0, (width * scale - w) / 2)
        const y = Math.max(0, (height * scale - h) / 2)
        const v = offset.current
        v.x = MathUtils.clamp(v.x, -x, x)
        v.y = MathUtils.clamp(v.y, -y, y)
        el.style.transform = `translate(${v.x}px, ${v.y}px) scale(${scale})`
        drawPaper?.(values.outlinePx / scale)
        dirty = false
      }
      const moving = !reducedMotion() && (values.douroMps > 0 || values.ardaMps > 0)
      if (moving && last) update(Math.min((ms - last) / 1000, .1), values)
      last = moving ? ms : 0
      ctx.clearRect(0, 0, width, height)
      ctx.fillStyle = '#b0b0b0'
      const size = values.particleSizePx / scale
      const stroke = 1 / scale
      for (let i = 0; i < position.count; i++) {
        point.fromBufferAttribute(position, i).project(camera)
        if (point.z > 1 || Math.abs(point.x) > 1 || Math.abs(point.y) > 1) continue
        const x = (1 + point.x) * width / 2, y = (1 - point.y) * height / 2
        ctx.globalAlpha = fade.getX(i)
        ctx.fillRect(x - size / 2, y - stroke / 2, size, stroke)
        ctx.fillRect(x - stroke / 2, y - size / 2, stroke, size)
      }
      if (moving) frame = requestAnimationFrame(draw)
    }

    function invalidate() {
      dirty = true
      if (visible && !frame) frame = requestAnimationFrame(draw)
    }
    repaint.current = invalidate
    const unsubscribe = subscribe(invalidate)
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      if (visible) invalidate()
      else {
        cancelAnimationFrame(frame)
        frame = last = 0
      }
    })
    observer.observe(el)
    addEventListener('resize', invalidate)
    return () => {
      image.onload = null
      cancelAnimationFrame(frame)
      observer.disconnect()
      unsubscribe()
      geometry.dispose()
      removeEventListener('resize', invalidate)
    }
  }, [])

  return (
    <div className="panorama" ref={panel} style={{ width, height }}
      onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
      onPointerMove={(e) => {
        if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
        offset.current.x += e.movementX
        offset.current.y += e.movementY
        repaint.current()
      }}>
      <canvas ref={canvas} width={width} height={height} aria-hidden />
      <canvas ref={map} width={2 * width} height={2 * height} aria-hidden />
    </div>
  )
}
