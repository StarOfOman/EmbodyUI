import { useEffect, useState, useCallback } from 'react'
import { fetchCommands } from '../lib/api'
import SkinCustomization from './SkinCustomization'
import EyesCustomization from './EyesCustomization'
import MakeupCustomization from './MakeupCustomization'
import HairCustomization from './HairCustomization'
import ClothingCustomization from './ClothingCustomization'

/* ── Types ────────────────────────────────────────────────────────── */

interface CharacterPreset {
  id: string
  name: string
  bodyCommand: string
  hairstyle: string
  outfit: { torso: string; legs: string; feet: string }
}

interface CharacterDefaults {
  name: string
  skin: { toneValue: number }
  eyes: Record<string, number>
  makeup: {
    floats: Record<string, number>
    colors: Record<string, number[]>
  }
  hair: {
    style: string
    colorChannels: number[]
    floats: Record<string, number>
    dyes: Record<string, number[]>
  }
  outfit: Record<string, string>
  hairstyle: string
}

/* ── Parse ────────────────────────────────────────────────────────── */

function parsePresets(data: any): CharacterPreset[] {
  const posts: any[] = data?.endpoints?.POST ?? []

  let bodyEndpoint: any = null
  let hairEndpoint: any = null
  let torsoEndpoint: any = null
  let legsEndpoint: any = null
  let feetEndpoint: any = null

  for (const ep of posts) {
    const cmd: string = ep.command ?? ''
    const desc: string = (ep.description ?? '').toLowerCase()
    if (cmd.includes('{presetId}')) bodyEndpoint = ep
    else if (desc.includes('hairstyle') || cmd.includes('{style}')) hairEndpoint = ep
    else if (desc.includes('torso')) torsoEndpoint = ep
    else if (desc.includes('legs')) legsEndpoint = ep
    else if (desc.includes('feet') || desc.includes('footwear')) feetEndpoint = ep
  }

  if (!bodyEndpoint) return []

  const bodyVariants = Object.entries(bodyEndpoint.variants ?? bodyEndpoint.presets ?? {})

  const presets: CharacterPreset[] = bodyVariants.map(([bodyCmd, desc]) => {
    const name = (desc as string).split(' ')[0]
    const nameLower = name.toLowerCase()

    const findVariant = (endpoint: any): string => {
      if (!endpoint) return ''
      const variants = endpoint.variants ?? {}
      for (const [cmd] of Object.entries(variants)) {
        if (cmd.toLowerCase().includes(`_${nameLower}.`)) return cmd
      }
      return ''
    }

    return {
      id: nameLower,
      name,
      bodyCommand: bodyCmd,
      hairstyle: findVariant(hairEndpoint),
      outfit: {
        torso: findVariant(torsoEndpoint),
        legs: findVariant(legsEndpoint),
        feet: findVariant(feetEndpoint),
      },
    }
  })

  return presets
}

/* ── Parse helper data needed for sending defaults ────────────────── */

interface CommandTemplates {
  eyeTemplate: string
  mkFloatTemplate: string
  mkColorTemplate: string
  hairStyleTemplate: string
  hairColorChannelKeys: string[]
  hairFloatTemplate: string
  hairDyeTemplate: string
  equipTemplate: string
  skinCommand: string
}

