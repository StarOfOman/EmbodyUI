import { useEffect, useState, useRef } from 'react'
import { fetchCommands } from '../lib/api'

/* ── Types ────────────────────────────────────────────────────────── */

interface HairPreset {
  id: string
  name: string
  description: string
  commands: Record<string, number | number[]>
}

interface HairAnimation {
  id: string
  name: string
  description: string
  duration: number
  commands: string[]
  update: string
}

interface HairMeta {
  styleTemplate: string
  colorTemplate: string
  floatTemplate: string
  dyeTemplate: string
  styles: string[]
  characters: string[]
  colorChannels: Record<string, string>
  floatParams: Record<string, string>
  colorParams: Record<string, string>
  presets: HairPreset[]
  animations: HairAnimation[]
}

/* ── Parse ────────────────────────────────────────────────────────── */

function parseHairMeta(hairData: any, presetData: any, animData: any): HairMeta {
  const posts: any[] = hairData?.endpoints?.POST ?? []
  let styleTemplate = ''
  let colorTemplate = ''
  let floatTemplate = ''
  let dyeTemplate = ''
  let styles: string[] = []
  let characters: string[] = []
  let colorChannels: Record<string, string> = {}
  let floatParams: Record<string, string> = {}
  let colorParams: Record<string, string> = {}

  for (const ep of posts) {
    const cmd: string = ep.command ?? ''
    if (cmd.includes('{Character}') && cmd.includes('{Style}')) {
      // Hairstyle endpoint
      styleTemplate = cmd
      styles = ep.availableStyles ?? []
      const paramDesc: string = ep.params?.Character ?? ''
      characters = paramDesc.split('|').map((s: string) => s.trim()).filter(Boolean)
      if (characters.length === 0) characters = ['Lucy', 'Harry', 'Sarah', 'Zach']
    } else if (cmd.includes('{value}') && cmd.includes('/')) {
      // Color channels (dot separator, multiple channels in one template)
      colorTemplate = cmd
      colorChannels = ep.variants ?? {}
    } else if (cmd.includes('{param}_{value}') && !cmd.includes('{r}')) {
      // Float params
      floatTemplate = cmd
      floatParams = ep.variants ?? {}
    } else if (cmd.includes('{r}_{g}_{b}')) {
      // Dye color params
      dyeTemplate = cmd
      colorParams = ep.variants ?? {}
    }
  }

  const rawPresets = presetData?.presets ?? {}
  const presets: HairPreset[] = Object.entries(rawPresets).map(([id, p]: [string, any]) => ({
    id, name: p.name, description: p.description,
    commands: p.commands ?? {},
  }))

  const animations: HairAnimation[] = (animData?.animations ?? []).map((a: any) => ({
    id: a.id, name: a.name, description: a.description,
    duration: a.duration, commands: a.commands ?? [], update: a.update ?? '',
  }))

  return {
    styleTemplate, colorTemplate, floatTemplate, dyeTemplate,
    styles, characters, colorChannels, floatParams, colorParams, presets, animations,
  }
}

/* ── Animation update functions ─────────────────────────────────── *
 * Returns values keyed by INDEX into the animation's commands array.
 * Array values = RGB color, number values = float or dot-separator.
 * No command strings appear here.
 * ────────────────────────────────────────────────────────────────── */

type AnimValue = number | [number, number, number]

