import { useEffect, useState } from 'react'
import { fetchCommands } from '../lib/api'

/* ── Types ────────────────────────────────────────────────────────── */

interface AnimItem {
  id: string
  label: string
}

interface AnimGroup {
  name: string
  description: string
  items: AnimItem[]
}

interface AnimMeta {
  groups: AnimGroup[]
}

/* ── Parse ────────────────────────────────────────────────────────── */

function parseAnimMeta(data: any): AnimMeta {
  const anims = data?.animations ?? {}
  const groups: AnimGroup[] = []

  for (const [key, group] of Object.entries(anims) as [string, any][]) {
    const items: AnimItem[] = (group.items ?? []).map((item: any) => ({
      id: item.id ?? '',
      label: item.label ?? item.id ?? '',
    }))
    if (items.length > 0) {
      groups.push({
        name: key.charAt(0).toUpperCase() + key.slice(1),
        description: group.description ?? '',
        items,
      })
    }
  }

  return { groups }
}

/* ── Component ────────────────────────────────────────────────────── */

interface Props {
  onCommand: (cmd: string) => void
}

export default function AnimationControl({ onCommand }: Props) {
  const [meta, setMeta] = useState<AnimMeta | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [activeAnim, setActiveAnim] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    async function load() {
      try {
        const data = await fetchCommands('Customization/Animations')
        if (cancelled) return
        setMeta(parseAnimMeta(data))
      } catch (e) {
        if (!cancelled) setError((e as Error).message)
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => { cancelled = true }
  }, [])

  const playAnimation = (id: string) => {
    setActiveAnim(id)
    onCommand(id)
  }

  if (loading) {
    return (
      <div className="container">
        <h2 className="container-title">Animations</h2>
        <p>Loading...</p>
      </div>
    )
  }

  if (error || !meta) {
    return (
      <div className="container">
        <h2 className="container-title">Animations</h2>
        <p style={{ color: '#f44' }}>Error: {error ?? 'No data'}</p>
      </div>
    )
  }

  return (
    <div className="container">
      <h2 className="container-title">Animations</h2>

      {meta.groups.map(group => (
        <section key={group.name}>
          <h3>{group.name} Animations</h3>
          <p className="section-desc">{group.description}</p>
          <div className="controls">
            {group.items.map(item => (
              <button
                key={item.id}
                className={activeAnim === item.id ? 'active' : ''}
                onClick={() => playAnimation(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
        </section>
      ))}
    </div>
  )
}
