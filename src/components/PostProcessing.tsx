import { useEffect, useState, useRef } from 'react'
import { fetchCommands } from '../lib/api'

/* ── Types ────────────────────────────────────────────────────────── */

interface EffectParam {
  command: string
  description: string
  min: number
  max: number
  step: number
  isInteger: boolean
}

interface EffectGroup {
  name: string
  params: EffectParam[]
}

interface ColorGradingEndpoint {
  command: string
  description: string
  levels: string[]
  properties: string[]
  gainFormat: string
}

interface PPPreset {
  id: string
  name: string
  description: string
  commands: string[]
}

interface PPAnimation {
  id: string
  name: string
  description: string
  duration: number
  commands: string[]
}

interface PPMeta {
  effects: EffectGroup[]
  colorGrading: ColorGradingEndpoint[]
  colorGradingLevels: string[]
  colorGradingProperties: string[]
  presets: PPPreset[]
  animations: PPAnimation[]
}

/* ── Parse helpers ────────────────────────────────────────────────── */

function parseRange(paramDesc: string): { min: number; max: number; step: number; isInteger: boolean } {
  const floatMatch = paramDesc.match(/float\s+([-\d.]+)\s+to\s+([-\d.]+)(?:.*step\s+([\d.]+))?/i)
  if (floatMatch) {
    return {
      min: parseFloat(floatMatch[1]),
      max: parseFloat(floatMatch[2]),
      step: floatMatch[3] ? parseFloat(floatMatch[3]) : 0.01,
      isInteger: false,
    }
  }
  const intMatch = paramDesc.match(/integer\s+([-\d]+)\s+to\s+([-\d]+)/i)
  if (intMatch) {
    return {
      min: parseInt(intMatch[1]),
      max: parseInt(intMatch[2]),
      step: 1,
      isInteger: true,
    }
  }
  return { min: 0, max: 1, step: 0.01, isInteger: false }
}

function parseEffects(data: any): EffectGroup {
  const name: string = data?.api ?? 'Unknown'
  const posts: any[] = data?.endpoints?.POST ?? []
  const params: EffectParam[] = []

  for (const ep of posts) {
    const cmd: string = ep.command ?? ''
    const desc: string = ep.description ?? ''
    const valueDesc: string = ep.params?.value ?? ''
    const range = parseRange(valueDesc)
    params.push({ command: cmd, description: desc, ...range })
  }

  return { name, params }
}

function parseColorGrading(data: any): { endpoints: ColorGradingEndpoint[]; levels: string[]; properties: string[] } {
  const posts: any[] = data?.endpoints?.POST ?? []
  const notes = data?.notes ?? {}
  const levels: string[] = notes.levels ?? ['Global', 'Shadows', 'Midtones', 'Highlights']
  const properties: string[] = notes.properties ?? ['Saturation', 'Contrast', 'Gamma', 'Gain', 'Offset']

  const endpoints: ColorGradingEndpoint[] = posts.map((ep: any) => ({
    command: ep.command ?? '',
    description: ep.description ?? '',
    levels,
    properties,
    gainFormat: notes.gain_format ?? '',
  }))

  return { endpoints, levels, properties }
}

function parsePresets(data: any): PPPreset[] {
  const raw = data?.presets ?? {}
  return Object.entries(raw).map(([id, p]: [string, any]) => ({
    id,
    name: id,
    description: p.description ?? '',
    commands: p.commands ?? [],
  }))
}

function parseAnimations(data: any): PPAnimation[] {
  return (data?.animations ?? []).map((a: any) => ({
    id: a.id,
    name: a.name,
    description: a.description,
    duration: parseFloat(a.duration) || 5,
    commands: a.commands_used ?? [],
  }))
}

/* ── Animation update functions ─────────────────────────────────── *
 * Returns values keyed by INDEX into the animation's commands array.
 * Number values are sent directly as command_{value}.
 * String values are sent as-is (pre-formatted RGBA commands).
 * ────────────────────────────────────────────────────────────────── */

type PPAnimValue = number | string

