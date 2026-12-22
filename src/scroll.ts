import { PATH } from './path'
import { advance, reducedMotion, sim, start } from './scene/sim'

/** One step along the road. At the split it asks for a choice instead of making one. */
export function forward() {
  if (sim.phase === 'idle') return start()
  if (sim.phase !== 'playing' || sim.hopT >= 0) return
  if (PATH[sim.index].asks !== 'route') return advance()
  if (reducedMotion()) return
  document.querySelectorAll('.roads button').forEach((b, i) =>
    b.animate([{ translate: 0 }, { translate: `0 ${i ? 7 : -7}px` }, { translate: 0 }], { duration: 420, easing: 'ease-out' }),
  )
}

/** A pause this long (ms) starts a new scroll gesture. */
const PAUSE = 200
/** Someone who keeps scrolling takes a step this often (ms), which leaves time to see each tile. */
const KEEP_GOING = 1800
/** Before this (ms), a jump in speed is the browser joining events, not a second gesture. */
const SETTLE = 900
const SWIPE = 40

let lastEvent = 0
let lastStep = -Infinity
let lastDelta = 0

/**
 * Scrolling or swiping down moves along the road while the page is locked; up
 * does nothing, since the tiles behind are gone. One gesture is one step: a
 * trackpad keeps sending events long after the fingers have left it.
 */
export function followScroll(locked: boolean) {
  const onWheel = (e: WheelEvent) => {
    if (e.ctrlKey) return // zooming
    const now = performance.now()
    const fresh = now - lastEvent > PAUSE || (now - lastStep > SETTLE && e.deltaY > lastDelta * 2.5 + 20)
    lastEvent = now
    lastDelta = Math.max(e.deltaY, 0)
    if (!locked) {
      // The gesture that reached the last tile must not run on into the website.
      if (!fresh && scrollY === 0) e.preventDefault()
      return
    }
    e.preventDefault()
    if ((!fresh && now - lastStep < KEEP_GOING) || e.deltaY <= 0 || sim.hopT >= 0 || sim.phase === 'digitizing') return
    lastStep = now
    forward()
  }

  let from: number | null = null
  const onTouchStart = (e: TouchEvent) => {
    from = e.touches.length === 1 && !(e.target instanceof HTMLTextAreaElement) ? e.touches[0].clientY : null
  }
  const onTouchEnd = (e: TouchEvent) => {
    if (locked && from !== null && from - e.changedTouches[0].clientY > SWIPE) forward()
    from = null
  }

  addEventListener('wheel', onWheel, { passive: false })
  addEventListener('touchstart', onTouchStart, { passive: true })
  addEventListener('touchend', onTouchEnd, { passive: true })
  return () => {
    removeEventListener('wheel', onWheel)
    removeEventListener('touchstart', onTouchStart)
    removeEventListener('touchend', onTouchEnd)
  }
}
