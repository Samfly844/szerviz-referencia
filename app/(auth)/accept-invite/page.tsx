'use client'

import { useState, useEffect, Suspense } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Icon from '@/app/_components/Icon'
import { roleLabel } from '@/lib/rbac'

interface InviteInfo {
  email: string
  role: string
  ownerName: string | null
  workshopName: string | null
}

function AcceptInviteForm() {
  const router = useRouter()
  const params = useSearchParams()
  const token = params.get('token') ?? ''

  const [info, setInfo] = useState<InviteInfo | null>(null)
  const [error, setError] = useState('')
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [checking, setChecking] = useState(true)

  useEffect(() => {
    if (!token) { setError('Hiányzó token.'); setChecking(false); return }
    fetch(`/api/auth/accept-invite?token=${token}`)
      .then(r => r.json())
      .then(d => {
        if (d.error) setError(d.error)
        else setInfo(d)
      })
      .catch(() => setError('Hiba a meghívó ellenőrzésekor.'))
      .finally(() => setChecking(false))
  }, [token])

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError('')
    try {
      const res = await fetch('/api/auth/accept-invite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, name, password }),
      })
      const data = await res.json()
      if (!res.ok) { setError(data.error || 'Hiba történt'); return }
      router.push('/dashboard')
    } catch {
      setError('Hálózati hiba, próbálja újra.')
    } finally {
      setLoading(false)
    }
  }

  const roleLabelText = roleLabel(info?.role ?? '')
  const workshop = info?.workshopName || info?.ownerName || 'Szerviz'

  return (
    <div className="auth-page">
      <div className="auth-card" style={{ maxWidth: 440 }}>
        <div style={{ textAlign: 'center', marginBottom: 24 }}>
          <div style={{ marginBottom: 12, display: 'flex', justifyContent: 'center', color: 'var(--accent)' }}>
            <Icon name="wrench" size={44} strokeWidth={1.5} />
          </div>
          <h1 style={{ fontFamily: 'var(--font-display)', margin: '0 0 6px', fontSize: 22, fontWeight: 700, color: 'var(--text)' }}>Meghívó elfogadása</h1>
          {info && (
            <p style={{ margin: 0, color: 'var(--text2)', fontSize: 14 }}>
              <strong style={{ color: 'var(--text)' }}>{workshop}</strong> meghívja Önt mint <strong style={{ color: 'var(--text)' }}>{roleLabelText}</strong>
            </p>
          )}
        </div>

        {checking && <p style={{ textAlign: 'center', color: 'var(--text2)' }}>Ellenőrzés...</p>}

        {error && (
          <div className="alert alert-error mb-4">{error}</div>
        )}

        {info && !error && (
          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '0.875rem' }}>
            <div className="form-group">
              <label className="label">Email</label>
              <input className="input" value={info.email} disabled />
            </div>
            <div className="form-group">
              <label className="label">Neve *</label>
              <input
                className="input"
                value={name} onChange={e => setName(e.target.value)}
                required minLength={2} placeholder="Teljes neve"
              />
            </div>
            <div className="form-group">
              <label className="label">Jelszó *</label>
              <input
                className="input"
                type="password" value={password} onChange={e => setPassword(e.target.value)}
                required minLength={8} placeholder="Min. 8 karakter"
              />
            </div>
            <button
              type="submit" disabled={loading}
              className="btn btn-primary btn-full"
              style={{ marginTop: '0.25rem', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}
            >
              {loading ? 'Feldolgozás...' : (<>Fiók létrehozása<Icon name="arrow-right" size={15} /></>)}
            </button>
          </form>
        )}
      </div>
    </div>
  )
}

export default function AcceptInvitePage() {
  return (
    <Suspense fallback={<div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>Betöltés...</div>}>
      <AcceptInviteForm />
    </Suspense>
  )
}
