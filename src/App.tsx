import { Component, Suspense, lazy, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { COLUMNS, PATH, column } from './path'
import { Site } from './Site'
import { Story } from './Story'
import { followScroll, forward } from './scroll'
import { advance, chooseRoute, tick, reducedMotion, markReady, sim, skip, start, useView } from './scene/sim'
import { activeStyle, previewStyle, styles, type TownStyle } from './scene/pedorido/styles'
import { Wire } from './site/Wire'
import { world } from './site/figures'

const Scene = lazy(() => import('./scene/Scene'))
const SoftwareTown = lazy(() => import('./scene/pedorido/SoftwareTown'))

class SceneBoundary extends Component<{ children: ReactNode; onFailure(): void }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch() {
    this.props.onFailure()
  }
  render() {
    return this.state.failed ? null : this.props.children
  }
}

const Arrow = ({ down }: { down?: boolean }) => (
  <svg style={down ? { rotate: '90deg' } : undefined} viewBox="0 0 24 24" width="22" height="22" aria-hidden>
    <path d="M5 12h14m-6-6 6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)

const announce = (i: number) =>
  [`Stop ${column(i) + 1} of ${COLUMNS}`, PATH[i].milestone && 'milestone reached'].filter(Boolean).join(', ')

export default function App() {
  const { ready, phase, index, moving, skipped } = useView()
  const [style, setStyle] = useState(activeStyle)
  const [replay, setReplay] = useState(0)
  const showStyle = (next: TownStyle) => {
    previewStyle(next)
    setStyle(next)
    setReplay(n => n + 1)
  }
  const stop = PATH[index]
  const ended = phase === 'playing' && !moving && !stop.next.length
  /** While the journey runs, scrolling moves along the road instead of down the page. */
  const locked = !skipped && !ended
  const controls = useRef<HTMLDivElement>(null)
  const [softwareTown, setSoftwareTown] = useState(false)

  useLayoutEffect(() => {
    document.documentElement.dataset.locked = String(locked)
  }, [locked])
  useEffect(() => followScroll(locked), [locked])

  // A link to a part of the website opens it there.
  useEffect(() => {
    if (location.hash.length < 2 || !document.getElementById(location.hash.slice(1))) return
    skip()
    requestAnimationFrame(() => document.getElementById(location.hash.slice(1))?.scrollIntoView())
  }, [])

  const toSite = () => {
    skip()
    requestAnimationFrame(() => {
      const site = document.getElementById('site')
      site?.scrollIntoView()
      site?.focus({ preventScroll: true })
    })
  }

  useEffect(() => {
    if (!locked) return
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return
      if (e.target instanceof HTMLSelectElement || e.target instanceof HTMLTextAreaElement) return
      const split = sim.phase === 'playing' && PATH[sim.index].asks === 'route'
      const space = e.key === ' ' && !(e.target instanceof HTMLButtonElement)
      if (split && e.key === 'ArrowUp') chooseRoute('ai')
      else if (split && e.key === 'ArrowDown') chooseRoute('software')
      else if (space || ['ArrowRight', 'ArrowDown', 'PageDown'].includes(e.key)) forward()
      else return
      e.preventDefault()
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [locked])

  // Keep keyboard focus in the page when a button that was used goes away.
  useEffect(() => {
    if (phase === 'playing' && !moving && document.activeElement === document.body) controls.current?.focus({ preventScroll: true })
  }, [phase, index, moving])

  const hover = (v: number) => () => void (sim.hoverTarget = v)
  const begin = () => {
    sim.hoverTarget = 0
    start()
  }

  return (
    <>
    <main className="journey" data-phase={phase} data-open={!locked} data-reveal={phase === 'playing' && !!stop.milestone}>
      <div className="stage" data-ready={ready}>
        <Suspense fallback={null}>
          {softwareTown ? (
            <SoftwareJourney />
          ) : (
            <SceneBoundary onFailure={() => {
              setSoftwareTown(true)
              markReady()
            }}>
              <Scene started={phase !== 'idle'} />
            </SceneBoundary>
          )}
        </Suspense>
      </div>

      <h1 className="welcome">
        <span className="greeting">Welcome to </span>
        <span className="name">
          <span>Doce Tangerina</span> <span>Digital</span>
        </span>
      </h1>

      {ready && phase !== 'playing' && (
        <>
          {/* The object starts it too. The button below is the one for keyboards and screen readers. */}
          <div className="object" aria-hidden onClick={begin} onPointerEnter={hover(1)} onPointerLeave={hover(0)} />
          <button
            className="start"
            disabled={phase !== 'idle'}
            onClick={begin}
            onPointerEnter={hover(1)}
            onPointerLeave={hover(0)}
            onFocus={hover(1)}
            onBlur={hover(0)}
          >
            Start
          </button>
        </>
      )}

      <div className="town-style" role="group" aria-label="Town appearance">
        <select aria-label="Town style" value={style} onChange={e => showStyle(e.target.value as TownStyle)}>
          {styles.map(name => <option key={name}>{name}</option>)}
        </select>
        {phase === 'playing' && stop.milestone && (
          <button type="button" disabled={moving} onClick={() => showStyle(style)} title="Replay pulse" aria-label="Replay pulse">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M3 11a9 9 0 1 1 2 7M3 4v7h7" />
            </svg>
          </button>
        )}
      </div>
      {phase === 'playing' && stop.milestone && (
        <div key={index + '-' + replay} className="map-credit" data-final={!stop.next.length}>
            <a href="https://openfreemap.org/" target="_blank" rel="noreferrer">OpenFreeMap</a>{' · '}
            <a href="https://openmaptiles.org/" target="_blank" rel="noreferrer">© OpenMapTiles</a>{' · '}
            <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a>{' · EU-DEM'}
        </div>
      )}

      {!ended && (
        <button className="skip" onClick={toSite} aria-label="Skip the journey and go to the website">
          Skip the journey
          <Arrow down />
        </button>
      )}

      {phase === 'playing' && <Story />}

      {phase === 'playing' && (
        <div className="controls" ref={controls} tabIndex={-1} role="group" aria-label="Move along the path">
          {stop.next.length === 1 && !stop.asks && (
            <button aria-label="Next stop" onClick={advance}>
              <Arrow />
            </button>
          )}
          {ended && (
            <button aria-label="Continue to the website" onClick={toSite}>
              <Arrow down />
            </button>
          )}
        </div>
      )}
      <p className="sr" aria-live="polite">
        {phase === 'playing' && !moving ? announce(index) : ''}
      </p>
    </main>
    <Site locked={locked} />
    </>
  )
}

// Keep the journey clock independent of the lazy map and its raster worker.
function SoftwareJourney() {
  const { phase } = useView()
  const ball = useRef<HTMLDivElement>(null)
  const road = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let last = performance.now(), frame = 0
    const draw = (now: number) => {
      tick((now - last) / 1000)
      last = now
      if (road.current && ball.current) {
        const t = Math.max(0, sim.hopT)
        const step = PATH[sim.index].step + (PATH[sim.next].step - PATH[sim.index].step) * t
        road.current.style.transform = 'translateX(' + (-step * 100) + '%)'
        ball.current.style.transform = 'translateY(' + (reducedMotion() ? 0 : -65 * Math.sin(Math.PI * t)) + '%)'
      }
      frame = requestAnimationFrame(draw)
    }
    frame = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(frame)
  }, [])
  return <>
    {phase !== 'idle' && <Suspense fallback={null}><SoftwareTown /></Suspense>}
    {phase === 'playing' && (
      <div className="software-road" ref={road} aria-hidden>
        {PATH.filter((stop, i) => stop.step === i).map(stop =>
          <span key={stop.step} data-milestone={!!stop.milestone} style={{ left: stop.step * 100 + '%' }} />)}
      </div>
    )}
    <div className="software-ball" ref={ball}><Wire tint="cool" figure={world} /></div>
  </>
}
