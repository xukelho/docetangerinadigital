import { useState } from 'react'
import { adjust, defaults, distanceRange, useSettings, type Settings } from './settings'

const fields = [
  { key: 'outlinePx', label: 'Outline', unit: 'px', min: .5, max: 5, step: .25 },
  { key: 'cameraDistanceM', label: 'Camera distance', unit: 'm', ...distanceRange, step: 1 },
  { key: 'particleSizePx', label: 'Particle size', unit: 'px', min: 2, max: 12, step: .25 },
  { key: 'douroMps', label: 'Douro speed', unit: 'm/s', min: 0, max: 15, step: .25 },
  { key: 'ardaMps', label: 'Arda speed', unit: 'm/s', min: 0, max: 15, step: .25 },
] as const

export function SceneSettings({ resetView }: { resetView(): void }) {
  const values = useSettings()
  const [open, setOpen] = useState(() => matchMedia('(min-width: 62rem) and (min-height: 36rem)').matches)
  const [copied, setCopied] = useState<Settings | null>(null)
  const [manualCopy, setManualCopy] = useState(false)
  const json = JSON.stringify(values, null, 2)

  async function copy() {
    try {
      await navigator.clipboard.writeText(json)
      setCopied(values)
    } catch {
      setManualCopy(true)
    }
  }

  return (
    <div className="scene-settings" onKeyDown={e => {
      if (e.key === 'Escape') {
        setOpen(false)
        e.currentTarget.querySelector('button')?.focus()
      }
    }}>
      <button className="settings-toggle" aria-expanded={open} aria-controls="scene-values"
        onClick={() => setOpen(!open)}>
        <svg viewBox="0 0 24 24" aria-hidden>
          <path d="M2 7h3m6 0h11M2 17h11m6 0h3" />
          <circle cx="8" cy="7" r="3" /><circle cx="16" cy="17" r="3" />
        </svg>
        Scene settings
        <svg viewBox="0 0 24 24" aria-hidden><path d="m6 15 6-6 6 6" /></svg>
      </button>
      <div id="scene-values" hidden={!open}>
        {fields.map(({ key, label, unit, ...range }) => (
          <div className="scene-value" key={key}>
            <label htmlFor={key}>{label}</label>
            <output htmlFor={key}>{values[key]} {unit}</output>
            <input id={key} type="range" {...range} value={values[key]}
              aria-valuetext={values[key] + ' ' + unit}
              onChange={e => adjust({ [key]: e.currentTarget.valueAsNumber })} />
          </div>
        ))}
        <div className="settings-actions">
          <button onClick={() => { adjust(defaults); resetView() }}>Defaults</button>
          <button onClick={copy} aria-live="polite">{copied === values ? 'Copied' : 'Copy values'}</button>
        </div>
        {manualCopy && <textarea aria-label="Scene values to copy" autoFocus readOnly
          value={json} onFocus={e => e.currentTarget.select()} />}
      </div>
    </div>
  )
}
