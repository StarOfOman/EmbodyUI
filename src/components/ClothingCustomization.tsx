import { useEffect, useState } from 'react'
import { fetchCommands, fetchTextures, CharacterTextures, TextureEntry } from '../lib/api'

/* ── Types ────────────────────────────────────────────────────────── */

interface ClothingSlot {
  name: string
  description: string
  items: string[] | Record<string, string[]>
}

interface SkinType {
  category: string
  textures: string[]
}

interface ClothingPreset {
  id: string
  name: string
  description: string
  availability: string
  commands: Record<string, string>
  skin?: string
}

interface ClothingMeta {
  equipTemplate: string
  skinTemplate: string
  customTemplate: string
  slots: Record<string, ClothingSlot>
  autoPairing: Record<string, string>
  skinTypes: Record<string, SkinType>
  presets: ClothingPreset[]
}

/* ── Parse ────────────────────────────────────────────────────────── */

function parseClothingMeta(clothData: any, presetData: any): ClothingMeta {
  const posts: any[] = clothData?.endpoints?.POST ?? []
  let equipTemplate = ''
  let skinTemplate = ''
  let customTemplate = ''
  let slots: Record<string, ClothingSlot> = {}
  let autoPairing: Record<string, string> = {}
  let skinTypes: Record<string, SkinType> = {}

  for (const ep of posts) {
    const cmd: string = ep.command ?? ''
    if (cmd.includes('{clothingValue}')) {
      equipTemplate = cmd
      slots = ep.slots ?? {}
      const rules = ep.autoPairing?.rules ?? {}
      autoPairing = rules
    } else if (cmd.includes('{category}') && cmd.includes('{texture}')) {
      skinTemplate = cmd
      skinTypes = ep.supportedTypes ?? {}
    } else if (cmd.includes('{objectType}') && cmd.includes('{url}')) {
      customTemplate = cmd
    }
  }

  const rawPresets = presetData?.presets ?? {}
  const presets: ClothingPreset[] = Object.entries(rawPresets).map(([id, p]: [string, any]) => ({
    id, name: p.name, description: p.description,
    availability: p.availability ?? 'All characters',
    commands: p.commands ?? {},
    skin: p.skin,
  }))

  return { equipTemplate, skinTemplate, customTemplate, slots, autoPairing, skinTypes, presets }
}

/* ── Helpers ────────────────────────────────────────────────────────── */

/** Derive the prefix from a command template (everything before the first {placeholder}) */
function templatePrefix(template: string): string {
  const idx = template.indexOf('{')
  return idx > 0 ? template.slice(0, idx) : ''
}

/** Get all clothing items for a slot, filtered by character */
function getSlotItems(slot: ClothingSlot, char: string): { value: string; label: string }[] {
  if (Array.isArray(slot.items)) {
    // Simple string array (head, back slots)
    return slot.items.map(item => ({ value: item, label: cleanLabel(item) }))
  }

  // Object: type → array of character-specific values
  const items: { value: string; label: string }[] = []
  for (const [type, variants] of Object.entries(slot.items)) {
    // Find variant matching this character, or the first one
    const match = (variants as string[]).find(v => v.includes(`_${char}.`))
    if (match) {
      items.push({ value: match, label: cleanLabel(type) })
    } else if (type === 'None') {
      // "None" items are universal
      items.push({ value: (variants as string[])[0], label: 'None' })
    }
  }
  return items
}

function cleanLabel(s: string): string {
  return s
    .replace(/^(Tops_|Bottoms_|Shoes_|Headwear_|Magic_)/, '')
    .replace(/^[A-Za-z]+\./, '') // strip Character. prefix
    .replace(/([a-z])([A-Z])/g, '$1 $2')
}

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

