import { useEffect, useState, useRef, useCallback } from 'react'
import { fetchCommands } from '../lib/api'

/* ── Types ────────────────────────────────────────────────────────── */

interface Voice {
  name: string
  id: string
  voiceId: string
  character: string
  isDefault: boolean
}

interface TTSTemplates {
  authTemplate: string
  speakTemplate: string
  byobTemplate: string
  narrationOnOff: string
  subtitlesOnOff: string
}

interface TTSMeta {
  voices: Voice[]
  templates: TTSTemplates
  textSanitization: Record<string, string>
  chunkDelay: number
}

/* ── Parse ────────────────────────────────────────────────────────── */

function parseTTSMeta(
  elevenData: any,
  byobData: any,
  narData: any,
  subtData: any,
  voiceResults: { data: any; path: string }[],
): TTSMeta {
  const posts: any[] = elevenData?.endpoints?.POST ?? []
  let authTemplate = ''
  let speakTemplate = ''
  for (const ep of posts) {
    const cmd: string = ep.command ?? ''
    if (cmd.includes('{apiKey}') && cmd.includes('{voiceId}')) authTemplate = cmd
    else if (cmd.includes('{text}')) speakTemplate = cmd
  }

  const byobPosts: any[] = byobData?.endpoints?.POST ?? []
  const byobTemplate = byobPosts[0]?.command ?? ''

  let narrationOnOff = ''
  for (const ep of (narData?.endpoints?.POST ?? [])) {
    const cmd: string = ep.command ?? ''
    if (cmd.includes('{On|Off}') || cmd.includes('On') || cmd.includes('Off')) {
      narrationOnOff = cmd
    }
  }

  let subtitlesOnOff = ''
  for (const ep of (subtData?.endpoints?.POST ?? [])) {
    const cmd: string = ep.command ?? ''
    if (cmd.includes('{On|Off}') || cmd.includes('On') || cmd.includes('Off')) {
      subtitlesOnOff = cmd
    }
  }

  const voices: Voice[] = voiceResults
    .filter(v => v.data?.voice)
    .map(v => ({
      name: v.data.voice.name,
      id: v.data.voice.id,
      voiceId: v.data.voice.voiceId,
      character: v.data.voice.character,
      isDefault: v.data.voice.isDefault ?? false,
    }))
    .sort((a, b) => (b.isDefault ? 1 : 0) - (a.isDefault ? 1 : 0))

  const chunkDelay = elevenData?.endpoints?.POST?.[1]?.chunking?.delayBetweenChunks
    ? parseInt(elevenData.endpoints.POST[1].chunking.delayBetweenChunks)
    : 100

  const textSanitization = posts[1]?.textSanitization ?? {}

  return { voices, templates: { authTemplate, speakTemplate, byobTemplate, narrationOnOff, subtitlesOnOff }, textSanitization, chunkDelay }
}

/* ── Text sanitization ─────────────────────────────────────────────── */

