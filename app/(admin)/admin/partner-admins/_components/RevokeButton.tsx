'use client'

import { useState } from 'react'

interface Props {
  userId: string
  userEmail: string
}

export default function RevokeButton({ userId, userEmail }: Props) {
  const [state, setState] = useState<'idle' | 'confirm' | 'revoking' | 'done' | 'error'>('idle')
  const [error, setError] = useState('')

  async function handleRevoke() {
    setState('revoking')
    setError('')
    try {
      const res = await fetch(`/api/admin/users/${userId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'revoke-partner-admin' }),
      })
      const data = await res.json() as { ok?: boolean; error?: string }
      if (!res.ok || !data.ok) {
        setState('error')
        setError(data.error ?? 'Hiba a visszavonáskor.')
      } else {
        setState('done')
        window.location.reload()
      }
    } catch {
      setState('error')
      setError('Hálózati hiba.')
    }
  }

  if (state === 'confirm') {
    return (
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
        <span style={{ fontSize: '0.75rem', color: '#dc2626' }}>Visszavonod? A csatolt telephelyek is leválasztásra kerülnek ({userEmail}).</span>
        <button
          type="button"
          className="btn btn-sm"
          style={{ background: '#dc2626', color: '#fff', border: 'none', cursor: 'pointer', padding: '2px 10px', borderRadius: 5, fontSize: '0.75rem' }}
          onClick={handleRevoke}
        >
          Igen
        </button>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => setState('idle')}
          style={{ fontSize: '0.75rem' }}
        >
          Mégse
        </button>
      </span>
    )
  }

  if (state === 'error') {
    return <span style={{ fontSize: '0.75rem', color: '#dc2626' }}>{error}</span>
  }

  return (
    <button
      type="button"
      className="btn btn-ghost btn-sm"
      style={{ color: '#dc2626', fontSize: '0.75rem' }}
      onClick={() => setState('confirm')}
      disabled={state === 'revoking'}
    >
      {state === 'revoking' ? 'Visszavonás...' : 'Visszavon'}
    </button>
  )
}
