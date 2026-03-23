import { useEffect, useState, useRef, useCallback } from 'react'
import { fetchCommands } from '../lib/api'

/* ── Types ────────────────────────────────────────────────────────── */

interface ScenePreset {
  name: string
  description: string
  objectCount?: number
  categories?: string[]
  commands?: string[]
}

interface SpawnTemplates {
  spawn: string
  move: string
  deleteSingle: string
  deleteAll: string
}

interface LightingTemplates {
  intensity: string
  color: string
  lightColor: string
  lightIntensity: string
}

interface LightPreset {
  name: string
  color: { r: number; g: number; b: number }
  intensity: number
}

interface LightAnimEffect {
  name: string
  extraLights: number
  description: string
}

interface BackgroundTemplates {
  image: string
  videoPlane: string
  videoUI: string
}

interface ProceduralRockCmd {
  command: string
  description: string
  options?: string[]
  params?: string
}

interface SceneMeta {
  presets: ScenePreset[]
  spawnTemplates: SpawnTemplates
  catalog: Record<string, string[]>
  lightingTemplates: LightingTemplates
  lightPresets: LightPreset[]
  lightAnimEffects: LightAnimEffect[]
  backgroundTemplates: BackgroundTemplates
  proceduralRockCmds: ProceduralRockCmd[]
  loadingNotes: Record<string, string>
}

interface SpawnedObject {
  tag: string
  type: string
  x: number; y: number; z: number
  rotX: number; rotY: number; rotZ: number
  scaleX: number; scaleY: number; scaleZ: number
}

/* ── Parse ────────────────────────────────────────────────────────── */

