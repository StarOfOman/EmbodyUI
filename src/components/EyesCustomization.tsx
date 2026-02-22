import { useEffect, useState, useRef } from 'react'
import { fetchCommands } from '../lib/api'

/* ── Types ────────────────────────────────────────────────────────── */

interface EyeEndpoint {
  command: string
  params: Record<string, string>
  sections: Record<string, Record<string, string>>
}

interface EyePreset {
  id: string
  name: string
  description: string
  commands: Record<string, number>
}

interface EyeAnimation {
  id: string
  name: string
  description: string
  duration: number
  commands: string[]
  update: string
}

interface EyeMeta {
  endpoint: EyeEndpoint | null
  presets: EyePreset[]
  animations: EyeAnimation[]
}

/* ── Parse ────────────────────────────────────────────────────────── */

function parseEyesMeta(eyeData: any, presetData: any, animData: any): EyeMeta {
  const posts: any[] = eyeData?.endpoints?.POST ?? []
  const endpoint = posts[0] ?? null

  const rawPresets = presetData?.presets ?? {}
  const presets: EyePreset[] = Object.entries(rawPresets).map(([id, p]: [string, any]) => ({
    id,
    name: p.name,
    description: p.description,
    commands: p.commands ?? {},
  }))

  const animations: EyeAnimation[] = (animData?.animations ?? []).map((a: any) => ({
    id: a.id,
    name: a.name,
    description: a.description,
    duration: a.duration,
    commands: a.commands ?? [],
    update: a.update ?? '',
  }))

  return { endpoint, presets, animations }
}

/* ── Animation update functions ─────────────────────────────────── *
 * Returns values keyed by INDEX into the animation's commands array.
 * The caller resolves index → actual command name from anim.commands.
 * No command strings appear here.
 * ────────────────────────────────────────────────────────────────── */

function getEyeAnimFrame(id: string, t: number, dur: number): Record<number, number> {
  const p = (t % dur) / dur
  const s = Math.sin(p * Math.PI * 2)
  switch (id) {
    case 'dilate':
      // commands[0]: pupil scale
      return { 0: 0.70 + 0.60 * (s * 0.5 + 0.5) }
    case 'hypnotic':
      // commands[0..3]: iris color UV coordinates
      return {
        0: 0.5 + 0.3 * Math.sin(p * Math.PI * 2),
        1: 0.5 + 0.3 * Math.cos(p * Math.PI * 2),
        2: 0.5 + 0.3 * Math.sin(p * Math.PI * 2 + Math.PI),
        3: 0.5 + 0.3 * Math.cos(p * Math.PI * 2 + Math.PI),
      }
    case 'glint':
      // commands[0..2]: brightness, iris spec, sclera spec
      return {
        0: 0.80 + 0.60 * (s * 0.5 + 0.5),
        1: 0.30 + 0.40 * (s * 0.5 + 0.5),
        2: 0.30 + 0.30 * (s * 0.5 + 0.5),
      }
    case 'bloodflow':
      // commands[0..3]: veins, sclera tint U/V, corner dark radius
      return {
        0: 0.20 + 0.65 * (s * 0.5 + 0.5),
        1: 0.18 + 0.17 * (s * 0.5 + 0.5),
        2: 0.18 + 0.17 * (s * 0.5 + 0.5),
        3: 0.50 + 0.30 * (s * 0.5 + 0.5),
      }
    case 'morph': {
      // commands[0..3]: distort strength, scale, pan X/Y
      const c = Math.cos(p * Math.PI * 2)
      return {
        0: 0.15 + 0.15 * s,
        1: 5.0 + 2.0 * s,
        2: 0.5 + 0.3 * s,
        3: 0.5 + 0.3 * c,
      }
    }
    case 'stare': {
      // commands[0..3]: pupil scale, corner dark hardness/radius, iris brightness
      const ramp = Math.min(p * 1.2, 1.0)
      const snap = p > 0.9 ? (1.0 - (p - 0.9) / 0.1) : 1.0
      return {
        0: 1.0 + 0.40 * ramp * snap,
        1: 0.40 + 0.30 * ramp * snap,
        2: 0.50 + 0.35 * ramp * snap,
        3: 1.0 - 0.30 * ramp * snap,
      }
    }
    default:
      return {}
  }
}

/* ── Collapsible sub-section ─────────────────────────────────────── */