export default function ClothingCustomization({ onCommand, activeCharacter }: Props) {
  const [meta, setMeta] = useState<ClothingMeta>({
    equipTemplate: '', skinTemplate: '', customTemplate: '',
    slots: {}, autoPairing: {}, skinTypes: {}, presets: [],
  })
  const [outfit, setOutfit] = useState<Record<string, string>>({})
  const [activeSkins, setActiveSkins] = useState<Record<string, string>>({})
  const [activePreset, setActivePreset] = useState<string | null>(null)
  const [clothingTextures, setClothingTextures] = useState<TextureEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // Use Sarah instead of Mai
  const rawChar = (activeCharacter ?? 'lucy').replace(/^mai$/i, 'Sarah')
  const char = rawChar.charAt(0).toUpperCase() + rawChar.slice(1).toLowerCase()

  // Derive prefixes from templates at render time
  const equipPrefix = templatePrefix(meta.equipTemplate)
  const skinPrefix = templatePrefix(meta.skinTemplate)
  const customPrefix = templatePrefix(meta.customTemplate)

  useEffect(() => {
    let cancelled = false
    async function load() {
      try {
        const [clothData, presetData, textureData] = await Promise.all([
          fetchCommands('Customization/Clothing'),
          fetchCommands('Customization/Clothing/Clothing-Presets').catch(() => ({})),
          fetchTextures().catch(() => ({} as Record<string, CharacterTextures>)),
        ])
        if (cancelled) return
        setMeta(parseClothingMeta(clothData, presetData))

        // Collect clothing textures from the "clothing" key in textures
        const clothingKey = Object.keys(textureData).find(k => k.toLowerCase() === 'clothing')
        if (clothingKey) {
          setClothingTextures(textureData[clothingKey]?.presets ?? [])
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

  /** Equip a clothing item using the template prefix */
  const equip = (value: string) => {
    onCommand(`${equipPrefix}${value}`)
  }

  const selectSlotItem = (slotName: string, value: string) => {
    setOutfit(prev => ({ ...prev, [slotName]: value }))
    equip(value)

    // Auto-pair legs when torso changes
    if (slotName === 'torso') {
      const type = value.split('.').pop() ?? ''
      const rule = meta.autoPairing[type]
      if (rule) {
        let legsCmd = ''
        if (rule.includes('Bottoms_None')) legsCmd = 'Bottoms_None'
        else if (rule.includes('Skirt')) legsCmd = `Bottoms_${char}.Skirt`
        else if (rule.includes('CargoPant')) legsCmd = `Bottoms_${char}.CargoPant`
        else if (rule.includes('Shorts')) legsCmd = `Bottoms_${char}.Shorts`

        if (legsCmd) {
          setOutfit(prev => ({ ...prev, legs: legsCmd }))
          equip(legsCmd)
        }
      }
    }
  }

  /** Apply a parametric skin using the skin template prefix */
  const applySkin = (clothingType: string, texture: string) => {
    const skinDef = meta.skinTypes[clothingType]
    if (!skinDef) return
    const cmd = `${skinPrefix}${skinDef.category}_${clothingType}.${texture}`
    onCommand(cmd)
    setActiveSkins(prev => ({ ...prev, [clothingType]: texture }))
  }

  /** Apply custom texture URL using the custom template prefix */
  const applyCustomTexture = (url: string, objectType: string) => {
    const cmd = `${customPrefix}${objectType}_${url}`
    onCommand(cmd)
    onCommand(cmd)
  }

  const applyPreset = (preset: ClothingPreset) => {
    setActivePreset(preset.id)
    const newOutfit: Record<string, string> = {}
    for (const [slot, cmd] of Object.entries(preset.commands)) {
      const resolved = cmd.replace('{Char}', char)
      // Strip the equip prefix to get just the clothing value
      const clothValue = resolved.startsWith(equipPrefix)
        ? resolved.slice(equipPrefix.length)
        : resolved
      // Strip the slot prefix from the key
      const slotName = slot.startsWith(equipPrefix)
        ? slot.slice(equipPrefix.length)
        : slot
      newOutfit[slotName] = clothValue
      onCommand(resolved)
    }
    setOutfit(newOutfit)

    // Apply preset skin if defined
    if (preset.skin) {
      onCommand(preset.skin)
    }
  }

  // Get what clothing type is currently equipped in a slot
  const getCurrentClothingType = (slotName: string): string | null => {
    const val = outfit[slotName]
    if (!val) return null
    return val.split('.').pop() ?? null
  }

  if (loading) return null
  if (error) return <p style={{ color: '#f44' }}>Clothing error: {error}</p>

  const torsoType = getCurrentClothingType('torso')
  const legsType = getCurrentClothingType('legs')

  return (
    <section>
      <h3>Clothing</h3>
      <p className="section-desc">Outfit, texture skins, and custom materials for {char}</p>
      <p className="section-note">
        Clothing items are character-specific. When you select a top, matching bottoms are auto-paired.
        You can also apply custom textures from the bucket or use the in-game parametric skins.
      </p>

      {/* Presets */}
      {meta.presets.length > 0 && (
        <div style={{ marginBottom: '0.75rem' }}>
          <p style={{ fontSize: '0.75rem', color: '#666', marginBottom: '0.4rem' }}>Outfit Presets</p>
          <div className="controls">
            {meta.presets.map(p => (
              <button
                key={p.id}
                className={activePreset === p.id ? 'active' : ''}
                onClick={() => applyPreset(p)}
                title={`${p.description} (${p.availability})`}
              >
                {p.name}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Slot selectors */}
      {Object.entries(meta.slots).map(([slotName, slot]) => {
        const items = getSlotItems(slot, char)
        if (items.length === 0) return null
        return (
          <div key={slotName} style={{ marginBottom: '0.75rem' }}>
            <p style={{ fontSize: '0.75rem', color: '#888', fontWeight: 600, marginBottom: '0.3rem' }}>
              {slot.description}
            </p>
            <div className="controls">
              {items.map(item => (
                <button
                  key={item.value}
                  className={outfit[slotName] === item.value ? 'active' : ''}
                  onClick={() => selectSlotItem(slotName, item.value)}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        )
      })}

      {/* In-game parametric skins */}
      {torsoType && meta.skinTypes[torsoType] && (
        <div style={{ marginBottom: '0.75rem' }}>
          <p style={{ fontSize: '0.75rem', color: '#888', fontWeight: 600, marginBottom: '0.3rem' }}>
            {torsoType} Skins
          </p>
          <div className="controls" style={{ maxHeight: '6rem', overflowY: 'auto' }}>
            {meta.skinTypes[torsoType].textures.map(tex => (
              <button
                key={tex}
                className={activeSkins[torsoType] === tex ? 'active' : ''}
                onClick={() => applySkin(torsoType, tex)}
              >
                {tex.replace(/([a-z])([A-Z])/g, '$1 $2')}
              </button>
            ))}
          </div>
        </div>
      )}

      {legsType && meta.skinTypes[legsType] && (
        <div style={{ marginBottom: '0.75rem' }}>
          <p style={{ fontSize: '0.75rem', color: '#888', fontWeight: 600, marginBottom: '0.3rem' }}>
            {legsType} Skins
          </p>
          <div className="controls" style={{ maxHeight: '6rem', overflowY: 'auto' }}>
            {meta.skinTypes[legsType].textures.map(tex => (
              <button
                key={tex}
                className={activeSkins[legsType] === tex ? 'active' : ''}
                onClick={() => applySkin(legsType, tex)}
              >
                {tex.replace(/([a-z])([A-Z])/g, '$1 $2')}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Custom textures from bucket */}
      {clothingTextures.length > 0 && (
        <div style={{ marginBottom: '0.75rem' }}>
          <p style={{ fontSize: '0.75rem', color: '#888', fontWeight: 600, marginBottom: '0.3rem' }}>
            Custom Textures (from bucket)
          </p>
          <p className="section-note">
            Upload custom UV map textures to the clothing bucket. These replace the base color texture on supported items.
          </p>
          <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
            {clothingTextures.map(tex => (
              <TextureCard
                key={tex.path}
                entry={tex}
                label="Apply to Legs"
                onClick={() => applyCustomTexture(tex.signedUrl, 'Legs')}
              />
            ))}
          </div>
        </div>
      )}
    </section>
  )
}
