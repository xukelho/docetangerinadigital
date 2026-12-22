import { useEffect, useRef, useState } from 'react'
import { CAUSE, CONTACT_EMAIL, PROBLEMS, PROBLEM_LINE, ROUTE_LINE, mailto, message, type Problem, type Route } from './path'
import { pickProblem, pickRoute, useView } from './scene/sim'
import { Wire } from './site/Wire'
import { arrival, blocks, mind, trouble, world } from './site/figures'
import './site/site.css'

const To = ({ href, onClick, children }: { href: string; onClick?: () => void; children: string }) => (
  <a className="to" href={href} onClick={onClick}>
    <span>{children}</span>
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
      <path d="M5 12h14m-6-6 6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  </a>
)

const RING = 'Tell us what slows you down  •  '

/** The road goes on down the page: a line that fills as you scroll, with a tile at each section. */
function useRoad() {
  const site = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = site.current!
    const stops = [...el.querySelectorAll<HTMLElement>('[data-stop]')]
    let frame = 0
    const update = () => {
      frame = 0
      const box = el.getBoundingClientRect()
      const middle = innerHeight * 0.55
      const last = stops[stops.length - 1].querySelector('h2')!
      // The middle of the last tile, which sits beside the first line of its heading.
      const end = last.getBoundingClientRect().top - box.top + parseFloat(getComputedStyle(last).fontSize) * 0.55
      el.dataset.started = String(middle > box.top + 80)
      el.dataset.arrived = String(middle - box.top >= end)
      el.style.setProperty('--road-end', `${end}px`)
      el.style.setProperty('--road-done', `${Math.max(0, Math.min(end, middle - box.top))}px`)
      stops.forEach((s) => (s.dataset.lit = String(s.querySelector('h2')!.getBoundingClientRect().top < middle)))
    }
    const ask = () => (frame ||= requestAnimationFrame(update))
    const ro = new ResizeObserver(ask)
    ro.observe(el)
    addEventListener('scroll', ask, { passive: true })
    return () => {
      cancelAnimationFrame(frame)
      ro.disconnect()
      removeEventListener('scroll', ask)
    }
  }, [])
  return site
}

const ROUTE_CHOICES: { id: Route | null; label: string }[] = [
  { id: 'ai', label: 'An AI solution' },
  { id: 'software', label: 'Custom software' },
  { id: null, label: 'I am not sure yet' },
]

function Contact() {
  const { problem, route } = useView()
  const [text, setText] = useState(() => message(problem, route))
  const [copied, setCopied] = useState(false)
  const field = useRef<HTMLTextAreaElement>(null)
  const written = useRef({ problem, route })

  // Follow the choices, wherever on the page they are made, and keep what the visitor wrote.
  useEffect(() => {
    const was = written.current
    if (was.problem === problem && was.route === route) return
    written.current = { problem, route }
    setCopied(false)
    setText((now) => {
      if (now === message(was.problem, was.route)) return message(problem, route)
      const next = now.replace(PROBLEM_LINE[was.problem], PROBLEM_LINE[problem])
      return was.route ? next.replace(ROUTE_LINE[was.route], route ? ROUTE_LINE[route] : '').replace(/ {2,}/g, ' ') : next
    })
  }, [problem, route])

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
    } catch {
      field.current?.select()
    }
  }

  return (
    <section id="contact" className="contact" data-stop="last">
      <div className="write">
        <h2>Write to us</h2>
        <p className="lead">Pick what fits, and your first message writes itself. Change anything you like.</p>

        <fieldset>
          <legend>What takes up too much of your day?</legend>
          {PROBLEMS.map((p) => (
            <label key={p.id}>
              <input type="radio" name="problem" checked={problem === p.id} onChange={() => pickProblem(p.id)} />
              <span>{p.label}</span>
            </label>
          ))}
        </fieldset>
        <fieldset>
          <legend>What do you think you need?</legend>
          {ROUTE_CHOICES.map((r) => (
            <label key={r.label}>
              <input type="radio" name="route" checked={route === r.id} onChange={() => pickRoute(r.id)} />
              <span>{r.label}</span>
            </label>
          ))}
        </fieldset>

        <label className="message">
          Your message
          <textarea
            ref={field}
            rows={4}
            value={text}
            onChange={(e) => {
              setText(e.target.value)
              setCopied(false)
            }}
          />
        </label>
        <div className="send-row">
          <a className="box main" href={mailto(text)}>
            Send it by email
          </a>
          <button className="box" onClick={copy}>
            {copied ? 'Copied' : 'Copy it'}
          </button>
        </div>
        <p className="note">
          This opens your own email program. You can also write to <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
        </p>
      </div>
      <Wire figure={arrival} tint="warm" scale={0.27} />
    </section>
  )
}

