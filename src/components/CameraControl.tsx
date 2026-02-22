import { useCallback, useEffect, useRef, useState } from 'react'
import { fetchCommands } from '../lib/api'

/* ── Types ────────────────────────────────────────────────────────── */

interface Preset { name: string; command: string; desc: string }
interface Axis { key: string; label: string; min: number; max: number }
interface CamState { [key: string]: number }

/**
 * Animation update function — pure math, no command strings.
 *  send()   — sends a preset command from the animation's `commands` array by index
 *  stream() — sends axis values through the API-provided template
 */
type AnimUpdate = (
  t: number,
  send: (commandIndex: number) => void,
  stream: (axes: Partial<CamState>) => void,
) => void

interface AnimationMeta {
  id: string; name: string; description?: string; desc?: string
  duration: number; commands: string[]
}
interface CameraAnimation extends AnimationMeta { update: AnimUpdate }

/* ── Client-side animation update functions (JS math only) ──────────
 *  send(i) — fires commands[i] from the API data
 *  stream({y: 25, pitch: 10}) — fills the API template with values
 *  No command strings exist in this file.
 * ─────────────────────────────────────────────────────────────────── */

const ANIM_UPDATES: Record<string, AnimUpdate> = {
  shake: (t, send, stream) => {
    if (t < 0.1) send(0)
    stream({
      x: (Math.random() - 0.5) * 6,
      y: (Math.random() - 0.5) * 6,
      z: (Math.random() - 0.5) * 6,
      pitch: (Math.random() - 0.5) * 2,
      yaw: (Math.random() - 0.5) * 2,
      roll: (Math.random() - 0.5) * 1.5,
    })
  },
  wave: (t, send, stream) => {
    if (t < 0.1) send(0)
    const v = Math.sin(t * Math.PI / 3.5)
    stream({ y: v * 25, pitch: v * 10 })
  },
  'dutch-tilt': (t, send, stream) => {
    if (t < 0.1) send(0)
    stream({ roll: Math.sin(t * Math.PI / 2.5) * 20 })
  },
  'high-low-sweep': (t, send) => {
    const progress = (t % 8) / 8
    if (progress < 0.5) {
      if (t < 0.1 || (t % 8 < 0.1 && t > 0.1)) send(0)
    } else {
      if (t % 8 >= 4 && t % 8 < 4.1) send(1)
    }
  },
  'angle-cycle': (t, send) => {
    const order = [0, 1, 2, 1]
    const seg = 16 / order.length
    const index = Math.floor((t % 16) / seg)
    const lastIndex = Math.floor(((t - 0.033) % 16) / seg)
    if (index !== lastIndex || t < 0.1) send(order[index])
  },
  'distance-cycle': (t, send) => {
    const order = [0, 1, 2, 1, 0]
    const seg = 15 / order.length
    const index = Math.floor((t % 15) / seg)
    const lastIndex = Math.floor(((t - 0.033) % 15) / seg)
    if (index !== lastIndex || t < 0.1) send(order[index])
  },
  'dolly-zoom': (t, send, stream) => {
    if (t < 0.1) send(0)
    stream({ z: Math.sin(t * Math.PI / 3) * 30 })
  },
  breathing: (t, send, stream) => {
    if (t < 0.1) send(0)
    stream({ z: Math.sin(t * Math.PI / 2) * 5 })
  },
  'rising-shot': (t, send, stream) => {
    if (t < 0.1) send(0)
    const progress = t / 10
    stream({ y: progress * 50, pitch: -progress * 15 })
  },
  'descending-shot': (t, send, stream) => {
    if (t < 0.1) send(0)
    const progress = t / 10
    stream({ y: -progress * 50, pitch: progress * 15 })
  },
  'zoom-reveal': (t, send) => {
    const progress = t / 12
    if (progress < 0.33) {
      if (t < 0.1) send(0)
    } else if (progress < 0.66) {
      if (t >= 4 && t < 4.1) send(1)
    } else {
      if (t >= 8 && t < 8.1) send(2)
    }
  },
  'dramatic-push': (t, send, stream) => {
    if (t < 0.1) send(0)
    const progress = t / 3
    stream({ y: progress * 8, z: -progress * 40 })
  },
}

