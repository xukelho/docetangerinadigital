import { Component, Suspense, lazy, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { COLUMNS, PATH, column } from './path'
import { Site } from './Site'
import { Story } from './Story'
import { followScroll, forward } from './scroll'
import { advance, chooseRoute, continueJourney, markReady, sim, skip, start, useView } from './scene/sim'
import type { TownControls } from './scene/pedorido/Town'
import { SceneSettings } from './scene/pedorido/SceneSettings'
import { adjust, defaults, getSettings, setDistance } from './scene/pedorido/settings'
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
  const stop = PATH[index]
  const ended = phase === 'playing' && !moving && !stop.next.length
  /** While the journey runs, scrolling moves along the road instead of down the page. */
  const locked = !skipped && !ended
  const controls = useRef<HTMLDivElement>(null)
  const town = useRef<TownControls>(null)
  const [softwareTown, setSoftwareTown] = useState(false)

  useLayoutEffect(() => {
    document.documentElement.dataset.locked = String(locked)
  }, [locked])
  useEffect(() => {
    if (phase !== 'town') return followScroll(locked)
  }, [locked, phase])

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
      if (phase === 'town') return
      if (e.target instanceof HTMLTextAreaElement) return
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
  }, [locked, phase])

  // Keep keyboard focus in the page when a button that was used goes away.
  useEffect(() => {
    if (phase === 'playing' && !moving && document.activeElement === document.body) controls.current?.focus({ preventScroll: true })
  }, [phase, index, moving])

  const hover = (v: number) => () => void (sim.hoverTarget = v)
  const resetView = () => {
    adjust({ cameraDistanceM: defaults.cameraDistanceM, cameraHeightM: defaults.cameraHeightM })
    town.current?.reset()
  }
  const begin = () => {
    sim.hoverTarget = 0
    start()
  }

  return (
    <>
    <main className="journey" data-phase={phase} data-open={!locked}>
      <div className="stage" data-ready={ready}>
        <Suspense fallback={null}>
          {softwareTown ? (
            phase === 'town' ? <SoftwareTown controls={town} /> : <Wire tint="cool" figure={world} />
          ) : (
            <SceneBoundary onFailure={() => {
              setSoftwareTown(true)
              markReady()
              if (phase !== 'idle' && phase !== 'town') skip()
            }}>
              <Scene town={phase === 'town'} controls={town} />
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

      {ready && phase !== 'playing' && phase !== 'town' && (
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

      {phase === 'town' && (
        <section className="town" aria-label="3D view of Pedorido from Rio Mau, at the confluence of the Douro and Arda rivers">
          <div className="place">
            <h2>Pedorido</h2>
            <p>View from Rio Mau</p>
          </div>
          <SceneSettings resetView={resetView} />
          <div className="map-tools" role="group" aria-label="Map controls">
            <button title="Zoom in" aria-label="Zoom in" onClick={() => setDistance(getSettings().cameraDistanceM * .8)}>
              <svg viewBox="0 0 24 24" aria-hidden><path d="M4 12h16M12 4v16" /></svg>
            </button>
            <button title="Zoom out" aria-label="Zoom out" onClick={() => setDistance(getSettings().cameraDistanceM * 1.25)}>
              <svg viewBox="0 0 24 24" aria-hidden><path d="M4 12h16" /></svg>
            </button>
            <button title="Reset view" aria-label="Reset view" onClick={resetView}>
              <svg viewBox="0 0 24 24" aria-hidden><path d="M4 10a8 8 0 1 1 1 7M4 4v6h6" /></svg>
            </button>
          </div>
          <button className="continue" onClick={softwareTown ? toSite : continueJourney}>Continue <Arrow /></button>
          <div className="map-credit">
            <a href="https://openfreemap.org/" target="_blank" rel="noreferrer">OpenFreeMap</a>{' · '}
            <a href="https://openmaptiles.org/" target="_blank" rel="noreferrer">© OpenMapTiles</a>{' · '}
            <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a>{' · EU-DEM'}
          </div>
        </section>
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