function getPPAnimFrame(id: string, t: number): Record<number, PPAnimValue> {
  switch (id) {
    case 'pulse': {
      const cycle = Math.sin(t * Math.PI * 2 / 3)
      const sat = 1 + cycle * 0.5
      const bloom = 0.675 + cycle * 0.3
      // commands[0]: global saturation (RGBA), [1]: bloom intensity
      return {
        0: `${sat.toFixed(2)}_${sat.toFixed(2)}_${sat.toFixed(2)}_1`,
        1: bloom,
      }
    }
    case 'day-to-night': {
      const progress = (t % 10) / 10
      // commands[0]: temperature, [1]: exposure comp
      return {
        0: Math.round(4500 + 3500 * progress),
        1: -progress * 2,
      }
    }
    case 'cyberpunk-glitch': {
      const glitch = Math.random() > 0.8 ? Math.random() * 2 : 0
      const bloom = 0.675 + Math.sin(t * Math.PI) * 0.5
      const sat = 1.3 + Math.sin(t * Math.PI * 2) * 0.3
      // commands[0]: chromatic aberration, [1]: bloom, [2]: global saturation (RGBA)
      return {
        0: glitch,
        1: bloom,
        2: `${sat.toFixed(2)}_${sat.toFixed(2)}_${sat.toFixed(2)}_1`,
      }
    }
    case 'dream-sequence': {
      const wave1 = Math.sin(t * Math.PI / 4)
      const wave2 = Math.cos(t * Math.PI / 3)
      // commands[0]: bloom, [1]: grain intensity, [2]: global saturation (RGBA)
      const sat = 0.8 + wave1 * 0.2
      return {
        0: 1.2 + wave1 * 0.4,
        1: 0.1 + wave2 * 0.05,
        2: `${sat.toFixed(2)}_${sat.toFixed(2)}_${sat.toFixed(2)}_1`,
      }
    }
    case 'neon-nights': {
      const phase = t * Math.PI * 2 / 6
      const r = 1 + Math.sin(phase) * 0.5
      const g = 1 + Math.sin(phase + Math.PI * 2 / 3) * 0.5
      const b = 1 + Math.sin(phase + Math.PI * 4 / 3) * 0.5
      const bloom = 1.5 + Math.sin(phase) * 0.5
      // commands[0]: highlights gain (RGB), [1]: bloom
      return {
        0: `${r.toFixed(2)}_${g.toFixed(2)}_${b.toFixed(2)}`,
        1: bloom,
      }
    }
    case 'underwater': {
      const wave = Math.sin(t * Math.PI / 3.5)
      // commands[0]: chromatic, [1]: temp, [2]: tint, [3]: global gain (RGB)
      return {
        0: 0.2 + wave * 0.15,
        1: Math.round(7000 + wave * 500),
        2: -20 + wave * 10,
        3: `${(0.8).toFixed(2)}_${(1.0).toFixed(2)}_${(1.2).toFixed(2)}`,
      }
    }
    case 'fever-dream': {
      const chaos1 = Math.sin(t * Math.PI / 2.5)
      const chaos2 = Math.cos(t * Math.PI / 1.7)
      const sat = 1 + chaos2 * 0.7
      // commands[0]: temp, [1]: global saturation (RGBA), [2]: grain
      return {
        0: Math.round(6500 + chaos1 * 3000),
        1: `${sat.toFixed(2)}_${sat.toFixed(2)}_${sat.toFixed(2)}_1`,
        2: 0.15 + Math.abs(chaos1) * 0.15,
      }
    }
    case 'strobe': {
      const strobe = Math.floor(t * 10) % 2
      // commands[0]: bloom, [1]: exposure comp
      return {
        0: strobe === 0 ? 2.5 : 0.1,
        1: strobe === 0 ? 1 : -1,
      }
    }
    case 'color-shift': {
      const phase = t * Math.PI * 2 / 12
      const r = 1 + Math.sin(phase) * 0.3
      const g = 1 + Math.sin(phase + Math.PI * 2 / 3) * 0.3
      const b = 1 + Math.sin(phase + Math.PI * 4 / 3) * 0.3
      // commands[0]: global gain (RGB)
      return { 0: `${r.toFixed(2)}_${g.toFixed(2)}_${b.toFixed(2)}` }
    }
    case 'breathing': {
      const breath = Math.sin(t * Math.PI / 3)
      // commands[0]: exposure, [1]: vignette, [2]: bloom
      return {
        0: breath * 0.5,
        1: 0.5 + breath * 0.3,
        2: 0.675 + breath * 0.2,
      }
    }
    default:
      return {}
  }
}