function sanitizeText(text: string): string {
  return text
    .replace(/\n/g, ' ')
    .replace(/_/g, ' ')
    .replace(/[^\w\s.,!?'-]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/* ── Chunk text for sequential TTS ─────────────────────────────────── */

function chunkText(text: string, maxLen = 500): string[] {
  if (text.length <= maxLen) return [text]
  const chunks: string[] = []
  let remaining = text
  while (remaining.length > 0) {
    if (remaining.length <= maxLen) {
      chunks.push(remaining)
      break
    }
    let splitIdx = remaining.lastIndexOf('. ', maxLen)
    if (splitIdx < maxLen / 2) splitIdx = remaining.lastIndexOf(' ', maxLen)
    if (splitIdx < maxLen / 2) splitIdx = maxLen
    chunks.push(remaining.slice(0, splitIdx + 1).trim())
    remaining = remaining.slice(splitIdx + 1).trim()
  }
  return chunks
}

/* ── Collapsible sub-section ─────────────────────────────────────── */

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

/* ── Component ────────────────────────────────────────────────────── */

interface Props {
  onCommand: (cmd: string) => void
}

export default function TTSControl({ onCommand }: Props) {
  const [meta, setMeta] = useState<TTSMeta | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // TTS state
  const [selectedVoice, setSelectedVoice] = useState<Voice | null>(null)
  const [apiKey, setApiKey] = useState('')
  const [text, setText] = useState('')
  const [stability, setStability] = useState(0.5)
  const [similarity, setSimilarity] = useState(0.75)
  const [style, setStyleParam] = useState(0.0)
  const [speakerBoost, setSpeakerBoost] = useState(1.0)
  const [emotion, setEmotion] = useState('Neutral')
  const [intensity, setIntensity] = useState(0.5)
  const [narrationOn, setNarrationOn] = useState(false)
  const [subtitlesOn, setSubtitlesOn] = useState(false)
  const [isSpeaking, setIsSpeaking] = useState(false)

  // BYOB state
  const [byobUrl, setByobUrl] = useState('')
  const [byobMood, setByobMood] = useState('Neutral')
  const [byobIntensity, setByobIntensity] = useState(0.5)

  const chunkQueueRef = useRef<string[]>([])

  // Voice API paths
  const voicePaths = [
    'TTS/Voices/ElevenLabs/MetaHuman-1-Default',
    'TTS/Voices/ElevenLabs/MetaHuman-2-Default',
    'TTS/Voices/ElevenLabs/MetaHuman-3-Default',
    'TTS/Voices/ElevenLabs/MetaHuman-4-Default',
    'TTS/Voices/ElevenLabs/Robotic-Feminine',
    'TTS/Voices/ElevenLabs/Witchlike',
  ]

  useEffect(() => {
    let cancelled = false
    async function load() {
      try {
        const [elevenData, byobData, narData, subtData, ...voiceDataArr] = await Promise.all([
          fetchCommands('TTS/ElevenLabs'),
          fetchCommands('TTS/Custom-TTS').catch(() => ({})),
          fetchCommands('TTS/Speech-Tracking/Narration').catch(() => ({})),
          fetchCommands('TTS/Speech-Tracking/Subtitles').catch(() => ({})),
          ...voicePaths.map(p => fetchCommands(p).catch(() => null)),
        ])
        if (cancelled) return

        const voiceResults = voiceDataArr.map((data, i) => ({
          data,
          path: voicePaths[i],
        })).filter(v => v.data !== null)

        const parsed = parseTTSMeta(elevenData, byobData, narData, subtData, voiceResults)
        setMeta(parsed)

        // Select default voice
        const defaultVoice = parsed.voices.find(v => v.isDefault) ?? parsed.voices[0]
        if (defaultVoice) setSelectedVoice(defaultVoice)
      } catch (e) {
        if (!cancelled) setError((e as Error).message)
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => { cancelled = true }
  }, [])

  /** Build auth command from template */
  const sendAuth = useCallback((voice: Voice) => {
    if (!meta?.templates.authTemplate || !apiKey) return
    const cmd = meta.templates.authTemplate
      .replace('{apiKey}', apiKey)
      .replace('{voiceId}', voice.voiceId)
    onCommand(cmd)
  }, [meta, apiKey, onCommand])

  /** Build speak command from template */
  const buildSpeakCmd = useCallback((chunk: string) => {
    if (!meta?.templates.speakTemplate) return ''
    return meta.templates.speakTemplate
      .replace('{text}', chunk)
      .replace('{stability}', stability.toFixed(2))
      .replace('{similarity}', similarity.toFixed(2))
      .replace('{style}', style.toFixed(2))
      .replace('{speakerBoost}', speakerBoost.toFixed(2))
      .replace('{modelFlag}', '1')
      .replace('{emotion}', emotion)
      .replace('{intensity}', intensity.toFixed(2))
  }, [meta, stability, similarity, style, speakerBoost, emotion, intensity])

  const handleSpeak = () => {
    if (!selectedVoice || !text.trim() || !apiKey || isSpeaking) return
    const clean = sanitizeText(text)
    if (!clean) return

    // Send auth first
    sendAuth(selectedVoice)

    // Chunk and send
    const chunks = chunkText(clean)
    if (chunks.length === 1) {
      const cmd = buildSpeakCmd(chunks[0])
      if (cmd) onCommand(cmd)
    } else {
      // Queue chunks — first one sends immediately, rest wait for completion signals
      chunkQueueRef.current = chunks.slice(1)
      const cmd = buildSpeakCmd(chunks[0])
      if (cmd) onCommand(cmd)
      setIsSpeaking(true)
    }
  }

  /** Send BYOB command */
  const handleByob = () => {
    if (!meta?.templates.byobTemplate || !byobUrl.trim()) return
    const cmd = meta.templates.byobTemplate
      .replace('{cloudinaryUrl}', byobUrl.trim())
      .replace('{mood}', byobMood)
      .replace('{intensity}', byobIntensity.toFixed(2))
    onCommand(cmd)
  }

  /** Toggle narration */
  const toggleNarration = () => {
    if (!meta?.templates.narrationOnOff) return
    const next = !narrationOn
    setNarrationOn(next)
    const base = meta.templates.narrationOnOff.replace('{On|Off}', '')
    onCommand(`${base}${next ? 'On' : 'Off'}`)
  }

  /** Toggle subtitles */
  const toggleSubtitles = () => {
    if (!meta?.templates.subtitlesOnOff) return
    const next = !subtitlesOn
    setSubtitlesOn(next)
    const base = meta.templates.subtitlesOnOff.replace('{On|Off}', '')
    onCommand(`${base}${next ? 'On' : 'Off'}`)
  }

  const emotions = ['Neutral', 'Happy', 'Sad', 'Angry', 'Surprised', 'Disgusted', 'Fearful']

  if (loading) {
    return (
      <div className="container">
        <h2 className="container-title">Text-to-Speech</h2>
        <p>Loading...</p>
      </div>
    )
  }

  if (error) {
    return (
      <div className="container">
        <h2 className="container-title">Text-to-Speech</h2>
        <p style={{ color: '#f44' }}>Error: {error}</p>
      </div>
    )
  }

  return (
    <div className="container">
      <h2 className="container-title">Text-to-Speech</h2>

      {/* API Key */}
      <section>
        <h3>ElevenLabs API Key</h3>
        <p className="section-desc">Required for TTS synthesis — stored in browser only</p>
        <input
          type="password"
          value={apiKey}
          onChange={e => setApiKey(e.target.value)}
          placeholder="Enter your ElevenLabs API key"
          style={{
            width: '100%', padding: '0.5rem', background: '#1a1a2a',
            border: '1px solid #333', borderRadius: '4px', color: '#ccc',
            fontSize: '0.8rem', boxSizing: 'border-box',
          }}
        />
      </section>

      {/* Voice Selection */}
      {meta && meta.voices.length > 0 && (
        <section>
          <h3>Voice</h3>
          <p className="section-desc">Select a character voice for speech</p>
          <div className="controls">
            {meta.voices.map(v => (
              <button
                key={v.id}
                className={selectedVoice?.id === v.id ? 'active' : ''}
                onClick={() => setSelectedVoice(v)}
                title={v.character}
              >
                {v.name}
              </button>
            ))}
          </div>
        </section>
      )}

      {/* ElevenLabs TTS */}
      <section>
        <h3>Speak</h3>
        <p className="section-desc">Type text for the MetaHuman to speak with lip-sync</p>
        <textarea
          value={text}
          onChange={e => setText(e.target.value)}
          placeholder="Enter text to speak..."
          rows={4}
          style={{
            width: '100%', padding: '0.5rem', background: '#1a1a2a',
            border: '1px solid #333', borderRadius: '4px', color: '#ccc',
            fontSize: '0.8rem', resize: 'vertical', boxSizing: 'border-box',
            fontFamily: 'inherit',
          }}
        />

        {/* Emotion */}
        <div style={{ marginTop: '0.5rem', marginBottom: '0.5rem' }}>
          <p style={{ fontSize: '0.75rem', color: '#666', marginBottom: '0.3rem' }}>Emotion</p>
          <div className="controls">
            {emotions.map(e => (
              <button
                key={e}
                className={emotion === e ? 'active' : ''}
                onClick={() => setEmotion(e)}
              >
                {e}
              </button>
            ))}
          </div>
        </div>

        {/* Voice params */}
        <Section title="Voice Parameters" defaultOpen={false}>
          <div className="sliders">
            <label className="slider-row">
              <span className="slider-label" style={{ width: '8rem', fontSize: '0.7rem' }}>Stability</span>
              <input type="range" min={0} max={100} value={Math.round(stability * 100)}
                onChange={e => setStability(Number(e.target.value) / 100)} />
              <span className="slider-value">{stability.toFixed(2)}</span>
            </label>
            <label className="slider-row">
              <span className="slider-label" style={{ width: '8rem', fontSize: '0.7rem' }}>Similarity</span>
              <input type="range" min={0} max={100} value={Math.round(similarity * 100)}
                onChange={e => setSimilarity(Number(e.target.value) / 100)} />
              <span className="slider-value">{similarity.toFixed(2)}</span>
            </label>
            <label className="slider-row">
              <span className="slider-label" style={{ width: '8rem', fontSize: '0.7rem' }}>Style</span>
              <input type="range" min={0} max={100} value={Math.round(style * 100)}
                onChange={e => setStyleParam(Number(e.target.value) / 100)} />
              <span className="slider-value">{style.toFixed(2)}</span>
            </label>
            <label className="slider-row">
              <span className="slider-label" style={{ width: '8rem', fontSize: '0.7rem' }}>Speaker Boost</span>
              <input type="range" min={0} max={100} value={Math.round(speakerBoost * 100)}
                onChange={e => setSpeakerBoost(Number(e.target.value) / 100)} />
              <span className="slider-value">{speakerBoost.toFixed(2)}</span>
            </label>
            <label className="slider-row">
              <span className="slider-label" style={{ width: '8rem', fontSize: '0.7rem' }}>Intensity</span>
              <input type="range" min={0} max={100} value={Math.round(intensity * 100)}
                onChange={e => setIntensity(Number(e.target.value) / 100)} />
              <span className="slider-value">{intensity.toFixed(2)}</span>
            </label>
          </div>
        </Section>

        <button
          onClick={handleSpeak}
          disabled={!apiKey || !text.trim() || !selectedVoice || isSpeaking}
          style={{
            padding: '0.5rem 1.2rem', background: apiKey && text.trim() && selectedVoice ? '#4a7' : '#333',
            border: '1px solid #4a7', borderRadius: '4px', color: '#fff',
            fontSize: '0.85rem', cursor: apiKey && text.trim() && selectedVoice ? 'pointer' : 'not-allowed',
            opacity: isSpeaking ? 0.5 : 1,
          }}
        >
          {isSpeaking ? 'Speaking...' : 'Speak'}
        </button>
      </section>

      {/* BYOB (Custom Audio) */}
      <Section title="Custom Audio (BYOB)">
        <p className="section-desc">Play a pre-recorded audio URL with lip-sync</p>
        <input
          type="text"
          value={byobUrl}
          onChange={e => setByobUrl(e.target.value)}
          placeholder="Cloudinary audio URL"
          style={{
            width: '100%', padding: '0.4rem', background: '#1a1a2a',
            border: '1px solid #333', borderRadius: '4px', color: '#ccc',
            fontSize: '0.75rem', marginBottom: '0.5rem', boxSizing: 'border-box',
          }}
        />
        <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '0.5rem', flexWrap: 'wrap' }}>
          <select
            value={byobMood}
            onChange={e => setByobMood(e.target.value)}
            style={{
              padding: '0.3rem', background: '#1a1a2a', border: '1px solid #333',
              borderRadius: '4px', color: '#ccc', fontSize: '0.75rem',
            }}
          >
            {emotions.map(e => <option key={e} value={e}>{e}</option>)}
          </select>
          <label style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.7rem', color: '#aaa' }}>
            Intensity
            <input type="range" min={0} max={100} value={Math.round(byobIntensity * 100)}
              onChange={e => setByobIntensity(Number(e.target.value) / 100)}
              style={{ width: '5rem' }} />
            <span>{byobIntensity.toFixed(2)}</span>
          </label>
        </div>
        <button
          onClick={handleByob}
          disabled={!byobUrl.trim()}
          style={{
            padding: '0.4rem 0.8rem', background: byobUrl.trim() ? '#47a' : '#333',
            border: '1px solid #47a', borderRadius: '4px', color: '#fff',
            fontSize: '0.8rem', cursor: byobUrl.trim() ? 'pointer' : 'not-allowed',
          }}
        >
          Play Audio
        </button>
      </Section>

      {/* Toggles */}
      <section>
        <h3>Speech Options</h3>
        <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
          <button
            className={narrationOn ? 'active' : ''}
            onClick={toggleNarration}
            title="When on, TTS audio plays without lip-sync (narrator mode)"
          >
            Narration: {narrationOn ? 'On' : 'Off'}
          </button>
          <button
            className={subtitlesOn ? 'active' : ''}
            onClick={toggleSubtitles}
            title="Toggle subtitle display in the scene"
          >
            Subtitles: {subtitlesOn ? 'On' : 'Off'}
          </button>
        </div>
      </section>
    </div>
  )
}