/* ── Parse helpers ────────────────────────────────────────────────── */

function parseAngles(data: any): Preset[] {
  const presets = data?.endpoints?.POST?.[0]?.presets
  if (!presets) return []
  return Object.entries(presets).map(([command, desc]) => {
    const suffix = command.split('.').pop() ?? command
    return {
      command,
      name: suffix.replace(/([a-z])([A-Z])/g, '$1 $2'),
      desc: desc as string,
    }
  })
}

function parseViewModes(data: any): Preset[] {
  const modes = data?.endpoints?.POST?.[0]?.modes
  if (!modes) return []
  return Object.entries(modes).map(([command, desc]) => ({
    command,
    name: command.split('.').pop() ?? command,
    desc: desc as string,
  }))
}

interface CamstreamMeta {
  axes: Axis[]
  defaults: CamState
  commandTemplate: string
}

function parseCamstream(data: any): CamstreamMeta {
  const post = data?.endpoints?.POST?.[0]
  const params = post?.params ?? {}
  const defaults: CamState = post?.defaults ?? {}
  const commandTemplate: string = post?.command ?? ''

  const axes = Object.entries(params).map(([key, desc]) => {
    const rangeMatch = (desc as string).match(/\((-?\d+)\s+to\s+(-?\d+)/)
    return {
      key,
      label: key.charAt(0).toUpperCase() + key.slice(1),
      min: rangeMatch ? Number(rangeMatch[1]) : -500,
      max: rangeMatch ? Number(rangeMatch[2]) : 500,
    }
  })

  return { axes, defaults, commandTemplate }
}

function parseAnimations(data: any): CameraAnimation[] {
  const anims: AnimationMeta[] = data?.animations ?? []
  return anims
    .filter((a) => ANIM_UPDATES[a.id])
    .map((a) => ({
      id: a.id,
      name: a.name,
      desc: a.description ?? a.desc ?? '',
      duration: a.duration,
      commands: a.commands,
      update: ANIM_UPDATES[a.id],
    }))
}

/* ── Build command string from template + axis values ─────────────── */

function fillTemplate(template: string, defaults: CamState, overrides: Partial<CamState>): string {
  const merged = { ...defaults, ...overrides }
  return template.replace(/\{(\w+)\}/g, (_, key) =>
    (merged[key] ?? 0).toFixed(2)
  )
}

/** Derive the static prefix from a template, e.g. "CAMSTREAM_" from "CAMSTREAM_{x}_{y}_..." */
function templatePrefix(template: string): string {
  const i = template.indexOf('{')
  return i >= 0 ? template.slice(0, i) : template
}

/* ── Component ────────────────────────────────────────────────────── */

interface Props {
  onCommand: (cmd: string) => void
}

export default function CameraControl({ onCommand }: Props) {
  const [activeAnim, setActiveAnim] = useState<string | null>(null)
  const intervalRef = useRef<number | null>(null)

  const [presets, setPresets] = useState<Preset[]>([])
  const [camMeta, setCamMeta] = useState<CamstreamMeta>({ axes: [], defaults: {}, commandTemplate: '' })
  const [cam, setCam] = useState<CamState>({})
  const [animations, setAnimations] = useState<CameraAnimation[]>([])
  const [viewModes, setViewModes] = useState<Preset[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    async function load() {
      try {
        const [anglesData, camstreamData, animData, viewData] = await Promise.all([
          fetchCommands('Camera-Controller/Angles'),
          fetchCommands('Camera-Controller/Full-Camera-Control'),
          fetchCommands('Camera-Controller/Animated-Camera'),
          fetchCommands('Camera-Controller/View-Mode'),
        ])
        if (cancelled) return
        setPresets(parseAngles(anglesData))
        const meta = parseCamstream(camstreamData)
        setCamMeta(meta)
        setCam({ ...meta.defaults })
        setAnimations(parseAnimations(animData))
        setViewModes(parseViewModes(viewData))
      } catch (e) {
        if (!cancelled) setError((e as Error).message)
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => { cancelled = true }
  }, [])

  const stopAnimation = useCallback(() => {
    if (intervalRef.current !== null) {
      clearInterval(intervalRef.current)
      intervalRef.current = null
    }
    setActiveAnim(null)
  }, [])

  const startAnimation = useCallback((anim: CameraAnimation) => {
    stopAnimation()
    setActiveAnim(anim.id)
    const startTime = Date.now()
    const prefix = templatePrefix(camMeta.commandTemplate)

    intervalRef.current = window.setInterval(() => {
      const elapsed = (Date.now() - startTime) / 1000
      const t = elapsed % anim.duration

      // send(i) — fires the i-th preset command from the animation's API data
      const send = (commandIndex: number) => {
        onCommand(anim.commands[commandIndex])
      }

      // stream({y: 25}) — fills the API template with axis values, updates slider state
      const stream = (axes: Partial<CamState>) => {
        const cmd = fillTemplate(camMeta.commandTemplate, camMeta.defaults, axes)
        onCommand(cmd)
        // Update slider display from the command
        const values = cmd.slice(prefix.length).split('_').map(Number)
        const next: CamState = {}
        camMeta.axes.forEach((a, i) => { next[a.key] = Math.round(values[i] ?? 0) })
        setCam(next)
      }

      anim.update(t, send, stream)
    }, 1000 / 30)
  }, [stopAnimation, onCommand, camMeta])

  useEffect(() => {
    return () => {
      if (intervalRef.current !== null) clearInterval(intervalRef.current)
    }
  }, [])

  if (loading) {
    return (
      <div className="container">
        <h2 className="container-title">Camera-Control</h2>
        <p>Loading...</p>
      </div>
    )
  }

  if (error) {
    return (
      <div className="container">
        <h2 className="container-title">Camera-Control</h2>
        <p style={{ color: '#f44' }}>Error: {error}</p>
      </div>
    )
  }

  return (
    <div className="container">
      <h2 className="container-title">Camera-Control</h2>

      <section>
        <h3>Camera Angle Presets</h3>
        <div className="controls">
          {presets.map(p => (
            <button key={p.command} onClick={() => {
              stopAnimation()
              onCommand(p.command)
              if (p.name === presets[0]?.name) setCam({ ...camMeta.defaults })
            }} title={p.desc}>
              {p.name}
            </button>
          ))}
        </div>
      </section>

      <section>
        <h3>Full Camera Control</h3>
        <p className="section-desc">Offsets from current preset</p>
        <div className="sliders">
          {camMeta.axes.map(axis => (
            <label key={axis.key} className="slider-row">
              <span className="slider-label">{axis.label}</span>
              <input
                type="range"
                min={axis.min}
                max={axis.max}
                value={cam[axis.key] ?? 0}
                onChange={e => {
                  stopAnimation()
                  const next = { ...cam, [axis.key]: Number(e.target.value) }
                  setCam(next)
                  onCommand(fillTemplate(camMeta.commandTemplate, camMeta.defaults, next))
                }}
              />
              <span className="slider-value">{cam[axis.key] ?? 0}</span>
            </label>
          ))}
        </div>
      </section>

      <section>
        <h3>Animated Camera</h3>
        <p className="section-desc">30fps loops — click to toggle</p>
        <div className="controls">
          {animations.map(a => (
            <button
              key={a.id}
              className={activeAnim === a.id ? 'active' : ''}
              onClick={() => activeAnim === a.id ? stopAnimation() : startAnimation(a)}
              title={a.desc}
            >
              {activeAnim === a.id ? `■ ${a.name}` : a.name}
            </button>
          ))}
        </div>
      </section>

      <section>
        <h3>View Mode</h3>
        <div className="controls">
          {viewModes.map(p => (
            <button key={p.command} onClick={() => onCommand(p.command)} title={p.desc}>
              {p.name}
            </button>
          ))}
        </div>
      </section>
    </div>
  )
}