function SubSection({ title, children }: { title: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false)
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

/* ── Component ────────────────────────────────────────────────────── */

interface Props {
  onCommand: (cmd: string) => void
}

export default function EyesCustomization({ onCommand }: Props) {
  const [meta, setMeta] = useState<EyeMeta>({ endpoint: null, presets: [], animations: [] })
  const [sliders, setSliders] = useState<Record<string, number>>({})
  const [activePreset, setActivePreset] = useState<string | null>(null)
  const [activeAnim, setActiveAnim] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const animRef = useRef<number | null>(null)
  const animStartRef = useRef(0)

  // Extract the command template from API
  const cmdTemplate = meta.endpoint?.command ?? ''

  useEffect(() => {
    let cancelled = false
    async function load() {
      try {
        const [eyeData, presetData, animData] = await Promise.all([
          fetchCommands('Customization/Eyes'),
          fetchCommands('Customization/Eyes/Eyes-Presets').catch(() => ({})),
          fetchCommands('Customization/Eyes/Animated-Eyes').catch(() => ({})),
        ])
        if (cancelled) return
        const parsed = parseEyesMeta(eyeData, presetData, animData)
        setMeta(parsed)

        // Init sliders to 0.50 (midpoint)
        if (parsed.endpoint?.sections) {
          const init: Record<string, number> = {}
          for (const params of Object.values(parsed.endpoint.sections)) {
            for (const key of Object.keys(params)) {
              init[key] = 0.50
            }
          }
          setSliders(init)
        }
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
    return () => {
      if (animRef.current) cancelAnimationFrame(animRef.current)
    }
  }, [])

  /** Send a param using the API command template — param key comes from API sections */
  const sendParam = (param: string, value: number) => {
    onCommand(`${param}_${value.toFixed(2)}`)
  }

  /** Strip the command prefix from a param key for display */
  const stripPrefix = (param: string): string => {
    // Derive prefix from template (everything before the first {placeholder})
    const prefixEnd = cmdTemplate.indexOf('{')
    if (prefixEnd > 0) return param.slice(prefixEnd)
    return param
  }

  const handleSlider = (param: string, sliderVal: number) => {
    const floatVal = -1.0 + (sliderVal / 300) * 3.0
    setSliders(prev => ({ ...prev, [param]: floatVal }))
    sendParam(param, floatVal)
  }

  const applyPreset = (preset: EyePreset) => {
    setActivePreset(preset.id)
    stopAnimation()
    const newSliders: Record<string, number> = { ...sliders }
    for (const [param, value] of Object.entries(preset.commands)) {
      newSliders[param] = value
      sendParam(param, value)
    }
    setSliders(newSliders)
  }

  const stopAnimation = () => {
    if (animRef.current) {
      cancelAnimationFrame(animRef.current)
      animRef.current = null
    }
    setActiveAnim(null)
  }

  const startAnimation = (anim: EyeAnimation) => {
    if (activeAnim === anim.id) {
      stopAnimation()
      return
    }
    stopAnimation()
    setActiveAnim(anim.id)
    animStartRef.current = performance.now() / 1000

    const tick = () => {
      const now = performance.now() / 1000
      const t = now - animStartRef.current
      const frame = getEyeAnimFrame(anim.id, t, anim.duration)
      // Resolve index → command name from API data
      for (const [idx, value] of Object.entries(frame)) {
        const cmd = anim.commands[Number(idx)]
        if (cmd) sendParam(cmd, value as number)
      }
      animRef.current = requestAnimationFrame(tick)
    }
    animRef.current = requestAnimationFrame(tick)
  }

  if (loading) return null
  if (error) return <p style={{ color: '#f44' }}>Eyes error: {error}</p>

  const sections = meta.endpoint?.sections ?? {}

  return (
    <section>
      <h3>Eyes</h3>
      <p className="section-desc">Adjust pupil, iris, and sclera parameters</p>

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

      {/* Slider sub-sections */}
      {Object.entries(sections).map(([sectionName, params]) => (
        <SubSection key={sectionName} title={sectionName}>
          <div className="sliders">
            {Object.entries(params as Record<string, string>).map(([param, desc]) => {
              const val = sliders[param] ?? 0.50
              const sliderVal = ((val + 1.0) / 3.0) * 300
              return (
                <label key={param} className="slider-row" title={desc}>
                  <span className="slider-label" style={{ width: '8rem', fontSize: '0.7rem' }}>
                    {stripPrefix(param)}
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={300}
                    value={Math.round(sliderVal)}
                    onChange={e => handleSlider(param, Number(e.target.value))}
                  />
                  <span className="slider-value">{val.toFixed(2)}</span>
                </label>
              )
            })}
          </div>
        </SubSection>
      ))}
    </section>
  )
}
