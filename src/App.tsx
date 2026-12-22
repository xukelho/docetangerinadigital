import { Component, Suspense, lazy, useEffect, useLayoutEffect, useRef, type ReactNode } from 'react'
import { COLUMNS, PATH, column } from './path'
import { Site } from './Site'
import { Story } from './Story'
import { followScroll, forward } from './scroll'
import { advance, chooseRoute, sim, skip, start, useView } from './scene/sim'

const Scene = lazy(() => import('./scene/Scene'))

/** Without WebGL the page still says whose it is. */
class SceneBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  /** No journey: open the website straight away. */
  componentDidCatch() {
    skip()
  }
  render() {
    return this.state.failed ? (
      <p className="fallback">This page needs WebGL. Turn on hardware acceleration or try another browser.</p>
    ) : (
      this.props.children
    )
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
    <main className="journey" data-phase={phase} data-open={!locked}>
      <div className="stage" data-ready={ready}>
        <SceneBoundary>
          <Suspense fallback={null}>
            <Scene />
          </Suspense>
        </SceneBoundary>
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