function parseTemplates(
  eyeData: any, mkData: any, hairData: any, clothData: any, skinData: any,
): CommandTemplates {
  const tpl: CommandTemplates = {
    eyeTemplate: '', mkFloatTemplate: '', mkColorTemplate: '',
    hairStyleTemplate: '', hairColorChannelKeys: [], hairFloatTemplate: '',
    hairDyeTemplate: '', equipTemplate: '', skinCommand: '',
  }

  // Eye template
  const eyePosts: any[] = eyeData?.endpoints?.POST ?? []
  if (eyePosts[0]) tpl.eyeTemplate = eyePosts[0].command ?? ''

  // Makeup templates
  for (const ep of (mkData?.endpoints?.POST ?? [])) {
    const cmd: string = ep.command ?? ''
    if (cmd.includes('{param}_{value}') && !cmd.includes('{r}')) tpl.mkFloatTemplate = cmd
    else if (cmd.includes('{r}_{g}_{b}')) tpl.mkColorTemplate = cmd
  }

  // Hair templates
  for (const ep of (hairData?.endpoints?.POST ?? [])) {
    const cmd: string = ep.command ?? ''
    if (cmd.includes('{Character}') && cmd.includes('{Style}')) tpl.hairStyleTemplate = cmd
    else if (cmd.includes('{value}') && cmd.includes('/')) {
      tpl.hairColorChannelKeys = Object.keys(ep.variants ?? {})
    } else if (cmd.includes('{param}_{value}') && !cmd.includes('{r}')) tpl.hairFloatTemplate = cmd
    else if (cmd.includes('{r}_{g}_{b}')) tpl.hairDyeTemplate = cmd
  }

  // Clothing equip template
  for (const ep of (clothData?.endpoints?.POST ?? [])) {
    const cmd: string = ep.command ?? ''
    if (cmd.includes('{clothingValue}')) {
      const idx = cmd.indexOf('{')
      tpl.equipTemplate = idx > 0 ? cmd.slice(0, idx) : ''
    }
  }

  // Skin command
  for (const ep of (skinData?.endpoints?.POST ?? [])) {
    const cmd: string = ep.command ?? ''
    if (cmd.includes('{floatValue}')) tpl.skinCommand = cmd
  }

  return tpl
}

/* ── Component ────────────────────────────────────────────────────── */

interface Props {
  onCommand: (cmd: string) => void
}

