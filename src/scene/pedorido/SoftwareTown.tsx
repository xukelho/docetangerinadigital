import { useEffect, useRef, useState } from 'react'
import { PerspectiveCamera, Vector3 } from 'three'
import { reducedMotion } from '../sim'
import { pulseRadius } from './pulse'
import { particleSize, riverParticles } from './current'
import { defaults, visibilityAt } from './settings'
import { positionView, center, resizeView } from './view'
import RasterWorker from './raster.worker.ts?worker&inline'
import type { ViewRequest, RasterFrame } from './raster.worker'
import reliefUrl from './relief.bin?url'
import banksUrl from './banks.png'

async function readBanks() {
  const img = new Image()
  img.src = banksUrl
  await img.decode()
  const canvas = document.createElement('canvas')
  canvas.width = img.width
  canvas.height = img.height
  const ctx = canvas.getContext('2d')!
  ctx.drawImage(img, 0, 0)
  return ctx.getImageData(0, 0, img.width, img.height).data
}

// Without WebGL, draw the model on a worker and animate particles over its water pixels.
// Keep at most one render in flight, then render the final pose at full size.
export default function SoftwareTown() {
  const water = useRef<HTMLCanvasElement>(null)
  const map = useRef<HTMLCanvasElement>(null)
  const [status, setStatus] = useState('Drawing Pedorido…')

  useEffect(() => {
    const canvas = map.current!
    const layer = canvas.parentElement!
    const ink = canvas.getContext('2d')!
    let raster: RasterFrame | undefined
    let waterMask: Uint8Array
    let previous = -1
    const ctx = water.current!.getContext('2d')!
    const worker = new RasterWorker()
    const camera = new PerspectiveCamera(48, 1, 2, 8900)
    positionView(camera, new Vector3(), defaults)
    const pending = camera.clone(), shown = camera.clone()
    const point = new Vector3()
    const { geometry, update } = riverParticles()
    const { position, fade } = geometry.attributes
    let frame = 0, last = 0, timer = 0, radius = 0, pendingRadius = 0
    let ready = false, busy = false, dirty = true, visible = true, moving = false

    function particles(ms: number) {
      frame = 0
      if (!visible || !raster) return
      const { clientWidth: w, clientHeight: h } = canvas
      frame = requestAnimationFrame(particles)
      const reach = pulseRadius(w / h)
      layer.style.opacity = reach ? '1' : '0'
      if (!reach) return
      const { frame: drawing, ranges } = raster
      if (reach !== previous) {
        // Worker ranges are 3D distances in decimetres, including altitude.
        for (let i = 0; i < ranges.length; i++) {
          const t = Math.min(1, Math.max(0, (reach * 10 - ranges[i]) / 80))
          drawing.data[4 * i + 3] = 255 * t * t * (3 - 2 * t)
        }
        ink.putImageData(drawing, 0, 0)
        previous = reach
      }
      if (last && !reducedMotion()) update(Math.min((ms - last) / 1000, .1))
      last = ms
      ctx.clearRect(0, 0, w, h)
      ctx.fillStyle = '#b0b0b0'
      for (let i = 0; i < position.count; i++) {
        point.fromBufferAttribute(position, i)
        const visibility = visibilityAt(Math.hypot(point.x - center.x, point.z - center.y), radius)
        if (!visibility) continue
        point.project(shown)
        if (Math.abs(point.z) > 1 || Math.abs(point.x) > 1 || Math.abs(point.y) > 1) continue
        const x = (1 + point.x) * w / 2, y = (1 - point.y) * h / 2
        const pixel = Math.floor(y * drawing.height / h) * drawing.width + Math.floor(x * drawing.width / w)
        if (!waterMask[pixel]) continue
        ctx.globalAlpha = fade.getX(i) * visibility * drawing.data[4 * pixel + 3] / 255
        ctx.fillRect(x - particleSize / 2, y - .5, particleSize, 1)
        ctx.fillRect(x - .5, y - particleSize / 2, 1, particleSize)
      }
    }

    function request() {
      if (!ready || !visible || !dirty || busy) return
      const { clientWidth: w, clientHeight: h } = canvas
      if (!w || !h) return
      dirty = false
      busy = true
      const scale = Math.min(moving ? 1 : 2, (moving ? 950 : 2400) / Math.max(w, h))
      resizeView(camera, w / h)
      pending.copy(camera)
      const { near, matrixWorld, matrixWorldInverse, projectionMatrix } = camera
      const values = defaults
      pendingRadius = values.drawRadiusM
      worker.postMessage({
        width: Math.round(w * scale), height: Math.round(h * scale), scale,
        lens: { near, matrixWorld, matrixWorldInverse, projectionMatrix }, values,
      } satisfies ViewRequest)
    }

    function invalidate() {
      dirty = true
      moving = true
      clearTimeout(timer)
      timer = window.setTimeout(() => {
        moving = false
        dirty = true
        request()
      }, 140)
      request()
    }

    worker.onmessage = ({ data }: MessageEvent<RasterFrame>) => {
      busy = false
      shown.copy(pending)
      radius = pendingRadius
      raster = data
      previous = -1
      canvas.width = data.frame.width
      canvas.height = data.frame.height
      waterMask = new Uint8Array(data.ranges.length)
      for (let i = 0; i < waterMask.length; i++) {
        if (data.frame.data[4 * i + 3] === 0) waterMask[i] = 1
      }
      setStatus('')
      if (!frame) frame = requestAnimationFrame(particles)
      request()
    }
    const controller = new AbortController()
    const onFailure = () => {
      if (!controller.signal.aborted) setStatus('Could not draw Pedorido. Reload to try again.')
    }
    worker.onerror = onFailure
    Promise.all([
      fetch(reliefUrl, { signal: controller.signal }).then(response => response.arrayBuffer()),
      readBanks(),
    ]).then(([data, banks]) => {
      if (controller.signal.aborted) return
      worker.postMessage({ data, banks }, [data, banks.buffer])
      ready = true
      request()
    }).catch(onFailure)

    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      if (visible) {
        request()
        if (!frame) frame = requestAnimationFrame(particles)
      }
    })
    observer.observe(canvas)
    const resize = new ResizeObserver(() => {
      const ratio = Math.min(2, devicePixelRatio)
      ctx.canvas.width = Math.round(canvas.clientWidth * ratio)
      ctx.canvas.height = Math.round(canvas.clientHeight * ratio)
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
      invalidate()
    })
    resize.observe(canvas)
    return () => {
      controller.abort()
      worker.terminate()
      cancelAnimationFrame(frame)
      clearTimeout(timer)
      observer.disconnect()
      resize.disconnect()
      geometry.dispose()
    }
  }, [])

  return (
    <div className="software-town">
      <canvas ref={map} aria-hidden />
      <canvas ref={water} aria-hidden />
      {status && <p role="status">{status}</p>}
    </div>
  )
}
