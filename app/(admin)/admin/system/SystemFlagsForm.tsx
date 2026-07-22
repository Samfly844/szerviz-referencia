'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'

interface FlagMeta {
  key: string
  type: 'bool' | 'string'
  label: string
  description: string
}

interface Props {
  flags: FlagMeta[]
  values: Record<string, string>
}

export default function SystemFlagsForm({ flags, values }: Props) {
  const router = useRouter()
  const [state, setState] = useState<Record<string, string>>(values)
  const [savingKey, setSavingKey] = useState<string | null>(null)
  const [message, setMessage] = useState<{ key: string; type: 'success' | 'error'; text: string } | null>(null)

  async function save(key: string, value: string) {
    setSavingKey(key)
    setMessage(null)
    try {
      const res = await fetch('/api/admin/system-flags', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ key, value }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setMessage({ key, type: 'error', text: data?.error || 'Hiba történt' })
        return
      }
      setMessage({ key, type: 'success', text: 'Mentve.' })
      setTimeout(() => setMessage(null), 2000)
      router.refresh()
    } catch {
      setMessage({ key, type: 'error', text: 'Hálózati hiba' })
    } finally {
      setSavingKey(null)
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      {flags.map(f => (
        <div key={f.key} style={{ borderBottom: '1px solid var(--border)', paddingBottom: '1.25rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
            <div>
              <div style={{ fontWeight: 600, fontSize: '0.95rem' }}>{f.label}</div>
              <code style={{ fontSize: '0.7rem', color: 'var(--text2)' }}>{f.key}</code>
            </div>
            {message?.key === f.key && (
              <span
                style={{
                  fontSize: '0.75rem',
                  fontWeight: 600,
                  color: message.type === 'success' ? '#22c55e' : '#ef4444',
                }}
              >
                {message.text}
              </span>
            )}
          </div>
          <p style={{ color: 'var(--text2)', fontSize: '0.8rem', margin: '0 0 0.75rem' }}>{f.description}</p>

          {f.type === 'bool' ? (
            <label
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 10,
                cursor: 'pointer',
                userSelect: 'none',
              }}
            >
              <input
                type="checkbox"
                checked={state[f.key] === '1'}
                onChange={e => {
                  const newVal = e.target.checked ? '1' : ''
                  const action = newVal === '1' ? 'BEKAPCSOLOD' : 'KIKAPCSOLOD'
                  if (
                    !confirm(
                      `Biztosan ${action} a(z) "${f.label}" beállítást?\n\n` +
                      `Kulcs: ${f.key}\n` +
                      `${f.description}\n\n` +
                      `A változás azonnal érvénybe lép a teljes rendszerben.`,
                    )
                  ) {
                    // checkbox kattintásnál a state-et nem módosítottuk — semmi teendő, React visszaáll
                    e.preventDefault()
                    return
                  }
                  setState(s => ({ ...s, [f.key]: newVal }))
                  save(f.key, newVal)
                }}
                disabled={savingKey === f.key}
                style={{ width: 18, height: 18 }}
              />
              <span style={{ fontSize: '0.85rem' }}>
                {state[f.key] === '1' ? 'Bekapcsolva' : 'Kikapcsolva'}
              </span>
            </label>
          ) : (
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                type="text"
                className="input"
                value={state[f.key] ?? ''}
                onChange={e => setState(s => ({ ...s, [f.key]: e.target.value }))}
                placeholder="(üres = kikapcsolva)"
                maxLength={500}
                style={{ flex: 1 }}
              />
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={savingKey === f.key}
                onClick={() => {
                  const newVal = state[f.key] ?? ''
                  const currentVal = values[f.key] ?? ''
                  if (newVal === currentVal) {
                    alert('Nincs változás a jelenlegi értékhez képest.')
                    return
                  }
                  if (
                    !confirm(
                      `Biztosan mented a(z) "${f.label}" beállítást?\n\n` +
                      `Kulcs: ${f.key}\n` +
                      `Új érték: ${newVal || '(üres)'}\n` +
                      `${f.description}\n\n` +
                      `A változás azonnal érvénybe lép.`,
                    )
                  ) return
                  save(f.key, newVal)
                }}
              >
                {savingKey === f.key ? 'Mentés…' : 'Mentés'}
              </button>
            </div>
          )}
        </div>
      ))}
    </div>
  )
}
