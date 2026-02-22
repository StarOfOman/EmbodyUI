import { useEffect, useState } from 'react'
import { fetchCommands, fetchTextures, CharacterTextures, TextureEntry } from '../lib/api'

/* ── Types ────────────────────────────────────────────────────────── */

interface SkinEndpoint {
  command: string
  description: string
  params: Record<string, string>
}

interface SkinMeta {
  toneCommand: SkinEndpoint | null
  faceCommand: SkinEndpoint | null
  bodyCommand: SkinEndpoint | null
}

/* ── Parse ────────────────────────────────────────────────────────── */

function parseSkin(data: any): SkinMeta {
  const posts: any[] = data?.endpoints?.POST ?? []
  let toneCommand: SkinEndpoint | null = null
  let faceCommand: SkinEndpoint | null = null
  let bodyCommand: SkinEndpoint | null = null

  for (const ep of posts) {
    const cmd: string = ep.command ?? ''
    if (cmd.includes('{floatValue}')) toneCommand = ep
    else if (cmd.includes('Face')) faceCommand = ep
    else if (cmd.includes('Body')) bodyCommand = ep
  }

  return { toneCommand, faceCommand, bodyCommand }
}

function fillCmd(template: string, values: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (_, key) => values[key] ?? '')
}

function sliderToFloat(value: number, paramDesc: string): string {
  const rangeMatch = paramDesc.match(/([\d.]+)\s+to\s+([\d.]+)/)
  const min = rangeMatch ? parseFloat(rangeMatch[1]) : 0.04
  const max = rangeMatch ? parseFloat(rangeMatch[2]) : 1.30
  return (min + (value / 100) * (max - min)).toFixed(2)
}

/* ── Example prompts for AI generation ────────────────────────────── */

const EXAMPLE_PROMPTS = [
  { name: 'Zombie', prompt: 'zombie skin with decay and green tint' },
  { name: 'Reptile', prompt: 'reptilian scales with iridescent sheen' },
  { name: 'Gold', prompt: 'metallic gold skin with ornate patterns' },
  { name: 'Topology', prompt: 'wireframe topology mesh overlay' },
  { name: 'Sorceress', prompt: 'mystical glowing runes on dark skin' },
  { name: 'Ocean Spirit', prompt: 'bioluminescent ocean creature skin' },
]

/* ── Texture card ─────────────────────────────────────────────────── */

function TextureCard({ entry, label, onClick }: {
  entry: TextureEntry; label: string; onClick: () => void
}) {
  return (
    <div style={{
      background: '#1e1e1e', border: '1px solid #333', borderRadius: '6px',
      padding: '0.5rem', width: '120px', textAlign: 'center',
    }}>
      <img
        src={entry.signedUrl}
        alt={entry.name}
        style={{ width: '100%', borderRadius: '4px', marginBottom: '0.4rem' }}
      />
      <p style={{ fontSize: '0.7rem', color: '#aaa', marginBottom: '0.4rem' }}>{entry.name}</p>
      <button
        onClick={onClick}
        style={{
          padding: '0.3rem 0.6rem', background: '#2a3a2a',
          border: '1px solid #4a4', borderRadius: '4px', color: '#8d8',
          fontSize: '0.75rem', cursor: 'pointer', width: '100%',
        }}
      >
        {label}
      </button>
    </div>
  )
}

/* ── Component ────────────────────────────────────────────────────── */

interface Props {
  onCommand: (cmd: string) => void
  activeCharacter?: string | null
}

