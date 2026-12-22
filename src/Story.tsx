import { useRef, useState } from 'react'
import { PATH, PROBLEMS, ROUTES, mailto, message, read, type Route } from './path'
import { chooseProblem, chooseRoute, returnToFork, sim, useView } from './scene/sim'

const RoadArrow = ({ up }: { up: boolean }) => (
  <svg className={up ? 'up' : 'down'} viewBox="0 0 24 24" width="22" height="22" aria-hidden>
    <path d="M5 12h14m-6-6 6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)

/** The message the journey has written, to change and take along. */
function Send({ text, route }: { text: string; route: Route }) {
  const field = useRef<HTMLTextAreaElement>(null)
  const [value, setValue] = useState(text)
  const [copied, setCopied] = useState(false)
  const other = ROUTES.find((r) => r.id !== route)!

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
    } catch {
      // Not allowed to copy: select it, so the visitor can.
      field.current?.select()
    }
  }

  return (
    <div className="send">
      <textarea
        ref={field}
        aria-label="Your message"
        rows={3}
        value={value}
        onChange={(e) => {
          setValue(e.target.value)
          setCopied(false)
        }}
      />
      <div className="actions">
        <a href={mailto(value)}>Send it by email</a>
        <button onClick={copy}>{copied ? 'Copied' : 'Copy it'}</button>
        <button onClick={returnToFork}>See the other road: {other.label.replace(/^An? /, '')}</button>
      </div>
    </div>
  )
}

/** What the current tile says, and what it asks. */
export function Story() {
  const { index, moving, problem } = useView()
  const stop = PATH[index]
  const eye = (r: Route | null) => () => void (sim.eyed = r)

  return (
    <section className="story" data-moving={moving} aria-live="polite" key={index}>
      <h2>{stop.title}</h2>
      <p>{read(stop.text, problem)}</p>

      {stop.asks === 'problem' && (
        <div className="choices">
          {PROBLEMS.map((p) => (
            <button key={p.id} disabled={moving} onClick={() => chooseProblem(p.id)}>
              {p.label}
            </button>
          ))}
        </div>
      )}

      {stop.asks === 'route' && (
        <div className="choices roads">
          {ROUTES.map((r, i) => (
            <button
              key={r.id}
              disabled={moving}
              onClick={() => chooseRoute(r.id)}
              onPointerEnter={eye(r.id)}
              onPointerLeave={eye(null)}
              onFocus={eye(r.id)}
              onBlur={eye(null)}
            >
              <RoadArrow up={i === 0} />
              <strong>{r.label}</strong>
              <small>{r.text}</small>
            </button>
          ))}
        </div>
      )}

      {stop.message === 'draft' && <blockquote className="draft">{message(problem, null)}</blockquote>}
      {stop.message === 'send' && stop.route && <Send text={message(problem, stop.route)} route={stop.route} />}
    </section>
  )
}
