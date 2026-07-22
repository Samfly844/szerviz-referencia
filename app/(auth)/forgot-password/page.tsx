'use client'

import { useState, FormEvent } from 'react'
import Link from 'next/link'
import Icon from '@/app/_components/Icon'

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const [loading, setLoading] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      })
      if (res.ok) {
        setSent(true)
      } else {
        const d = await res.json()
        setError(d.error || 'Hiba történt')
      }
    } catch {
      setError('Hálózati hiba. Kérjük próbálja újra.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-card">
        <Link href="/" className="auth-logo">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.png" alt="VideoCheck" style={{ height: 52, width: 'auto' }} />
        </Link>

        <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '1.5rem', marginBottom: '0.25rem' }}>
          Elfelejtett jelszó
        </h2>
        <p style={{ color: 'var(--text2)', fontSize: '0.875rem', marginBottom: '1.5rem' }}>
          Adja meg email címét és küldünk egy visszaállítási linket
        </p>

        {sent ? (
          <div style={{ textAlign: 'center' }}>
            <div style={{ marginBottom: '1rem', display: 'flex', justifyContent: 'center', color: 'var(--accent)' }}>
              <Icon name="mail" size={48} strokeWidth={1.5} />
            </div>
            <div className="alert" style={{ background: 'rgba(0,212,170,0.08)', border: '1px solid rgba(0,212,170,0.2)', color: 'var(--success)', marginBottom: '1.25rem', fontSize: '0.875rem' }}>
              Ha ez az email cím regisztrálva van, hamarosan megérkezik a visszaállítási link.
            </div>
            <p style={{ fontSize: '0.8125rem', color: 'var(--text3)', lineHeight: 1.6 }}>
              A link 1 óráig érvényes. Ha nem látja, ellenőrizze a spam mappát is.
            </p>
          </div>
        ) : (
          <>
            {error && <div className="alert alert-error mb-4">{error}</div>}

            <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div className="form-group">
                <label className="label">Email cím</label>
                <input
                  type="email"
                  className="input"
                  placeholder="nev@szerviz.hu"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  required
                  autoComplete="email"
                  autoFocus
                />
              </div>

              <button type="submit" className="btn btn-primary btn-full" disabled={loading}>
                {loading ? 'Küldés...' : 'Visszaállítási link küldése'}
              </button>
            </form>
          </>
        )}

        <div className="divider" style={{ marginTop: '1.25rem' }}>vagy</div>

        <p style={{ textAlign: 'center', fontSize: '0.875rem', color: 'var(--text2)' }}>
          <Link href="/login" style={{ color: 'var(--accent)', fontWeight: 600 }}>
            Visszalépés a bejelentkezéshez
          </Link>
        </p>
      </div>
    </div>
  )
}