function parseSceneMeta(
  presetData: any, buildData: any, lightData: any,
  bgImageData: any, bgVideoData: any,
): SceneMeta {
  // Presets
  const rawPresets = presetData?.presets ?? {}
  const presets: ScenePreset[] = Object.entries(rawPresets).map(([name, p]: [string, any]) => ({
    name,
    description: p.description ?? '',
    objectCount: p.object_count,
    categories: p.categories_used,
    commands: p.commands,
  }))

  // Spawn templates
  const buildPosts: any[] = buildData?.endpoints?.POST ?? []
  const spawnTemplates: SpawnTemplates = { spawn: '', move: '', deleteSingle: '', deleteAll: '' }
  for (const ep of buildPosts) {
    const cmd: string = ep.command ?? ''
    if (cmd.includes('{tag}') && cmd.includes('{Category.Object}')) spawnTemplates.spawn = cmd
    else if (cmd.includes('{tag}') && cmd.includes('{x}') && !cmd.includes('{Category')) spawnTemplates.move = cmd
    else if (cmd.includes('{tag}') && Object.keys(ep.params ?? {}).length === 1) spawnTemplates.deleteSingle = cmd
    else if (Object.keys(ep.params ?? {}).length === 0 && cmd.length < 10) spawnTemplates.deleteAll = cmd
  }

  // Catalog
  const catalog: Record<string, string[]> = buildData?.spawnable_catalog ?? {}

  // Procedural rock commands
  const proceduralRockCmds: ProceduralRockCmd[] = (buildData?.procedural_rock?.commands ?? []).map((c: any) => ({
    command: c.command ?? '',
    description: c.description ?? '',
    options: c.options,
    params: c.params,
  }))

  // Lighting
  const lightPosts: any[] = lightData?.endpoints?.POST ?? []
  const lightingTemplates: LightingTemplates = { intensity: '', color: '', lightColor: '', lightIntensity: '' }
  for (const ep of lightPosts) {
    const cmd: string = ep.command ?? ''
    const desc: string = (ep.description ?? '').toLowerCase()
    if (cmd.includes('{value}') && desc.includes('directional')) lightingTemplates.intensity = cmd
    else if (cmd.includes('{r}') && desc.includes('directional')) lightingTemplates.color = cmd
    else if (cmd.includes('{tag}') && cmd.includes('{r}')) lightingTemplates.lightColor = cmd
    else if (cmd.includes('{tag}') && cmd.includes('{value}')) lightingTemplates.lightIntensity = cmd
  }

  const lightPresets: LightPreset[] = (lightData?.presets?.presets ?? []).map((p: any) => ({
    name: p.name,
    color: p.color,
    intensity: p.intensity,
  }))

  const lightAnimEffects: LightAnimEffect[] = (lightData?.animated_effects?.effects ?? []).map((e: any) => ({
    name: e.name,
    extraLights: e.extra_lights,
    description: e.description,
  }))

  // Backgrounds
  const bgImagePosts: any[] = bgImageData?.endpoints?.POST ?? []
  const bgVideoPosts: any[] = bgVideoData?.endpoints?.POST ?? []
  const backgroundTemplates: BackgroundTemplates = { image: '', videoPlane: '', videoUI: '' }
  if (bgImagePosts[0]) backgroundTemplates.image = bgImagePosts[0].command ?? ''
  for (const ep of bgVideoPosts) {
    const cmd: string = ep.command ?? ''
    const desc: string = (ep.description ?? '').toLowerCase()
    if (desc.includes('3d') || desc.includes('plane')) backgroundTemplates.videoPlane = cmd
    else if (desc.includes('ui') || desc.includes('overlay')) backgroundTemplates.videoUI = cmd
  }

  const loadingNotes = presetData?.notes ?? {}

  return {
    presets, spawnTemplates, catalog, lightingTemplates,
    lightPresets, lightAnimEffects, backgroundTemplates,
    proceduralRockCmds, loadingNotes,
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

/* ── Component ────────────────────────────────────────────────────── */

interface Props {
  onCommand: (cmd: string) => void
}

export default function SceneBuilder({ onCommand }: Props) {
  const [meta, setMeta] = useState<SceneMeta | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // Preset state
  const [activePreset, setActivePreset] = useState<string | null>(null)

  // Spawner state
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null)
  const [spawnedObjects, setSpawnedObjects] = useState<SpawnedObject[]>([])
  const [selectedObject, setSelectedObject] = useState<string | null>(null)
  const tagCounterRef = useRef(0)

  // Transform state for selected object
  const [posX, setPosX] = useState(0)
  const [posY, setPosY] = useState(0)
  const [posZ, setPosZ] = useState(0)
  const [rotX, setRotX] = useState(0)
  const [rotY, setRotY] = useState(0)
  const [rotZ, setRotZ] = useState(0)
  const [scaleX, setScaleX] = useState(1)
  const [scaleY, setScaleY] = useState(1)
  const [scaleZ, setScaleZ] = useState(1)

  // Lighting state
  const [dlIntensity, setDlIntensity] = useState(5.0)
  const [dlColor, setDlColor] = useState<[number, number, number]>([1, 1, 1])

  // Background state
  const [bgImageUrl, setBgImageUrl] = useState('')
  const [bgVideoUrl, setBgVideoUrl] = useState('')
  const [bgVideoMode, setBgVideoMode] = useState<'plane' | 'ui'>('plane')

  useEffect(() => {
    let cancelled = false
    async function load() {
      try {
        const [presetData, buildData, lightData, bgImageData, bgVideoData] = await Promise.all([
          fetchCommands('Scenes/Presets'),
          fetchCommands('Scenes/Build-Your-Own'),
          fetchCommands('Scenes/Lighting'),
          fetchCommands('Scenes/Background-Image').catch(() => ({})),
          fetchCommands('Scenes/Background-Live-Video').catch(() => ({})),
        ])
        if (cancelled) return
        setMeta(parseSceneMeta(presetData, buildData, lightData, bgImageData, bgVideoData))
      } catch (e) {
        if (!cancelled) setError((e as Error).message)
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => { cancelled = true }
  }, [])

  /** Derive prefix from a template */
  const templatePrefix = (template: string): string => {
    const idx = template.indexOf('{')
    return idx > 0 ? template.slice(0, idx) : ''
  }

  // Loading state for preset sequencing
  const [isLoadingPreset, setIsLoadingPreset] = useState(false)

  /** Load an environment preset */
  const loadPreset = useCallback((preset: ScenePreset) => {
    if (isLoadingPreset) return
    setActivePreset(preset.name)
    setSpawnedObjects([])
    setSelectedObject(null)

    // 1) Send SPWND to clear all objects
    onCommand('SPWND')

    // 2) Send DL_Int_0 to disable directional light
    if (meta?.lightingTemplates.intensity) {
      onCommand(meta.lightingTemplates.intensity.replace('{value}', '0'))
    }

    // If default or no commands, stop here
    if (!preset.commands || preset.commands.length === 0 || preset.name === 'Default') return

    // 3) Wait 500ms for clear, then send each SPWN command with 10ms delay
    setIsLoadingPreset(true)
    setTimeout(() => {
      let i = 0
      const sendNext = () => {
        if (i < preset.commands!.length) {
          onCommand(preset.commands![i])
          i++
          setTimeout(sendNext, 10)
        } else {
          setIsLoadingPreset(false)
        }
      }
      sendNext()
    }, 500)
  }, [meta, onCommand, isLoadingPreset])

  /** Spawn an object */
  const spawnObject = useCallback((category: string, object: string) => {
    if (!meta?.spawnTemplates.spawn) return
    const counter = ++tagCounterRef.current
    const tag = `obj${counter}`
    const type = `${category}.${object}`

    // Special defaults for certain objects
    let defRotZ = 0
    let defScale = 1
    if (type === 'Live.Plane') { defRotZ = 180; defScale = 0.8 }

    const cmd = meta.spawnTemplates.spawn
      .replace('{tag}', tag)
      .replace('{Category.Object}', type)
      .replace('{x}', '0').replace('{y}', '0').replace('{z}', '0')
      .replace('{rotX}', '0').replace('{rotY}', '0').replace('{rotZ}', String(defRotZ))
      .replace('{scaleX}', defScale.toFixed(1))
      .replace('{scaleY}', defScale.toFixed(1))
      .replace('{scaleZ}', defScale.toFixed(1))
    onCommand(cmd)

    const obj: SpawnedObject = {
      tag, type,
      x: 0, y: 0, z: 0,
      rotX: 0, rotY: 0, rotZ: defRotZ,
      scaleX: defScale, scaleY: defScale, scaleZ: defScale,
    }
    setSpawnedObjects(prev => [...prev, obj])
    setSelectedObject(tag)
    setPosX(0); setPosY(0); setPosZ(0)
    setRotX(0); setRotY(0); setRotZ(defRotZ)
    setScaleX(defScale); setScaleY(defScale); setScaleZ(defScale)
  }, [meta, onCommand])

  /** Move selected object */
  const moveObject = useCallback(() => {
    if (!meta?.spawnTemplates.move || !selectedObject) return
    const cmd = meta.spawnTemplates.move
      .replace('{tag}', selectedObject)
      .replace('{x}', posX.toFixed(1)).replace('{y}', posY.toFixed(1)).replace('{z}', posZ.toFixed(1))
      .replace('{rotX}', rotX.toFixed(1)).replace('{rotY}', rotY.toFixed(1)).replace('{rotZ}', rotZ.toFixed(1))
      .replace('{scaleX}', scaleX.toFixed(2)).replace('{scaleY}', scaleY.toFixed(2)).replace('{scaleZ}', scaleZ.toFixed(2))
    onCommand(cmd)

    setSpawnedObjects(prev => prev.map(o =>
      o.tag === selectedObject
        ? { ...o, x: posX, y: posY, z: posZ, rotX, rotY, rotZ, scaleX, scaleY, scaleZ }
        : o
    ))
  }, [meta, selectedObject, posX, posY, posZ, rotX, rotY, rotZ, scaleX, scaleY, scaleZ, onCommand])

  /** Delete a single object */
  const deleteObject = useCallback((tag: string) => {
    if (!meta?.spawnTemplates.deleteSingle) return
    const prefix = templatePrefix(meta.spawnTemplates.deleteSingle)
    onCommand(`${prefix}${tag}`)
    setSpawnedObjects(prev => prev.filter(o => o.tag !== tag))
    if (selectedObject === tag) setSelectedObject(null)
  }, [meta, selectedObject, onCommand])

  /** Delete all objects */
  const deleteAll = useCallback(() => {
    if (!meta?.spawnTemplates.deleteAll) return
    onCommand(meta.spawnTemplates.deleteAll)
    setSpawnedObjects([])
    setSelectedObject(null)
  }, [meta, onCommand])

  /** Select a spawned object and load its transform values */
  const selectSpawnedObject = (tag: string) => {
    const obj = spawnedObjects.find(o => o.tag === tag)
    if (!obj) return
    setSelectedObject(tag)
    setPosX(obj.x); setPosY(obj.y); setPosZ(obj.z)
    setRotX(obj.rotX); setRotY(obj.rotY); setRotZ(obj.rotZ)
    setScaleX(obj.scaleX); setScaleY(obj.scaleY); setScaleZ(obj.scaleZ)
  }

  /** Directional light intensity */
  const sendDlIntensity = (val: number) => {
    setDlIntensity(val)
    if (!meta?.lightingTemplates.intensity) return
    onCommand(meta.lightingTemplates.intensity.replace('{value}', val.toFixed(2)))
  }

  /** Directional light color */
  const sendDlColor = (hex: string) => {
    const m = hex.match(/^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i)
    if (!m || !meta?.lightingTemplates.color) return
    const r = parseInt(m[1], 16) / 255
    const g = parseInt(m[2], 16) / 255
    const b = parseInt(m[3], 16) / 255
    setDlColor([r, g, b])
    onCommand(meta.lightingTemplates.color
      .replace('{r}', r.toFixed(2)).replace('{g}', g.toFixed(2)).replace('{b}', b.toFixed(2)))
  }

  /** Apply a light preset to a selected LIGHT.Volume object */
  const applyLightPreset = (preset: LightPreset) => {
    const lightObj = spawnedObjects.find(o => o.tag === selectedObject && o.type.includes('LIGHT'))
    if (!lightObj || !meta) return
    if (meta.lightingTemplates.lightColor) {
      onCommand(meta.lightingTemplates.lightColor
        .replace('{tag}', lightObj.tag)
        .replace('{r}', preset.color.r.toFixed(2))
        .replace('{g}', preset.color.g.toFixed(2))
        .replace('{b}', preset.color.b.toFixed(2)))
    }
    if (meta.lightingTemplates.lightIntensity) {
      onCommand(meta.lightingTemplates.lightIntensity
        .replace('{tag}', lightObj.tag)
        .replace('{value}', preset.intensity.toFixed(1)))
    }
  }

  /** Send background image */
  const sendBgImage = () => {
    if (!meta?.backgroundTemplates.image || !bgImageUrl.trim()) return
    onCommand(meta.backgroundTemplates.image.replace('{url}', bgImageUrl.trim()))
  }

  /** Send background video */
  const sendBgVideo = () => {
    if (!bgVideoUrl.trim() || !meta) return
    const template = bgVideoMode === 'plane'
      ? meta.backgroundTemplates.videoPlane
      : meta.backgroundTemplates.videoUI
    if (!template) return
    onCommand(template.replace('{url}', bgVideoUrl.trim()))
  }

  const sortedCategories = meta ? Object.keys(meta.catalog).sort() : []

  if (loading) {
    return (
      <div className="container">
        <h2 className="container-title">Scenes</h2>
        <p>Loading...</p>
      </div>
    )
  }

  if (error) {
    return (
      <div className="container">
        <h2 className="container-title">Scenes</h2>
        <p style={{ color: '#f44' }}>Error: {error}</p>
      </div>
    )
  }

  return (
    <div className="container">
      <h2 className="container-title">Scenes</h2>

      {/* Environment Presets */}
      {meta && meta.presets.length > 0 && (
        <section>
          <h3>Environment Presets</h3>
          <p className="section-desc">Load a pre-built scene — clears existing objects first</p>
          <div className="controls">
            {meta.presets.map(p => (
              <button
                key={p.name}
                className={activePreset === p.name ? 'active' : ''}
                onClick={() => loadPreset(p)}
                title={`${p.description}${p.objectCount ? ` (${p.objectCount} objects)` : ''}`}
              >
                {p.name}
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Object Spawner */}
      <section>
        <h3>Spawn Objects</h3>
        <p className="section-desc">Browse the catalog and spawn 3D objects into the scene</p>

        {/* Category selector */}
        <Section title="Object Catalog" defaultOpen={false}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.3rem', marginBottom: '0.5rem' }}>
            {sortedCategories.map(cat => (
              <button
                key={cat}
                className={selectedCategory === cat ? 'active' : ''}
                onClick={() => setSelectedCategory(selectedCategory === cat ? null : cat)}
                style={{ fontSize: '0.7rem', padding: '0.25rem 0.5rem' }}
              >
                {cat} ({meta!.catalog[cat].length})
              </button>
            ))}
          </div>

          {/* Objects in selected category */}
          {selectedCategory && meta!.catalog[selectedCategory] && (
            <div style={{
              display: 'flex', flexWrap: 'wrap', gap: '0.3rem',
              padding: '0.5rem', background: '#1a1a2a', borderRadius: '4px',
              maxHeight: '12rem', overflowY: 'auto',
            }}>
              {meta!.catalog[selectedCategory].map(obj => (
                <button
                  key={obj}
                  onClick={() => spawnObject(selectedCategory!, obj)}
                  style={{ fontSize: '0.65rem', padding: '0.2rem 0.4rem' }}
                  title={`Spawn ${selectedCategory}.${obj}`}
                >
                  {obj}
                </button>
              ))}
            </div>
          )}
        </Section>

        {/* Spawned objects list */}
        {spawnedObjects.length > 0 && (
          <Section title={`Spawned Objects (${spawnedObjects.length})`} defaultOpen={true}>
            <div style={{ maxHeight: '10rem', overflowY: 'auto' }}>
              {spawnedObjects.map(obj => (
                <div key={obj.tag} style={{
                  display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                  padding: '0.2rem 0.4rem', fontSize: '0.7rem',
                  background: selectedObject === obj.tag ? '#2a2a4a' : 'transparent',
                  borderRadius: '3px', cursor: 'pointer',
                }}
                  onClick={() => selectSpawnedObject(obj.tag)}
                >
                  <span style={{ color: selectedObject === obj.tag ? '#8af' : '#aaa' }}>
                    {obj.tag}: {obj.type}
                  </span>
                  <button
                    onClick={e => { e.stopPropagation(); deleteObject(obj.tag) }}
                    style={{
                      background: 'none', border: 'none', color: '#f66',
                      cursor: 'pointer', fontSize: '0.7rem', padding: '0 0.3rem',
                    }}
                  >
                    x
                  </button>
                </div>
              ))}
            </div>
            <button
              onClick={deleteAll}
              style={{
                marginTop: '0.3rem', padding: '0.3rem 0.6rem', background: '#3a1a1a',
                border: '1px solid #a44', borderRadius: '4px', color: '#f88',
                fontSize: '0.7rem', cursor: 'pointer',
              }}
            >
              Delete All Objects
            </button>
          </Section>
        )}

        {/* Transform controls for selected object */}
        {selectedObject && (
          <Section title={`Transform: ${selectedObject}`} defaultOpen={true}>
            <div className="sliders">
              {/* Position */}
              {[
                { label: 'Position X', val: posX, set: setPosX, min: -5000, max: 5000 },
                { label: 'Position Y', val: posY, set: setPosY, min: -5000, max: 5000 },
                { label: 'Position Z', val: posZ, set: setPosZ, min: -5000, max: 5000 },
                { label: 'Rotation X', val: rotX, set: setRotX, min: -180, max: 180 },
                { label: 'Rotation Y', val: rotY, set: setRotY, min: -180, max: 180 },
                { label: 'Rotation Z', val: rotZ, set: setRotZ, min: -180, max: 180 },
                { label: 'Scale X', val: scaleX, set: setScaleX, min: 0.01, max: 10 },
                { label: 'Scale Y', val: scaleY, set: setScaleY, min: 0.01, max: 10 },
                { label: 'Scale Z', val: scaleZ, set: setScaleZ, min: 0.01, max: 10 },
              ].map(({ label, val, set, min, max }) => (
                <label key={label} className="slider-row">
                  <span className="slider-label" style={{ width: '6rem', fontSize: '0.7rem' }}>{label}</span>
                  <input
                    type="range"
                    min={0} max={1000}
                    value={Math.round(((val - min) / (max - min)) * 1000)}
                    onChange={e => set(min + (Number(e.target.value) / 1000) * (max - min))}
                  />
                  <span className="slider-value">{val.toFixed(1)}</span>
                </label>
              ))}
            </div>
            <button
              onClick={moveObject}
              style={{
                marginTop: '0.3rem', padding: '0.4rem 0.8rem', background: '#2a3a5a',
                border: '1px solid #55a', borderRadius: '4px', color: '#aaf',
                fontSize: '0.75rem', cursor: 'pointer',
              }}
            >
              Apply Transform
            </button>
          </Section>
        )}
      </section>

      {/* Directional Lighting */}
      <section>
        <h3>Directional Light</h3>
        <p className="section-desc">Global sun/environment light</p>
        <div className="sliders">
          <label className="slider-row">
            <span className="slider-label" style={{ width: '6rem', fontSize: '0.7rem' }}>Intensity</span>
            <input type="range" min={0} max={1000}
              value={Math.round((dlIntensity / 10) * 1000)}
              onChange={e => sendDlIntensity((Number(e.target.value) / 1000) * 10)} />
            <span className="slider-value">{dlIntensity.toFixed(2)}</span>
          </label>
          <label className="slider-row">
            <span className="slider-label" style={{ width: '6rem', fontSize: '0.7rem' }}>Color</span>
            <input type="color"
              value={'#' +
                Math.round(dlColor[0] * 255).toString(16).padStart(2, '0') +
                Math.round(dlColor[1] * 255).toString(16).padStart(2, '0') +
                Math.round(dlColor[2] * 255).toString(16).padStart(2, '0')}
              onChange={e => sendDlColor(e.target.value)}
              style={{ width: '2.5rem', height: '1.5rem', border: 'none', background: 'none', cursor: 'pointer' }} />
          </label>
        </div>
      </section>

      {/* Light Volume Presets */}
      {meta && meta.lightPresets.length > 0 && (
        <Section title="Light Volume Presets">
          <p style={{ fontSize: '0.7rem', color: '#666', marginBottom: '0.4rem' }}>
            Select a spawned LIGHT.Volume, then apply a preset
          </p>
          <div className="controls">
            {meta.lightPresets.map(p => (
              <button
                key={p.name}
                onClick={() => applyLightPreset(p)}
                disabled={!spawnedObjects.find(o => o.tag === selectedObject && o.type.includes('LIGHT'))}
                title={`R:${p.color.r} G:${p.color.g} B:${p.color.b} Int:${p.intensity}`}
                style={{
                  borderLeft: `3px solid rgb(${Math.round(p.color.r * 255)},${Math.round(p.color.g * 255)},${Math.round(p.color.b * 255)})`,
                }}
              >
                {p.name}
              </button>
            ))}
          </div>
        </Section>
      )}

      {/* Backgrounds */}
      <Section title="Background Image">
        <p className="section-desc">Set an image on a spawned Live.Plane</p>
        <div style={{ display: 'flex', gap: '0.4rem' }}>
          <input
            type="text" value={bgImageUrl}
            onChange={e => setBgImageUrl(e.target.value)}
            placeholder="Image URL"
            style={{
              flex: 1, padding: '0.4rem', background: '#1a1a2a',
              border: '1px solid #333', borderRadius: '4px', color: '#ccc', fontSize: '0.75rem',
            }}
          />
          <button
            onClick={sendBgImage}
            disabled={!bgImageUrl.trim()}
            style={{
              padding: '0.4rem 0.6rem', background: bgImageUrl.trim() ? '#47a' : '#333',
              border: '1px solid #47a', borderRadius: '4px', color: '#fff',
              fontSize: '0.75rem', cursor: bgImageUrl.trim() ? 'pointer' : 'not-allowed',
            }}
          >
            Set
          </button>
        </div>
      </Section>

      <Section title="Background Live Video">
        <p className="section-desc">Stream HLS video to a Live.Plane or UI overlay</p>
        <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '0.4rem' }}>
          <button
            className={bgVideoMode === 'plane' ? 'active' : ''}
            onClick={() => setBgVideoMode('plane')}
            style={{ fontSize: '0.7rem', padding: '0.2rem 0.5rem' }}
          >
            3D Plane
          </button>
          <button
            className={bgVideoMode === 'ui' ? 'active' : ''}
            onClick={() => setBgVideoMode('ui')}
            style={{ fontSize: '0.7rem', padding: '0.2rem 0.5rem' }}
          >
            UI Overlay
          </button>
        </div>
        <div style={{ display: 'flex', gap: '0.4rem' }}>
          <input
            type="text" value={bgVideoUrl}
            onChange={e => setBgVideoUrl(e.target.value)}
            placeholder=".m3u8 stream URL"
            style={{
              flex: 1, padding: '0.4rem', background: '#1a1a2a',
              border: '1px solid #333', borderRadius: '4px', color: '#ccc', fontSize: '0.75rem',
            }}
          />
          <button
            onClick={sendBgVideo}
            disabled={!bgVideoUrl.trim()}
            style={{
              padding: '0.4rem 0.6rem', background: bgVideoUrl.trim() ? '#47a' : '#333',
              border: '1px solid #47a', borderRadius: '4px', color: '#fff',
              fontSize: '0.75rem', cursor: bgVideoUrl.trim() ? 'pointer' : 'not-allowed',
            }}
          >
            Stream
          </button>
        </div>
      </Section>

      {/* Procedural Rock */}
      {meta && meta.proceduralRockCmds.length > 0 && (
        <Section title="Procedural Rock Configuration">
          <p style={{ fontSize: '0.7rem', color: '#666', marginBottom: '0.4rem' }}>
            After spawning a Procedural.Rock, configure its mesh and foliage layers
          </p>
          {meta.proceduralRockCmds.filter(c => c.options).map(c => {
            const label = c.description
            return (
              <div key={c.command} style={{ marginBottom: '0.5rem' }}>
                <p style={{ fontSize: '0.7rem', color: '#888', marginBottom: '0.2rem' }}>{label}</p>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.2rem' }}>
                  {c.options!.map(opt => {
                    const rockObj = spawnedObjects.find(o => o.tag === selectedObject && o.type.includes('Procedural'))
                    return (
                      <button
                        key={opt}
                        disabled={!rockObj}
                        onClick={() => {
                          if (!rockObj) return
                          const prefix = templatePrefix(c.command)
                          onCommand(`${prefix}${rockObj.tag}_${opt}`)
                        }}
                        style={{ fontSize: '0.6rem', padding: '0.15rem 0.35rem' }}
                      >
                        {opt}
                      </button>
                    )
                  })}
                </div>
              </div>
            )
          })}
        </Section>
      )}
    </div>
  )
}
