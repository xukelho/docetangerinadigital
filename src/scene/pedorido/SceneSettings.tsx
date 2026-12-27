import { useState } from 'react'
import { adjust, defaults, distanceRange, heightRange, useSettings, type Settings } from './settings'

const fields = [
  { key: 'cameraDistanceM', label: 'Camera distance', unit: 'm', ...distanceRange, step: 1 },
  { key: 'cameraHeightM', label: 'Camera height', unit: 'm', ...heightRange, step: 1 },
  { key: 'heightScale', label: 'Height-map intensity', unit: '×', min: .25, max: 2.5, step: .05 },
  { key: 'drawRadiusM', label: 'Draw radius', unit: 'm', min: 100, max: 6000, step: 25 },
  { key: 'structureDetail', label: 'Structure detail', unit: '', min: 1, max: 4, step: 1 },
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
            <output htmlFor={key}>{key === 'structureDetail' && 'Level '}{values[key]} {unit}</output>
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
