'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'

interface Props {
  inviteId: string
  orgName: string
}

export default function OrgInviteBanner({ inviteId, orgName }: Props) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [hidden, setHidden] = useState(false)

  async function respond(accept: boolean) {
    setBusy(true)
    setError('')
    try {
      const res = await fetch('/api/szervezet/locations/respond', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ inviteId, accept }),
      })
      const data = await res.json() as { ok?: boolean; error?: string }
      if (!res.ok || !data.ok) {
        setError(data.error ?? 'Hiba történt.')
        setBusy(false)
      } else {
        setHidden(true)
        router.refresh()
      }
    } catch {
      setError('Hálózati hiba.')
      setBusy(false)
    }
  }

  if (hidden) return null

  return (
    <div style={{
      margin: '1rem 1.25rem 0',
      borderRadius: 'var(--radius-sm)',
      background: 'rgba(37,99,235,0.07)',
      border: '1px solid rgba(37,99,235,0.3)',
      padding: '0.75rem 1rem',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: '0.75rem',
      flexWrap: 'wrap',
      fontSize: '0.83rem',
    }}>
      <div style={{ color: 'var(--text)', display: 'flex', alignItems: 'center', gap: 8 }}>
        <strong>{orgName}</strong>
        <span style={{ color: 'var(--text2)' }}>
          szeretné a fiókodat telephelyként a szervezetéhez csatolni. Elfogadás után a telephelyed
          összesített adatai megjelennek a szervezet riportjaiban.
        </span>
      </div>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        {error && <span style={{ color: '#dc2626', fontSize: '0.75rem' }}>{error}</span>}
        <button
          type="button"
          className="btn btn-primary btn-sm"
          onClick={() => respond(true)}
          disabled={busy}
        >
          Elfogadom
        </button>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => respond(false)}
          disabled={busy}
        >
          Elutasítom
        </button>
      </div>
    </div>
  )
}
