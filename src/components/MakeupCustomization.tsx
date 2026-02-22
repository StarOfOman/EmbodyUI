import { useEffect, useState, useRef } from 'react'
import { fetchCommands } from '../lib/api'

/* ── Types ────────────────────────────────────────────────────────── */

interface MakeupPreset {
  id: string
  name: string
  description: string
  commands: Record<string, number | number[]>
}

interface MakeupAnimation {
  id: string
  name: string
  description: string
  duration: number
  commands: string[]
  update: string
}

interface MakeupMeta {
  floatTemplate: string
  colorTemplate: string
  floatParams: Record<string, string>
  colorParams: Record<string, string>
  presets: MakeupPreset[]
  animations: MakeupAnimation[]
}

/* ── Parse ────────────────────────────────────────────────────────── */

function parseMakeupMeta(mkData: any, presetData: any, animData: any): MakeupMeta {
  const posts: any[] = mkData?.endpoints?.POST ?? []
  let floatTemplate = ''
  let colorTemplate = ''
  let floatParams: Record<string, string> = {}
  let colorParams: Record<string, string> = {}

  for (const ep of posts) {
    const cmd: string = ep.command ?? ''
    if (cmd.includes('{param}_{value}') && !cmd.includes('{r}')) {
      floatTemplate = cmd
      floatParams = ep.variants ?? {}
    } else if (cmd.includes('{r}_{g}_{b}')) {
      colorTemplate = cmd
      colorParams = ep.variants ?? {}
    }
  }

  const rawPresets = presetData?.presets ?? {}
  const presets: MakeupPreset[] = Object.entries(rawPresets).map(([id, p]: [string, any]) => ({
    id,
    name: p.name,
    description: p.description,
    commands: p.commands ?? {},
  }))

  const animations: MakeupAnimation[] = (animData?.animations ?? []).map((a: any) => ({
    id: a.id, name: a.name, description: a.description,
    duration: a.duration, commands: a.commands ?? [], update: a.update ?? '',
  }))

  return { floatTemplate, colorTemplate, floatParams, colorParams, presets, animations }
}

/* ── Animation update functions ─────────────────────────────────── *
 * Returns values keyed by INDEX into the animation's commands array.
 * Array values = RGB color, number values = float.
 * No command strings appear here.
 * ────────────────────────────────────────────────────────────────── */

type AnimValue = number | [number, number, number]

function getMakeupAnimFrame(id: string, t: number, dur: number): Record<number, AnimValue> {
  const p = (t % dur) / dur
  const s = Math.sin(p * Math.PI * 2)
  switch (id) {
    case 'heartbeat':
      // commands[0]: lipstick float, [1]: blusher float, [2]: lip color
      return {
        0: 0.4 + 0.6 * (s * 0.5 + 0.5),
        1: 0.3 + 0.5 * (s * 0.5 + 0.5),
        2: [0.6 + 0.4 * (s * 0.5 + 0.5), 0.10, 0.10],
      }
    case 'color-cycle': {
      // commands[0]: eye primary color, [1]: eye secondary color
      const r = Math.sin(p * Math.PI * 2) * 0.5 + 0.5
      const g = Math.sin(p * Math.PI * 2 + (2 * Math.PI / 3)) * 0.5 + 0.5
      const b = Math.sin(p * Math.PI * 2 + (4 * Math.PI / 3)) * 0.5 + 0.5
      return { 0: [r, g, b], 1: [b, r, g] }
    }
    case 'glow-up':
      // commands[0]: metalness, [1]: eye scattering, [2]: lip scattering
      return {
        0: 0.1 + 0.85 * (s * 0.5 + 0.5),
        1: 0.1 + 0.4 * (s * 0.5 + 0.5),
        2: 0.1 + 0.4 * (s * 0.5 + 0.5),
      }
    case 'mood-ring': {
      // commands[0]: lip color, [1]: eye primary color
      const warm = s * 0.5 + 0.5
      return {
        0: [0.3 + 0.6 * warm, 0.1 + 0.2 * (1 - warm), 0.1 + 0.5 * (1 - warm)],
        1: [0.3 + 0.6 * warm, 0.2 * (1 - warm), 0.3 + 0.5 * (1 - warm)],
      }
    }
    case 'shimmer':
      // commands[0]: metalness, [1]: lip roughness
      return {
        0: Math.random() < 0.2 ? 0.9 : 0.3,
        1: Math.random() < 0.2 ? 0.05 : 0.3,
      }
    case 'bruise': {
      // commands[0]: blusher color, [1]: eye primary color
      const mix = s * 0.5 + 0.5
      return {
        0: [0.2 + 0.1 * mix, 0.1 + 0.3 * (1 - mix), 0.1 + 0.3 * mix],
        1: [0.2 + 0.1 * mix, 0.1 + 0.3 * (1 - mix), 0.1 + 0.3 * mix],
      }
    }
    default:
      return {}
  }
}

/* ── Color picker ────────────────────────────────────────────────── */

