'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Icon from '@/app/_components/Icon'

export default function SendButton({
  felvetelId,
  ugyfelEmail,
  ugyfelTelefon,
}: {
  felvetelId: string
  ugyfelEmail: string | null
  ugyfelTelefon: string | null
}) {
  const router = useRouter()
  const [loading, setLoading] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (!ugyfelEmail && !ugyfelTelefon) {
    return (
      <button className="btn btn-secondary btn-sm" disabled title="Nincs ügyfél email cím vagy telefonszám megadva">
        Küldés
      </button>
    )
  }

  const cimzettek = [ugyfelEmail, ugyfelTelefon].filter(Boolean).join(' / ')

  async function handleSend() {
    if (!confirm(`Küldés (email + SMS) ide: ${cimzettek}?`)) return
    setLoading(true)
    setError(null)
    try {
      const res = await fetch(`/api/felvetelek/${felvetelId}/send`, { method: 'POST' })
      if (!res.ok) {
        const d = await res.json()
        setError(d.error || 'Küldési hiba')
        return
      }
      setDone(true)
      router.refresh()
    } catch {
      setError('Hálózati hiba')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '4px' }}>
      <button
        className="btn btn-secondary btn-sm"
        onClick={handleSend}
        disabled={loading || done}
        title={`Küldés: ${cimzettek}`}
        style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
      >
        {loading ? (
          'Küldés...'
        ) : done ? (
          <><Icon name="check" size={13} strokeWidth={3} />Elküldve</>
        ) : (
          <><Icon name="mail" size={13} />Küldés</>
        )}
      </button>
      {error && <span style={{ fontSize: '0.75rem', color: 'var(--danger)' }}>{error}</span>}
    </div>
  )
}