function getHairAnimFrame(id: string, t: number, dur: number): Record<number, AnimValue> {
  const p = (t % dur) / dur
  const s = Math.sin(p * Math.PI * 2)
  switch (id) {
    case 'aurora': {
      // commands[0..2]: R, G, B color channels
      const r = Math.sin(p * Math.PI * 2) * 0.5 + 0.5
      const g = Math.sin(p * Math.PI * 2 + (2 * Math.PI / 3)) * 0.5 + 0.5
      const b = Math.sin(p * Math.PI * 2 + (4 * Math.PI / 3)) * 0.5 + 0.5
      return { 0: r, 1: g, 2: b }
    }
    case 'firelight': {
      // commands[0..2]: R, G, B; [3]: highlights dye color; [4]: highlights float
      const flicker = Math.random() < 0.3
      return {
        0: flicker ? 0.7 + Math.random() * 0.3 : 0.75,
        1: flicker ? 0.3 + Math.random() * 0.4 : 0.45,
        2: 0.1 + Math.random() * 0.05,
        3: [0.95, 0.55, 0.15],
        4: 0.3 + 0.5 * (s * 0.5 + 0.5),
      }
    }
    case 'ocean-wave': {
      // commands[0]: ombre dye color; [1]: ombre float; [2]: ombre intensity float
      const mix = s * 0.5 + 0.5
      return {
        0: [0.1, 0.3 + 0.4 * (1 - mix), 0.6 + 0.2 * mix],
        1: 0.4 + 0.5 * mix,
        2: 0.4 + 0.5 * mix,
      }
    }
    case 'disco': {
      // commands[0]: highlights dye color; [1]: highlights; [2]: spec0; [3]: spec1
      const speed = 3
      const r = Math.sin(p * Math.PI * 2 * speed) * 0.5 + 0.5
      const g = Math.sin(p * Math.PI * 2 * speed + (2 * Math.PI / 3)) * 0.5 + 0.5
      const b = Math.sin(p * Math.PI * 2 * speed + (4 * Math.PI / 3)) * 0.5 + 0.5
      return {
        0: [r, g, b],
        1: 0.8,
        2: 0.3 + 0.4 * (s * 0.5 + 0.5),
        3: 0.3 + 0.4 * (s * 0.5 + 0.5),
      }
    }
    case 'seasons': {
      // commands[0..2]: R, G, B; [3]: melanin; [4]: redness
      const phase = (p * 4) % 4
      const mix = (phase % 1)
      const colors = [
        [0.4, 0.6, 0.2], // spring
        [0.9, 0.8, 0.5], // summer
        [0.7, 0.3, 0.1], // autumn
        [0.9, 0.9, 0.9], // winter
      ]
      const i = Math.floor(phase) % 4
      const j = (i + 1) % 4
      return {
        0: colors[i][0] + (colors[j][0] - colors[i][0]) * mix,
        1: colors[i][1] + (colors[j][1] - colors[i][1]) * mix,
        2: colors[i][2] + (colors[j][2] - colors[i][2]) * mix,
      }
    }
    case 'pulse':
      // commands[0..3]: spec0, spec1, opacity near, opacity far
      return {
        0: 0.2 + 0.5 * (s * 0.5 + 0.5),
        1: 0.2 + 0.5 * (s * 0.5 + 0.5),
        2: 0.6 + 0.4 * (s * 0.5 + 0.5),
        3: 0.3 + 0.5 * (s * 0.5 + 0.5),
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
  const handleHex = (h: string) => {
    const m = h.match(/^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i)
    if (m) onChange(parseInt(m[1], 16) / 255, parseInt(m[2], 16) / 255, parseInt(m[3], 16) / 255)
  }
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.4rem' }}>
      <span style={{ width: '8rem', fontSize: '0.7rem', color: '#aaa' }}>{label}</span>
      <input type="color" value={hex} onChange={e => handleHex(e.target.value)}
        style={{ width: '2rem', height: '1.5rem', border: 'none', background: 'none', cursor: 'pointer' }} />
      <span style={{ fontSize: '0.7rem', color: '#777', fontFamily: 'monospace' }}>{hex}</span>
    </div>
  )
}

/* ── Component ────────────────────────────────────────────────────── */

interface Props {
  onCommand: (cmd: string) => void
  activeCharacter?: string | null
}

export default function HairCustomization({ onCommand, activeCharacter }: Props) {
  const [meta, setMeta] = useState<HairMeta>({
    styleTemplate: '', colorTemplate: '', floatTemplate: '', dyeTemplate: '',
    styles: [], characters: [], colorChannels: {},
    floatParams: {}, colorParams: {}, presets: [], animations: [],
  })
  const [activeStyle, setActiveStyle] = useState<string | null>(null)
  const [hairColor, setHairColor] = useState<[number, number, number]>([0.5, 0.3, 0.2])
  const [floats, setFloats] = useState<Record<string, number>>({})
  const [dyes, setDyes] = useState<Record<string, [number, number, number]>>({})
  const [activePreset, setActivePreset] = useState<string | null>(null)
  const [activeAnim, setActiveAnim] = useState<string | null>(null)
  const [showAdvanced, setShowAdvanced] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const animRef = useRef<number | null>(null)
  const animStartRef = useRef(0)

  // Use Sarah instead of Mai
  const character = (activeCharacter ?? 'lucy').replace(/^mai$/i, 'Sarah')
  const charCap = character.charAt(0).toUpperCase() + character.slice(1).toLowerCase()

  // Set of color channel keys from API — used to detect dot-separator params
  const colorChannelKeys = new Set(Object.keys(meta.colorChannels))

  useEffect(() => {
    let cancelled = false
    async function load() {
      try {
        const [hairData, presetData, animData] = await Promise.all([
          fetchCommands('Customization/Hair'),
          fetchCommands('Customization/Hair/Hair-Presets').catch(() => ({})),
          fetchCommands('Customization/Hair/Animated-Hair').catch(() => ({})),
        ])
        if (cancelled) return
        const parsed = parseHairMeta(hairData, presetData, animData)
        setMeta(parsed)

        const initF: Record<string, number> = {}
        for (const key of Object.keys(parsed.floatParams)) initF[key] = 0.50
        setFloats(initF)

        const initC: Record<string, [number, number, number]> = {}
        for (const key of Object.keys(parsed.colorParams)) initC[key] = [0.5, 0.5, 0.5]
        setDyes(initC)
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

  /** Send hairstyle using template from API */
  const sendHairStyle = (style: string) => {
    const cmd = meta.styleTemplate
      .replace('{Character}', charCap)
      .replace('{Style}', style)
    onCommand(cmd)
  }

  /** Send color channel using dot separator (param key comes from API) */
  const sendColorChannel = (channelKey: string, value: number) => {
    onCommand(`${channelKey}.${value.toFixed(2)}`)
  }

  /** Send all 3 color channels */
  const sendHairColor = (r: number, g: number, b: number) => {
    const keys = Object.keys(meta.colorChannels)
    if (keys.length >= 3) {
      sendColorChannel(keys[0], r)
      sendColorChannel(keys[1], g)
      sendColorChannel(keys[2], b)
    }
  }

  /** Send float param (underscore separator) */
  const sendFloat = (param: string, value: number) => {
    onCommand(`${param}_${value.toFixed(2)}`)
  }

  /** Send dye color param (underscore separator for RGB) */
  const sendDyeColor = (param: string, r: number, g: number, b: number) => {
    onCommand(`${param}_${r.toFixed(2)}_${g.toFixed(2)}_${b.toFixed(2)}`)
  }

  /** Generic animation param sender: dispatches based on command type */
  const sendAnimParam = (cmd: string, value: AnimValue) => {
    if (Array.isArray(value)) {
      sendDyeColor(cmd, value[0], value[1], value[2])
    } else if (colorChannelKeys.has(cmd)) {
      sendColorChannel(cmd, value)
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

  const selectStyle = (style: string) => {
    setActiveStyle(style)
    sendHairStyle(style)
  }

  const handleHairColorChange = (r: number, g: number, b: number) => {
    setHairColor([r, g, b])
    sendHairColor(r, g, b)
  }

  const handleFloatSlider = (param: string, sliderVal: number) => {
    const val = sliderVal / 100
    setFloats(prev => ({ ...prev, [param]: val }))
    sendFloat(param, val)
  }

  const handleDyeColor = (param: string, r: number, g: number, b: number) => {
    setDyes(prev => ({ ...prev, [param]: [r, g, b] }))
    sendDyeColor(param, r, g, b)
  }

  const applyPreset = (preset: HairPreset) => {
    setActivePreset(preset.id)
    stopAnimation()
    const newFloats = { ...floats }
    const newDyes = { ...dyes }
    for (const [param, value] of Object.entries(preset.commands)) {
      if (Array.isArray(value)) {
        newDyes[param] = value as [number, number, number]
        sendDyeColor(param, value[0], value[1], value[2])
      } else if (colorChannelKeys.has(param)) {
        // Dot-separator color channel
        const keys = Object.keys(meta.colorChannels)
        const idx = keys.indexOf(param)
        const newColor = [...hairColor] as [number, number, number]
        if (idx >= 0 && idx < 3) newColor[idx] = value
        setHairColor(newColor)
        sendColorChannel(param, value)
      } else {
        newFloats[param] = value
        sendFloat(param, value)
      }
    }
    setFloats(newFloats)
    setDyes(newDyes)
  }

  const stopAnimation = () => {
    if (animRef.current) {
      cancelAnimationFrame(animRef.current)
      animRef.current = null
    }
    setActiveAnim(null)
  }

  const startAnimation = (anim: HairAnimation) => {
    if (activeAnim === anim.id) { stopAnimation(); return }
    stopAnimation()
    setActiveAnim(anim.id)
    animStartRef.current = performance.now() / 1000

    const tick = () => {
      const now = performance.now() / 1000
      const t = now - animStartRef.current
      const frame = getHairAnimFrame(anim.id, t, anim.duration)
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
  if (error) return <p style={{ color: '#f44' }}>Hair error: {error}</p>

  // Group float params by description text from API
  const paramGroups: Record<string, [string, string][]> = {
    'Base': [], 'Highlights': [], 'Ombre': [], 'Advanced': [],
  }
  for (const [key, desc] of Object.entries(meta.floatParams)) {
    const d = desc.toLowerCase()
    if (d.includes('highlight')) paramGroups.Highlights.push([key, desc])
    else if (d.includes('ombre')) paramGroups.Ombre.push([key, desc])
    else if (d.includes('opacity') || d.includes('specular') || d.includes('scraggle') || d.includes('spec'))
      paramGroups.Advanced.push([key, desc])
    else paramGroups.Base.push([key, desc])
  }

  return (
    <section>
      <h3>Hair</h3>
      <p className="section-desc">Hairstyle, color, and material properties</p>

      {/* Hairstyles */}
      {meta.styles.length > 0 && (
        <div style={{ marginBottom: '0.75rem' }}>
          <p style={{ fontSize: '0.75rem', color: '#666', marginBottom: '0.4rem' }}>
            Hairstyles — {charCap}
          </p>
          <div className="controls" style={{ maxHeight: '8rem', overflowY: 'auto' }}>
            {meta.styles.map(style => (
              <button
                key={style}
                className={activeStyle === style ? 'active' : ''}
                onClick={() => selectStyle(style)}
              >
                {style.replace(/([a-z])([A-Z])/g, '$1 $2')}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Presets */}
      {meta.presets.length > 0 && (
        <div style={{ marginBottom: '0.75rem' }}>
          <p style={{ fontSize: '0.75rem', color: '#666', marginBottom: '0.4rem' }}>Color Presets</p>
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

      {/* Hair base color */}
      <div style={{ marginBottom: '0.75rem' }}>
        <p style={{ fontSize: '0.75rem', color: '#666', marginBottom: '0.4rem' }}>Base Hair Color</p>
        <ColorRow label="Hair Color" r={hairColor[0]} g={hairColor[1]} b={hairColor[2]}
          onChange={handleHairColorChange} />
      </div>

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
          {/* Dye colors */}
          {Object.entries(meta.colorParams).map(([key, desc]) => {
            const [r, g, b] = dyes[key] ?? [0.5, 0.5, 0.5]
            return (
              <ColorRow key={key} label={desc} r={r} g={g} b={b}
                onChange={(nr, ng, nb) => handleDyeColor(key, nr, ng, nb)} />
            )
          })}

          {/* Float parameter groups */}
          {Object.entries(paramGroups).map(([groupName, params]) => (
            params.length > 0 && (
              <div key={groupName} style={{ marginBottom: '0.75rem' }}>
                <p style={{ fontSize: '0.75rem', color: '#888', fontWeight: 600, marginBottom: '0.3rem' }}>{groupName}</p>
                <div className="sliders">
                  {params.map(([key, desc]) => {
                    const val = floats[key] ?? 0.50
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