export default function MetaHumanPresets({ onCommand }: Props) {
  const [presets, setPresets] = useState<CharacterPreset[]>([])
  const [defaults, setDefaults] = useState<Record<string, CharacterDefaults>>({})
  const [templates, setTemplates] = useState<CommandTemplates | null>(null)
  const [active, setActive] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    async function load() {
      try {
        const [presetData, defaultsData, eyeData, mkData, hairData, clothData, skinData] = await Promise.all([
          fetchCommands('Customization/MetaHuman Presets'),
          fetchCommands('Customization/Character-Defaults').catch(() => ({})),
          fetchCommands('Customization/Eyes').catch(() => ({})),
          fetchCommands('Customization/Makeup').catch(() => ({})),
          fetchCommands('Customization/Hair').catch(() => ({})),
          fetchCommands('Customization/Clothing').catch(() => ({})),
          fetchCommands('Customization/Skin').catch(() => ({})),
        ])
        if (cancelled) return
        setPresets(parsePresets(presetData))
        setDefaults((defaultsData as any)?.defaults ?? {})
        setTemplates(parseTemplates(eyeData, mkData, hairData, clothData, skinData))
      } catch (e) {
        if (!cancelled) setError((e as Error).message)
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => { cancelled = true }
  }, [])

  const selectPreset = (preset: CharacterPreset) => {
    setActive(preset.id)
    onCommand(preset.bodyCommand)
    if (preset.hairstyle) onCommand(preset.hairstyle)
    if (preset.outfit.torso) onCommand(preset.outfit.torso)
    if (preset.outfit.legs) onCommand(preset.outfit.legs)
    if (preset.outfit.feet) onCommand(preset.outfit.feet)
  }

  const resetToDefaults = useCallback((characterId: string) => {
    const charDefaults = defaults[characterId]
    if (!charDefaults || !templates) return

    const charCap = characterId.charAt(0).toUpperCase() + characterId.slice(1).toLowerCase()

    // Skin tone
    if (templates.skinCommand && charDefaults.skin?.toneValue != null) {
      onCommand(templates.skinCommand.replace('{floatValue}', charDefaults.skin.toneValue.toFixed(2)))
    }

    // Eyes — send each param as {param}_{value}
    for (const [param, value] of Object.entries(charDefaults.eyes)) {
      onCommand(`${param}_${value.toFixed(2)}`)
    }

    // Makeup floats
    for (const [param, value] of Object.entries(charDefaults.makeup.floats)) {
      onCommand(`${param}_${value.toFixed(2)}`)
    }

    // Makeup colors
    for (const [param, rgb] of Object.entries(charDefaults.makeup.colors)) {
      onCommand(`${param}_${rgb[0].toFixed(2)}_${rgb[1].toFixed(2)}_${rgb[2].toFixed(2)}`)
    }

    // Hair style
    if (charDefaults.hairstyle && templates.hairStyleTemplate) {
      onCommand(
        templates.hairStyleTemplate
          .replace('{Character}', charCap)
          .replace('{Style}', charDefaults.hairstyle)
      )
    }

    // Hair color channels (dot separator)
    if (charDefaults.hair.colorChannels && templates.hairColorChannelKeys.length >= 3) {
      for (let i = 0; i < 3; i++) {
        onCommand(`${templates.hairColorChannelKeys[i]}.${charDefaults.hair.colorChannels[i].toFixed(2)}`)
      }
    }

    // Hair floats
    for (const [param, value] of Object.entries(charDefaults.hair.floats)) {
      onCommand(`${param}_${value.toFixed(2)}`)
    }

    // Hair dyes
    for (const [param, rgb] of Object.entries(charDefaults.hair.dyes)) {
      onCommand(`${param}_${rgb[0].toFixed(2)}_${rgb[1].toFixed(2)}_${rgb[2].toFixed(2)}`)
    }

    // Outfit
    if (templates.equipTemplate) {
      for (const [, value] of Object.entries(charDefaults.outfit)) {
        if (value) onCommand(`${templates.equipTemplate}${value}`)
      }
    }
  }, [defaults, templates, onCommand])

  if (loading) {
    return (
      <div className="container">
        <h2 className="container-title">Customization</h2>
        <p>Loading...</p>
      </div>
    )
  }

  if (error) {
    return (
      <div className="container">
        <h2 className="container-title">Customization</h2>
        <p style={{ color: '#f44' }}>Error: {error}</p>
      </div>
    )
  }

  return (
    <div className="container">
      <h2 className="container-title">Customization</h2>

      <section>
        <h3>MetaHuman Presets</h3>
        <p className="section-desc">Select a character — sends body, hair, and outfit</p>
        <p className="section-note">Modular clothing must be set alongside the MetaHuman preset. Each character swap requires the desired clothing to be sent with the body, as outfits are not preserved between preset changes.</p>
        <div className="controls">
          {presets.map(p => (
            <button
              key={p.id}
              className={active === p.id ? 'active' : ''}
              onClick={() => selectPreset(p)}
              title={`Switch to ${p.name}`}
            >
              {p.name}
            </button>
          ))}
        </div>

        {/* Reset to Defaults button */}
        {active && defaults[active] && (
          <div style={{ marginTop: '0.5rem' }}>
            <button
              onClick={() => resetToDefaults(active)}
              style={{
                padding: '0.4rem 0.8rem', background: '#2a2a3a',
                border: '1px solid #55a', borderRadius: '4px', color: '#99c',
                fontSize: '0.75rem', cursor: 'pointer',
              }}
              title={`Reset all customization to ${defaults[active].name} factory defaults`}
            >
              Reset {defaults[active].name} to Defaults
            </button>
          </div>
        )}
      </section>

      <SkinCustomization onCommand={onCommand} activeCharacter={active} />
      <EyesCustomization onCommand={onCommand} />
      <MakeupCustomization onCommand={onCommand} />
      <HairCustomization onCommand={onCommand} activeCharacter={active} />
      <ClothingCustomization onCommand={onCommand} activeCharacter={active} />
    </div>
  )
}