/** Everything below the journey. It has one goal: that the visitor writes to us. */
export function Site({ locked }: { locked: boolean }) {
  const site = useRoad()
  const { problem } = useView()
  const [shown, setShown] = useState<Problem>(problem)
  useEffect(() => setShown(problem), [problem])

  return (
    <div id="site" className="site" ref={site} tabIndex={-1} inert={locked}>
      <div className="road" aria-hidden />

      <header>
        <a className="brand" href="#site">
          Doce Tangerina <span>Digital</span>
        </a>
        <nav aria-label="Website">
          <a href="#build">What we build</a>
          <a href="#work">How we work</a>
          <a className="box" href="#contact">
            Write to us
          </a>
        </nav>
      </header>

      <section className="opening" data-stop>
        <div>
          <h2>Your work, without the parts that slow it down</h2>
          <p className="lead">We build AI solutions and custom software for work that takes longer than it should.</p>
          <div className="links">
            <To href="#contact">Write to us</To>
            <To href="#build">See what we build</To>
          </div>
        </div>
        <div className="ringed">
          <Wire figure={world} tint="cool" scale={0.29} />
          <svg className="ring" viewBox="0 0 400 400" aria-hidden>
            <path id="ring" d="M200 200m-184 0a184 184 0 1 1 368 0a184 184 0 1 1 -368 0" fill="none" />
            <text>
              <textPath href="#ring" textLength="1150">
                {RING.repeat(3)}
              </textPath>
            </text>
          </svg>
        </div>
      </section>

      <section className="trouble" data-stop>
        <div>
          <h2>What takes up too much of your day?</h2>
          <ul>
            {PROBLEMS.map((p) => (
              <li key={p.id}>
                <button
                  aria-pressed={shown === p.id}
                  onClick={() => pickProblem(p.id)}
                  onPointerEnter={(e) => e.pointerType === 'mouse' && setShown(p.id)}
                  onPointerLeave={() => setShown(problem)}
                >
                  {p.label}
                </button>
              </li>
            ))}
          </ul>
          <div className="cause" aria-live="polite">
            <p key={shown}>{CAUSE[shown]}</p>
          </div>
          <To href="#contact" onClick={() => pickProblem(shown)}>
            Write to us about this
          </To>
        </div>
        <Wire figure={trouble} tint="dark" mode={shown} scale={0.3} />
      </section>

      <section id="build" className="build" data-stop>
        <h2>What we build</h2>
        <article>
          <Wire figure={mind} tint="cool" scale={0.34} />
          <h3>AI solutions</h3>
          <p>
            For work that means reading, writing or answering questions, such as sorting email, finding answers in your
            documents or drafting replies.
          </p>
          <To href="#contact" onClick={() => pickRoute('ai')}>
            Ask about AI
          </To>
        </article>
        <article>
          <Wire figure={blocks} tint="cool" scale={0.34} />
          <h3>Custom software</h3>
          <p>
            For work that follows clear steps, such as handling orders, planning, or moving data between the systems you
            want to keep.
          </p>
          <To href="#contact" onClick={() => pickRoute('software')}>
            Ask about software
          </To>
        </article>
      </section>

      <section id="work" className="work" data-stop>
        <h2>How we work</h2>
        <ol>
          <li>
            <h3>We listen first</h3>
            <p>You show us how the work is done today. We ask questions until we understand it.</p>
          </li>
          <li>
            <h3>You use it early</h3>
            <p>The first version does the one thing you need most. You use it and tell us what to change.</p>
          </li>
          <li>
            <h3>It grows with you</h3>
            <p>We add the rest piece by piece. Your team decides what comes next.</p>
          </li>
        </ol>
      </section>

      <Contact />

      <footer>
        <p>© {new Date().getFullYear()} Doce Tangerina Digital</p>
        <button onClick={() => scrollTo({ top: 0 })}>Back to the journey</button>
      </footer>
    </div>
  )
}