function ColorRow({ label, r, g, b, onChange }: {
  label: string; r: number; g: number; b: number
  onChange: (r: number, g: number, b: number) => void
}) {
  const hex = '#' +
    Math.round(r * 255).toString(16).padStart(2, '0') +
    Math.round(g * 255).toString(16).padStart(2, '0') +
    Math.round(b * 255).toString(16).padStart(2, '0')

  const handleHex = (hex: string) => {
    const m = hex.match(/^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i)
    if (m) onChange(parseInt(m[1], 16) / 255, parseInt(m[2], 16) / 255, parseInt(m[3], 16) / 255)
  }

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.4rem' }}>
      <span style={{ width: '10rem', fontSize: '0.7rem', color: '#aaa' }}>{label}</span>
      <input
        type="color"
        value={hex}
        onChange={e => handleHex(e.target.value)}
        style={{ width: '2rem', height: '1.5rem', border: 'none', background: 'none', cursor: 'pointer' }}
      />
      <span style={{ fontSize: '0.7rem', color: '#777', fontFamily: 'monospace' }}>{hex}</span>
    </div>
  )
}

/* ── Component ────────────────────────────────────────────────────── */

interface Props {
  onCommand: (cmd: string) => void
}

export default function MakeupCustomization({ onCommand }: Props) {
  const [meta, setMeta] = useState<MakeupMeta>({
    floatTemplate: '', colorTemplate: '',
    floatParams: {}, colorParams: {}, presets: [], animations: [],
  })
  const [floats, setFloats] = useState<Record<string, number>>({})
  const [colors, setColors] = useState<Record<string, [number, number, number]>>({})
  const [activePreset, setActivePreset] = useState<string | null>(null)
  const [activeAnim, setActiveAnim] = useState<string | null>(null)
  const [showAdvanced, setShowAdvanced] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const animRef = useRef<number | null>(null)
  const animStartRef = useRef(0)

  useEffect(() => {
    let cancelled = false
    async function load() {
      try {
        const [mkData, presetData, animData] = await Promise.all([
          fetchCommands('Customization/Makeup'),
          fetchCommands('Customization/Makeup/Makeup-Presets').catch(() => ({})),
          fetchCommands('Customization/Makeup/Animated-Makeup').catch(() => ({})),
        ])
        if (cancelled) return
        const parsed = parseMakeupMeta(mkData, presetData, animData)
        setMeta(parsed)

        const initF: Record<string, number> = {}
        for (const key of Object.keys(parsed.floatParams)) initF[key] = 0
        setFloats(initF)

        const initC: Record<string, [number, number, number]> = {}
        for (const key of Object.keys(parsed.colorParams)) initC[key] = [0.5, 0.5, 0.5]
        setColors(initC)
      } catch (e) {
        if (!cancelled) setError((e as Error).message)
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    return () => { if (animRef.current) cancelAnimationFrame(animRef.current) }
  }, [])

  /** Send using the param key from API + underscore + value */
  const sendFloat = (param: string, value: number) => {
    onCommand(`${param}_${value.toFixed(2)}`)
  }

  const sendColor = (param: string, r: number, g: number, b: number) => {
    onCommand(`${param}_${r.toFixed(2)}_${g.toFixed(2)}_${b.toFixed(2)}`)
  }

  /** Generic send: dispatches based on whether value is array or number */
  const sendAnimParam = (cmd: string, value: AnimValue) => {
    if (Array.isArray(value)) {
      sendColor(cmd, value[0], value[1], value[2])
    } else {
      sendFloat(cmd, value)
    }
  }

  /** Strip command prefix from key for display using the template */
  const stripPrefix = (key: string, template: string): string => {
    const prefixEnd = template.indexOf('{')
    if (prefixEnd > 0) return key.slice(prefixEnd)
    return key
  }

  const handleFloatSlider = (param: string, sliderVal: number) => {
    const val = sliderVal / 100
    setFloats(prev => ({ ...prev, [param]: val }))
    sendFloat(param, val)
  }

  const handleColorChange = (param: string, r: number, g: number, b: number) => {
    setColors(prev => ({ ...prev, [param]: [r, g, b] }))
    sendColor(param, r, g, b)
  }

  const applyPreset = (preset: MakeupPreset) => {
    setActivePreset(preset.id)
    stopAnimation()
    const newFloats = { ...floats }
    const newColors = { ...colors }
    for (const [param, value] of Object.entries(preset.commands)) {
      if (Array.isArray(value)) {
        newColors[param] = value as [number, number, number]
        sendColor(param, value[0], value[1], value[2])
      } else {
        newFloats[param] = value
        sendFloat(param, value)
      }
    }
    setFloats(newFloats)
    setColors(newColors)
  }

  const stopAnimation = () => {
    if (animRef.current) {
      cancelAnimationFrame(animRef.current)
      animRef.current = null
    }
    setActiveAnim(null)
  }

  const startAnimation = (anim: MakeupAnimation) => {
    if (activeAnim === anim.id) { stopAnimation(); return }
    stopAnimation()
    setActiveAnim(anim.id)
    animStartRef.current = performance.now() / 1000

    const tick = () => {
      const now = performance.now() / 1000
      const t = now - animStartRef.current
      const frame = getMakeupAnimFrame(anim.id, t, anim.duration)
      // Resolve index → command name from API data
      for (const [idx, value] of Object.entries(frame)) {
        const cmd = anim.commands[Number(idx)]
        if (cmd) sendAnimParam(cmd, value as AnimValue)
      }
      animRef.current = requestAnimationFrame(tick)
    }
    animRef.current = requestAnimationFrame(tick)
  }

  if (loading) return null
  if (error) return <p style={{ color: '#f44' }}>Makeup error: {error}</p>

  // Group float params by category (using description text from API)
  const groups: Record<string, [string, string][]> = {
    Blusher: [], 'Eye Makeup': [], Foundation: [], Lipstick: [],
  }
  for (const [key, desc] of Object.entries(meta.floatParams)) {
    if (desc.toLowerCase().includes('blusher')) groups.Blusher.push([key, desc])
    else if (desc.toLowerCase().includes('eye')) groups['Eye Makeup'].push([key, desc])
    else if (desc.toLowerCase().includes('foundation') || desc.toLowerCase().includes('concealer'))
      groups.Foundation.push([key, desc])
    else if (desc.toLowerCase().includes('lipstick')) groups.Lipstick.push([key, desc])
    else groups.Lipstick.push([key, desc]) // fallback
  }

  // Group color params
  const colorGroups: Record<string, [string, string][]> = {
    Blusher: [], 'Eye Makeup': [], Foundation: [], Lipstick: [],
  }
  for (const [key, desc] of Object.entries(meta.colorParams)) {
    if (desc.toLowerCase().includes('blusher')) colorGroups.Blusher.push([key, desc])
    else if (desc.toLowerCase().includes('eye')) colorGroups['Eye Makeup'].push([key, desc])
    else if (desc.toLowerCase().includes('foundation') || desc.toLowerCase().includes('concealer'))
      colorGroups.Foundation.push([key, desc])
    else if (desc.toLowerCase().includes('lipstick')) colorGroups.Lipstick.push([key, desc])
    else colorGroups.Lipstick.push([key, desc])
  }

  return (
    <section>
      <h3>Makeup</h3>
      <p className="section-desc">Blusher, eye shadow, foundation, and lipstick</p>

      {/* Presets */}
      {meta.presets.length > 0 && (
        <div style={{ marginBottom: '0.75rem' }}>
          <p style={{ fontSize: '0.75rem', color: '#666', marginBottom: '0.4rem' }}>Presets</p>
          <div className="controls">
            {meta.presets.map(p => (
              <button
                key={p.id}
                className={activePreset === p.id ? 'active' : ''}
                onClick={() => applyPreset(p)}
                title={p.description}
              >
                {p.name}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Animations */}
      {meta.animations.length > 0 && (
        <div style={{ marginBottom: '0.75rem' }}>
          <p style={{ fontSize: '0.75rem', color: '#666', marginBottom: '0.4rem' }}>Animations</p>
          <div className="controls">
            {meta.animations.map(a => (
              <button
                key={a.id}
                className={activeAnim === a.id ? 'active' : ''}
                onClick={() => startAnimation(a)}
                title={a.description}
              >
                {a.name}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Toggle advanced controls */}
      <button
        onClick={() => setShowAdvanced(!showAdvanced)}
        style={{
          padding: '0.4rem 0.8rem', background: showAdvanced ? '#333' : '#2a2a2a',
          border: '1px solid #444', borderRadius: '4px', color: '#aaa',
          fontSize: '0.75rem', cursor: 'pointer', marginBottom: '0.75rem',
        }}
      >
        {showAdvanced ? 'Hide' : 'Show'} Advanced Controls
      </button>

      {showAdvanced && (
        <>
          {Object.entries(groups).map(([groupName, params]) => (
            params.length > 0 && (
              <div key={groupName} style={{ marginBottom: '0.75rem' }}>
                <p style={{ fontSize: '0.75rem', color: '#888', fontWeight: 600, marginBottom: '0.3rem' }}>{groupName}</p>
                {/* Color pickers for this group */}
                {(colorGroups[groupName] ?? []).map(([key, desc]) => {
                  const [r, g, b] = colors[key] ?? [0.5, 0.5, 0.5]
                  return (
                    <ColorRow
                      key={key}
                      label={desc}
                      r={r} g={g} b={b}
                      onChange={(nr, ng, nb) => handleColorChange(key, nr, ng, nb)}
                    />
                  )
                })}
                {/* Float sliders */}
                <div className="sliders">
                  {params.map(([key, desc]) => {
                    const val = floats[key] ?? 0
                    return (
                      <label key={key} className="slider-row" title={desc}>
                        <span className="slider-label" style={{ width: '10rem', fontSize: '0.7rem' }}>
                          {stripPrefix(key, meta.floatTemplate)}
                        </span>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={Math.round(val * 100)}
                          onChange={e => handleFloatSlider(key, Number(e.target.value))}
                        />
                        <span className="slider-value">{val.toFixed(2)}</span>
                      </label>
                    )
                  })}
                </div>
              </div>
            )
          ))}
        </>
      )}
    </section>
  )
}
