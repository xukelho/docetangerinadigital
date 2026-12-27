import { useEffect, useImperativeHandle, useRef, type Ref } from 'react'
import { MathUtils, PerspectiveCamera, Vector3 } from 'three'
import { reducedMotion } from '../sim'
import type { TownControls } from './Town'
import { riverParticles, target, viewpoint } from './current'
import panorama from './panorama.png'

// For browsers without WebGL, the same model is pre-rendered from Rio Mau.
// Water is transparent. Project the live particles behind it using that lens.
const width = 2080, height = 1220
const fov = 2 * Math.atan(height / 850 * Math.tan(Math.PI * 24 / 180)) * 180 / Math.PI

export default function Panorama({ controls }: { controls: Ref<TownControls> }) {
  const panel = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const view = useRef({ scale: 1, x: 0, y: 0 })

  function paint() {
    const el = panel.current!
    const { clientWidth: w, clientHeight: h } = el.parentElement!
    const v = view.current
    const scale = Math.max(w / width, Math.min(h / 850, w / 640) * v.scale)
    const boundX = Math.max(0, (width * scale - w) / 2)
    const boundY = Math.max(0, (height * scale - h) / 2)
    v.x = MathUtils.clamp(v.x, -boundX, boundX)
    v.y = MathUtils.clamp(v.y, -boundY, boundY)
    el.style.transform = `translate(${v.x}px, ${v.y}px) scale(${scale})`
  }
  useImperativeHandle(controls, () => ({
    reset() {
      view.current = { scale: 1, x: 0, y: 0 }
      paint()
    },
    zoom(factor) {
      view.current.scale = MathUtils.clamp(view.current.scale / factor, .8, 3)
      paint()
    },
  }), [])

  useEffect(() => {
    paint()
    const ctx = canvas.current!.getContext('2d')!
    const camera = new PerspectiveCamera(fov, width / height, 5, 8900)
    camera.position.copy(viewpoint)
    camera.lookAt(target)
    camera.updateMatrixWorld()
    const point = new Vector3()
    const { geometry, update } = riverParticles()
    const { position, fade } = geometry.attributes
    let frame = 0
    const still = reducedMotion()
    const draw = (ms: number) => {
      ctx.clearRect(0, 0, width, height)
      ctx.fillStyle = '#b0b0b0'
      update(ms * .001)
      for (let i = 0; i < position.count; i++) {
        point.fromBufferAttribute(position, i).project(camera)
        if (point.z > 1 || Math.abs(point.x) > 1 || Math.abs(point.y) > 1) continue
        const x = Math.round((1 + point.x) * width / 2), y = Math.round((1 - point.y) * height / 2)
        ctx.globalAlpha = fade.getX(i)
        ctx.fillRect(x - 3, y, 7, 1)
        ctx.fillRect(x, y - 3, 1, 7)
      }
      if (!still) frame = requestAnimationFrame(draw)
    }
    const observer = new IntersectionObserver(([entry]) => {
      cancelAnimationFrame(frame)
      if (entry.isIntersecting) draw(performance.now())
    })
    observer.observe(canvas.current!)
    addEventListener('resize', paint)
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      geometry.dispose()
      removeEventListener('resize', paint)
    }
  }, [])

  return (
    <div className="panorama" ref={panel} style={{ width, height }}
      onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
      onPointerMove={(e) => {
        if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
        view.current.x += e.movementX
        view.current.y += e.movementY
        paint()
      }}>
      <canvas ref={canvas} width={width} height={height} aria-hidden />
      <img src={panorama} alt="" draggable={false} />
    </div>
  )
}
