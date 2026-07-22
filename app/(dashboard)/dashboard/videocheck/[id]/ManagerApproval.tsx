'use client'

import { useState } from 'react'
import Icon from '@/app/_components/Icon'

interface Props {
  felvetelId: string
  currentStatusz: string
}

const FLOW_STATUSZOK = ['uj', 'elemzett', 'kikulve']

export default function ManagerApproval({ felvetelId, currentStatusz }: Props) {
  const [statusz, setStatusz] = useState(currentStatusz)
  const [note, setNote] = useState('')
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  if (!FLOW_STATUSZOK.includes(statusz)) return null

  async function update(newStatusz: string) {
    setLoading(true)
    setMessage(null)
    try {
      const body: Record<string, string> = { statusz: newStatusz }
      if (note.trim()) body.belsoMegjegyzes = note.trim()
      const res = await fetch(`/api/felvetelek/${felvetelId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      if (res.ok) {
        setStatusz(newStatusz)
        setNote('')
        setMessage(newStatusz === 'elemzett' ? 'Jóváhagyva – elemzettnek jelölve.' : 'Visszaküldve – státusz: Új.')
      } else {
        const d = await res.json()
        setMessage(d.error || 'Hiba')
      }
    } finally { setLoading(false) }
  }

  return (
    <div className="card" style={{ borderColor: 'rgba(234,179,8,0.3)', background: 'rgba(234,179,8,0.04)' }}>
      <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, marginBottom: '0.75rem', display: 'flex', alignItems: 'center', gap: 6 }}>
        <Icon name="clipboard" size={15} />
        Belső jóváhagyás
      </div>
      {message && (
        <div style={{ fontSize: '0.8125rem', color: 'var(--success)', marginBottom: '0.75rem' }}>{message}</div>
      )}
      <textarea
        className="input"
        rows={2}
        placeholder="Belső megjegyzés (opcionális)..."
        value={note}
        onChange={e => setNote(e.target.value)}
        style={{ marginBottom: '0.75rem', fontSize: '0.8125rem' }}
      />
      <div style={{ display: 'flex', gap: '0.5rem' }}>
        {statusz !== 'elemzett' && (
          <button
            className="btn btn-primary btn-sm"
            disabled={loading}
            onClick={() => update('elemzett')}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
          >
            <Icon name="check" size={13} strokeWidth={3} />
            {loading ? '...' : 'Jóváhagyás'}
          </button>
        )}
        {statusz === 'elemzett' && (
          <button
            className="btn btn-secondary btn-sm"
            disabled={loading}
            onClick={() => update('uj')}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
          >
            <Icon name="x" size={13} strokeWidth={3} />
            {loading ? '...' : 'Visszaküldés'}
          </button>
        )}
      </div>
    </div>
  )
}