export default function SkinCustomization({ onCommand, activeCharacter }: Props) {
  const [meta, setMeta] = useState<SkinMeta>({ toneCommand: null, faceCommand: null, bodyCommand: null })
  const [textures, setTextures] = useState<Record<string, CharacterTextures>>({})
  const [skinValue, setSkinValue] = useState(50)
  const [prompt, setPrompt] = useState('')
  const [mockUrl, setMockUrl] = useState<string | null>(null)
  const [generating, setGenerating] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    async function load() {
      try {
        const [skinData, textureData] = await Promise.all([
          fetchCommands('Customization/Skin'),
          fetchTextures().catch(() => ({} as Record<string, CharacterTextures>)),
        ])
        if (cancelled) return
        setMeta(parseSkin(skinData))
        setTextures(textureData)
      } catch (e) {
        if (!cancelled) setError((e as Error).message)
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => { cancelled = true }
  }, [])

  const handleToneChange = (value: number) => {
    setSkinValue(value)
    if (!meta.toneCommand) return
    const paramKey = Object.keys(meta.toneCommand.params)[0]
    const floatVal = sliderToFloat(value, meta.toneCommand.params[paramKey])
    onCommand(fillCmd(meta.toneCommand.command, { [paramKey]: floatVal }))
  }

  const mockGenerate = () => {
    if (!prompt.trim()) return
    setGenerating(true)
    setTimeout(() => {
      const fakeUrl = `https://example.com/textures/${encodeURIComponent(prompt.trim().toLowerCase().replace(/\s+/g, '-'))}.png`
      setMockUrl(fakeUrl)
      setGenerating(false)
    }, 1500)
  }

  const applyTexture = (url: string, type: 'face' | 'body') => {
    const endpoint = type === 'face' ? meta.faceCommand : meta.bodyCommand
    if (!endpoint) return
    const cmd = fillCmd(endpoint.command, { url })
    // Send twice — workaround documented in the API spec
    onCommand(cmd)
    onCommand(cmd)
  }

  // Default textures: find by active character name
  const defaultKey = Object.keys(textures).find(
    k => k.toLowerCase() === (activeCharacter ?? 'lucy').toLowerCase()
  )
  const defaultTextures = defaultKey ? textures[defaultKey]?.defaults : null

  // Preset skins: always from the "metahuman" folder (works for all characters)
  const presetKey = Object.keys(textures).find(
    k => k.toLowerCase() === 'metahuman'
  )
  const presetSkins = presetKey ? textures[presetKey]?.presets ?? [] : []

  if (loading) return null
  if (error) return <p style={{ color: '#f44' }}>Skin error: {error}</p>

  return (
    <>
      {/* Skin Tone */}
      {meta.toneCommand && (
        <section>
          <h3>Skin Tone</h3>
          <p className="section-desc">{meta.toneCommand.description}</p>
          <div className="sliders">
            <label className="slider-row">
              <span className="slider-label">Tone</span>
              <input
                type="range"
                min={0}
                max={100}
                value={skinValue}
                onChange={e => handleToneChange(Number(e.target.value))}
              />
              <span className="slider-value">{skinValue}</span>
            </label>
          </div>
        </section>
      )}

      {/* Default Diffuse Textures */}
      {defaultTextures && (defaultTextures.face || defaultTextures.body) && (
        <section>
          <h3>Diffuse Textures{defaultKey ? ` — ${defaultKey}` : ''}</h3>
          <p className="section-desc">Base head and body diffuse for the selected character</p>
          <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
            {defaultTextures.face && (
              <TextureCard
                entry={defaultTextures.face}
                label="Apply Face"
                onClick={() => applyTexture(defaultTextures.face!.signedUrl, 'face')}
              />
            )}
            {defaultTextures.body && (
              <TextureCard
                entry={defaultTextures.body}
                label="Apply Body"
                onClick={() => applyTexture(defaultTextures.body!.signedUrl, 'body')}
              />
            )}
          </div>
        </section>
      )}

      {/* Preset Skins (universal — work for all characters) */}
      {presetSkins.length > 0 && (
        <section>
          <h3>Preset Skins</h3>
          <p className="section-desc">Pre-made textures — apply to any character</p>
          <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
            {presetSkins.map(preset => {
              const isFace = preset.path.toLowerCase().includes('/face/')
              const type: 'face' | 'body' = isFace ? 'face' : 'body'
              return (
                <TextureCard
                  key={preset.path}
                  entry={preset}
                  label={`Apply ${isFace ? 'Face' : 'Body'}`}
                  onClick={() => applyTexture(preset.signedUrl, type)}
                />
              )
            })}
          </div>
        </section>
      )}

      {/* AI Texture Generation (mock) */}
      {(meta.faceCommand || meta.bodyCommand) && (
        <section>
          <h3>AI Skin Generation</h3>
          <p className="section-desc">Generate textures from a text prompt via Gemini</p>
          <p className="section-note">
            Generation is currently a mock — enter a prompt to see the commands that would be sent.
          </p>

          {/* Example prompts */}
          <p style={{ fontSize: '0.75rem', color: '#666', marginBottom: '0.4rem' }}>Example prompts:</p>
          <div className="controls" style={{ marginBottom: '0.75rem' }}>
            {EXAMPLE_PROMPTS.map(ex => (
              <button
                key={ex.name}
                onClick={() => setPrompt(ex.prompt)}
                title={ex.prompt}
              >
                {ex.name}
              </button>
            ))}
          </div>

          {/* Prompt input */}
          <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '0.75rem' }}>
            <input
              type="text"
              placeholder="Describe a skin texture..."
              value={prompt}
              onChange={e => setPrompt(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && mockGenerate()}
              style={{
                flex: 1, padding: '0.5rem 0.75rem', background: '#2a2a2a',
                border: '1px solid #444', borderRadius: '6px', color: '#e0e0e0',
                fontSize: '0.85rem', outline: 'none',
              }}
            />
            <button
              onClick={mockGenerate}
              disabled={generating || !prompt.trim()}
              style={{
                padding: '0.5rem 1rem', background: generating ? '#333' : '#2a2a2a',
                border: '1px solid #444', borderRadius: '6px', color: '#e0e0e0',
                fontSize: '0.85rem', cursor: generating ? 'wait' : 'pointer',
              }}
            >
              {generating ? 'Generating...' : 'Generate'}
            </button>
          </div>

          {/* Generated texture preview + apply */}
          {mockUrl && (
            <div style={{
              background: '#1e1e1e', border: '1px solid #333', borderRadius: '6px',
              padding: '0.75rem',
            }}>
              <p style={{ fontSize: '0.8rem', color: '#aaa', marginBottom: '0.5rem' }}>
                Texture URL: <span style={{ color: '#6d9', wordBreak: 'break-all' }}>{mockUrl}</span>
              </p>
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                {meta.faceCommand && (
                  <button
                    onClick={() => applyTexture(mockUrl, 'face')}
                    style={{
                      padding: '0.5rem 1rem', background: '#2a3a2a',
                      border: '1px solid #4a4', borderRadius: '6px', color: '#8d8',
                      fontSize: '0.85rem', cursor: 'pointer',
                    }}
                  >
                    Apply to Face
                  </button>
                )}
                {meta.bodyCommand && (
                  <button
                    onClick={() => applyTexture(mockUrl, 'body')}
                    style={{
                      padding: '0.5rem 1rem', background: '#2a3a2a',
                      border: '1px solid #4a4', borderRadius: '6px', color: '#8d8',
                      fontSize: '0.85rem', cursor: 'pointer',
                    }}
                  >
                    Apply to Body
                  </button>
                )}
              </div>
            </div>
          )}
        </section>
      )}
    </>
  )
}