/* ── Collapsible section ─────────────────────────────────────────── */

function Section({ title, children, defaultOpen }: {
  title: string; children: React.ReactNode; defaultOpen?: boolean
}) {
  const [open, setOpen] = useState(defaultOpen ?? false)
  return (
    <div style={{ marginBottom: '0.75rem' }}>
      <button
        onClick={() => setOpen(!open)}
        style={{
          width: '100%', textAlign: 'left', padding: '0.4rem 0.6rem',
          background: '#222', border: '1px solid #333', borderRadius: '4px',
          color: '#bbb', fontSize: '0.8rem', cursor: 'pointer',
        }}
      >
        {open ? '▾' : '▸'} {title}
      </button>
      {open && <div style={{ paddingTop: '0.5rem' }}>{children}</div>}
    </div>
  )
}

/* ── Color grading control ─────────────────────────────────────── */

function ColorGradingControl({ label, template, level, onCommand }: {
  label: string
  template: string
  level: string
  onCommand: (cmd: string) => void
}) {
  const isGain = template.includes('Gain')
  const [color, setColor] = useState<[number, number, number]>([1, 1, 1])
  const [intensity, setIntensity] = useState(1.0)
  const [alpha, setAlpha] = useState(1.0)

  const send = (r: number, g: number, b: number, a: number) => {
    const prefix = template.split('{')[0]
    if (isGain) {
      onCommand(`${prefix}${level}_${label}_${r.toFixed(2)}_${g.toFixed(2)}_${b.toFixed(2)}`)
    } else {
      onCommand(`${prefix}${level}_${label}_${r.toFixed(2)}_${g.toFixed(2)}_${b.toFixed(2)}_${a.toFixed(2)}`)
    }
  }

  const handleColor = (hex: string) => {
    const m = hex.match(/^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i)
    if (!m) return
    const r = parseInt(m[1], 16) / 255
    const g = parseInt(m[2], 16) / 255
    const b = parseInt(m[3], 16) / 255
    setColor([r, g, b])
    send(r * intensity, g * intensity, b * intensity, alpha)
  }

  const handleIntensity = (val: number) => {
    setIntensity(val)
    send(color[0] * val, color[1] * val, color[2] * val, alpha)
  }

  const handleAlpha = (val: number) => {
    setAlpha(val)
    send(color[0] * intensity, color[1] * intensity, color[2] * intensity, val)
  }

  const hex = '#' +
    Math.round(color[0] * 255).toString(16).padStart(2, '0') +
    Math.round(color[1] * 255).toString(16).padStart(2, '0') +
    Math.round(color[2] * 255).toString(16).padStart(2, '0')

  return (
    <div style={{ marginBottom: '0.5rem' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.3rem' }}>
        <span style={{ width: '6rem', fontSize: '0.7rem', color: '#aaa' }}>{label}</span>
        <input type="color" value={hex} onChange={e => handleColor(e.target.value)}
          style={{ width: '2rem', height: '1.5rem', border: 'none', background: 'none', cursor: 'pointer' }} />
        <input type="range" min={0} max={200} value={Math.round(intensity * 100)}
          onChange={e => handleIntensity(Number(e.target.value) / 100)}
          style={{ flex: 1 }} />
        <span style={{ fontSize: '0.65rem', color: '#777', width: '2.5rem' }}>{intensity.toFixed(2)}</span>
      </div>
      {!isGain && (
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', paddingLeft: '6.5rem' }}>
          <span style={{ fontSize: '0.65rem', color: '#666', width: '2rem' }}>Alpha</span>
          <input type="range" min={0} max={200} value={Math.round(alpha * 100)}
            onChange={e => handleAlpha(Number(e.target.value) / 100)}
            style={{ flex: 1 }} />
          <span style={{ fontSize: '0.65rem', color: '#777', width: '2.5rem' }}>{alpha.toFixed(2)}</span>
        </div>
      )}
    </div>
  )
}

/* ── Component ────────────────────────────────────────────────────── */

interface Props {
  onCommand: (cmd: string) => void
}

export default function PostProcessing({ onCommand }: Props) {
  const [meta, setMeta] = useState<PPMeta>({
    effects: [], colorGrading: [], colorGradingLevels: [],
    colorGradingProperties: [], presets: [], animations: [],
  })
  const [sliders, setSliders] = useState<Record<string, number>>({})
  const [activePreset, setActivePreset] = useState<string | null>(null)
  const [activeAnim, setActiveAnim] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const animRef = useRef<number | null>(null)
  const animStartRef = useRef(0)

  useEffect(() => {
    let cancelled = false
    async function load() {
      try {
        const effectPaths = [
          'Post-Processing/Effects/Bloom',
          'Post-Processing/Effects/Exposure',
          'Post-Processing/Effects/Chromatic-Aberration',
          'Post-Processing/Effects/Grain',
          'Post-Processing/Effects/Vignette-Sharpen',
          'Post-Processing/Effects/Color-Temperature-Tint',
          'Post-Processing/Effects/Lens-Flare',
          'Post-Processing/Effects/Film-Tone-Curve',
          'Post-Processing/Effects/Lens-Exposure',
          'Post-Processing/Effects/Misc',
        ]

        const [effectResults, colorGradingData, presetData, animData] = await Promise.all([
          Promise.all(effectPaths.map(p => fetchCommands(p).catch(() => null))),
          fetchCommands('Post-Processing/Effects/Color-Grading').catch(() => null),
          fetchCommands('Post-Processing/Preset-Effects').catch(() => ({})),
          fetchCommands('Post-Processing/Animated-Effects').catch(() => ({})),
        ])

        if (cancelled) return

        const effects = effectResults
          .filter((d): d is any => d !== null)
          .map(parseEffects)

        const cg = colorGradingData
          ? parseColorGrading(colorGradingData)
          : { endpoints: [], levels: [], properties: [] }

        const presets = parsePresets(presetData)
        const animations = parseAnimations(animData)

        setMeta({
          effects,
          colorGrading: cg.endpoints,
          colorGradingLevels: cg.levels,
          colorGradingProperties: cg.properties,
          presets,
          animations,
        })

        // Init slider defaults (midpoint of each param's range)
        const init: Record<string, number> = {}
        for (const group of effects) {
          for (const param of group.params) {
            init[param.command] = (param.min + param.max) / 2
          }
        }
        setSliders(init)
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

  /** Send an effect command — fills in the {value} placeholder */
  const sendEffect = (template: string, value: number, isInteger: boolean) => {
    const formatted = isInteger ? String(Math.round(value)) : value.toFixed(template.includes('0.001') ? 3 : 2)
    const cmd = template.replace('{value}', formatted)
    onCommand(cmd)
  }

  const handleSlider = (param: EffectParam, rawVal: number) => {
    const val = Math.min(param.max, Math.max(param.min, rawVal))
    setSliders(prev => ({ ...prev, [param.command]: val }))
    sendEffect(param.command, val, param.isInteger)
  }

  /** Strip prefix for display label */
  const stripLabel = (cmd: string): string => {
    // Remove everything up to and including the first _ before {value}
    const clean = cmd.replace(/_{value}$/, '').replace(/.*?_/, '')
    // If that stripped too much, just remove the {value} part
    return clean || cmd.replace('_{value}', '')
  }

  const applyPreset = (preset: PPPreset) => {
    setActivePreset(preset.id)
    stopAnimation()
    for (const cmd of preset.commands) {
      onCommand(cmd)
    }
  }

  const stopAnimation = () => {
    if (animRef.current) {
      cancelAnimationFrame(animRef.current)
      animRef.current = null
    }
    setActiveAnim(null)
  }

  const startAnimation = (anim: PPAnimation) => {
    if (activeAnim === anim.id) { stopAnimation(); return }
    stopAnimation()
    setActiveAnim(anim.id)
    animStartRef.current = performance.now() / 1000

    const tick = () => {
      const now = performance.now() / 1000
      const t = now - animStartRef.current
      const frame = getPPAnimFrame(anim.id, t)
      // Resolve index → command name from API data
      for (const [idx, value] of Object.entries(frame)) {
        const cmdTemplate = anim.commands[Number(idx)]
        if (!cmdTemplate) continue
        if (typeof value === 'string') {
          // Pre-formatted RGBA/RGB value — append directly
          onCommand(`${cmdTemplate}_${value}`)
        } else {
          // Numeric value
          const isInt = Number.isInteger(value) && Math.abs(value) > 10
          onCommand(`${cmdTemplate}_${isInt ? Math.round(value) : value.toFixed(3)}`)
        }
      }
      animRef.current = requestAnimationFrame(tick)
    }
    animRef.current = requestAnimationFrame(tick)
  }

  if (loading) {
    return (
      <div className="container">
        <h2 className="container-title">Post Processing</h2>
        <p>Loading...</p>
      </div>
    )
  }

  if (error) {
    return (
      <div className="container">
        <h2 className="container-title">Post Processing</h2>
        <p style={{ color: '#f44' }}>Error: {error}</p>
      </div>
    )
  }

  return (
    <div className="container">
      <h2 className="container-title">Post Processing</h2>

      {/* Presets */}
      {meta.presets.length > 0 && (
        <section>
          <h3>Color Grading Presets</h3>
          <p className="section-desc">One-click looks that set saturation, contrast, gamma, gain, offset, temperature, and tint</p>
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
        </section>
      )}

      {/* Animations */}
      {meta.animations.length > 0 && (
        <section>
          <h3>Animated Effects</h3>
          <p className="section-desc">Time-based animated post-processing</p>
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
        </section>
      )}

      {/* Color Grading (per level) */}
      {meta.colorGrading.length > 0 && meta.colorGradingLevels.length > 0 && (
        <section>
          <h3>Color Grading</h3>
          <p className="section-desc">Per-channel color controls across 4 levels</p>
          {meta.colorGradingLevels.map(level => (
            <Section key={level} title={level}>
              {meta.colorGradingProperties.map(prop => {
                const endpoint = meta.colorGrading.find(ep =>
                  ep.command.includes(`{level}_${prop}_`)
                    || ep.command.includes(`_${prop}_`)
                    && ep.description.toLowerCase().includes(prop.toLowerCase())
                )
                if (!endpoint) return null
                return (
                  <ColorGradingControl
                    key={`${level}-${prop}`}
                    label={prop}
                    template={endpoint.command}
                    level={level}
                    onCommand={onCommand}
                  />
                )
              })}
            </Section>
          ))}
        </section>
      )}

      {/* Effect slider groups */}
      {meta.effects.map(group => (
        <Section key={group.name} title={group.name}>
          <div className="sliders">
            {group.params.map(param => {
              const val = sliders[param.command] ?? (param.min + param.max) / 2
              const range = param.max - param.min
              const sliderVal = ((val - param.min) / range) * 1000
              return (
                <label key={param.command} className="slider-row" title={param.description}>
                  <span className="slider-label" style={{ width: '10rem', fontSize: '0.7rem' }}>
                    {stripLabel(param.command)}
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={1000}
                    value={Math.round(sliderVal)}
                    onChange={e => {
                      const norm = Number(e.target.value) / 1000
                      handleSlider(param, param.min + norm * range)
                    }}
                  />
                  <span className="slider-value">
                    {param.isInteger ? Math.round(val) : val.toFixed(2)}
                  </span>
                </label>
              )
            })}
          </div>
        </Section>
      ))}
    </div>
  )
}
