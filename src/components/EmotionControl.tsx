import { useEffect, useState } from 'react'
import { fetchCommands } from '../lib/api'

/* ── Types ────────────────────────────────────────────────────────── */

interface EmotionMeta {
  template: string
  emotions: string[]
  blendModes: Record<string, string>
  defaults: {
    emotion: string
    strength: number
    blend: number
    blendMode: string
  }
}

/* ── Parse ────────────────────────────────────────────────────────── */

function parseEmotionMeta(data: any): EmotionMeta | null {
  const posts: any[] = data?.endpoints?.POST ?? []
  const ep = posts[0]
  if (!ep) return null

  const defaults = ep.defaults ?? {}
  return {
    template: ep.command ?? '',
    emotions: ep.emotions ?? [],
    blendModes: ep.blendModes ?? {},
    defaults: {
      emotion: defaults.Emotion ?? 'Neutral',
      strength: defaults.Strength ?? 0.8,
      blend: defaults.Blend ?? 0.77,
      blendMode: defaults.BlendMode ?? 'BlendByWeight',
    },
  }
}

/* ── Component ────────────────────────────────────────────────────── */

interface Props {
  onCommand: (cmd: string) => void
}

export default function EmotionControl({ onCommand }: Props) {
  const [meta, setMeta] = useState<EmotionMeta | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [activeEmotion, setActiveEmotion] = useState<string | null>(null)
  const [strength, setStrength] = useState(0.8)
  const [blend, setBlend] = useState(0.77)
  const [blendMode, setBlendMode] = useState('BlendByWeight')

  useEffect(() => {
    let cancelled = false
    async function load() {
      try {
        const data = await fetchCommands('Emotion')
        if (cancelled) return
        const parsed = parseEmotionMeta(data)
        if (parsed) {
          setMeta(parsed)
          setStrength(parsed.defaults.strength)
          setBlend(parsed.defaults.blend)
          setBlendMode(parsed.defaults.blendMode)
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

  const sendEmotion = (emotion: string) => {
    if (!meta?.template) return
    setActiveEmotion(emotion)
    const cmd = meta.template
      .replace('{Emotion}', emotion)
      .replace('{Strength}', strength.toFixed(2))
      .replace('{Blend}', blend.toFixed(2))
      .replace('{BlendMode}', blendMode)
    onCommand(cmd)
  }

  /** Re-send current emotion when sliders change */
  const resend = (newStrength: number, newBlend: number, newMode: string) => {
    if (!meta?.template || !activeEmotion) return
    const cmd = meta.template
      .replace('{Emotion}', activeEmotion)
      .replace('{Strength}', newStrength.toFixed(2))
      .replace('{Blend}', newBlend.toFixed(2))
      .replace('{BlendMode}', newMode)
    onCommand(cmd)
  }

  if (loading) {
    return (
      <div className="container">
        <h2 className="container-title">Emotion</h2>
        <p>Loading...</p>
      </div>
    )
  }

  if (error || !meta) {
    return (
      <div className="container">
        <h2 className="container-title">Emotion</h2>
        <p style={{ color: '#f44' }}>Error: {error ?? 'No data'}</p>
      </div>
    )
  }

  return (
    <div className="container">
      <h2 className="container-title">Emotion</h2>

      <section>
        <h3>Face Emotion</h3>
        <p className="section-desc">Set the MetaHuman procedural face emotion</p>
        <div className="controls">
          {meta.emotions.map(e => (
            <button
              key={e}
              className={activeEmotion === e ? 'active' : ''}
              onClick={() => sendEmotion(e)}
            >
              {e}
            </button>
          ))}
        </div>
      </section>

      <section>
        <h3>Parameters</h3>
        <div className="sliders">
          <label className="slider-row">
            <span className="slider-label" style={{ width: '8rem', fontSize: '0.7rem' }}>Strength</span>
            <input type="range" min={0} max={100}
              value={Math.round(strength * 100)}
              onChange={e => {
                const v = Number(e.target.value) / 100
                setStrength(v)
                resend(v, blend, blendMode)
              }} />
            <span className="slider-value">{strength.toFixed(2)}</span>
          </label>
          <label className="slider-row">
            <span className="slider-label" style={{ width: '8rem', fontSize: '0.7rem' }}>Blend</span>
            <input type="range" min={0} max={100}
              value={Math.round(blend * 100)}
              onChange={e => {
                const v = Number(e.target.value) / 100
                setBlend(v)
                resend(strength, v, blendMode)
              }} />
            <span className="slider-value">{blend.toFixed(2)}</span>
          </label>
        </div>
      </section>

      <section>
        <h3>Blend Mode</h3>
        <p className="section-desc">How the emotion blends with the current face animation</p>
        <div className="controls">
          {Object.entries(meta.blendModes).map(([mode, desc]) => (
            <button
              key={mode}
              className={blendMode === mode ? 'active' : ''}
              onClick={() => {
                setBlendMode(mode)
                resend(strength, blend, mode)
              }}
              title={desc}
            >
              {mode}
            </button>
          ))}
        </div>
      </section>
    </div>
  )
}
