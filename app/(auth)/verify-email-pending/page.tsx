'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { Suspense } from 'react'
import Icon from '@/app/_components/Icon'

const ERROR_MESSAGES: Record<string, string> = {
  expired: 'A megerősítési link lejárt. Kérjen újat az alábbi gombbal.',
  invalid: 'Érvénytelen megerősítési link.',
  missing: 'Hiányzó token a linkből.',
}

function VerifyEmailPendingContent() {
  const searchParams = useSearchParams()
  const email = searchParams.get('email') || ''
  const error = searchParams.get('error') || ''

  const [loading, setLoading] = useState(false)
  const [sent, setSent] = useState(false)
  const [resendError, setResendError] = useState('')
  const [cooldown, setCooldown] = useState(0)

  useEffect(() => {
    if (cooldown <= 0) return
    const t = setInterval(() => setCooldown(c => Math.max(0, c - 1)), 1000)
    return () => clearInterval(t)
  }, [cooldown])

  async function handleResend() {
    if (cooldown > 0 || loading) return
    setLoading(true)
    setResendError('')
    try {
      const res = await fetch('/api/auth/resend-verification', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      })
      if (res.ok) {
        setSent(true)
        setCooldown(60)
      } else {
        const d = await res.json()
        setResendError(d.error || 'Hiba történt')
      }
    } catch {
      setResendError('Hálózati hiba. Kérjük próbálja újra.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-card" style={{ maxWidth: 460, textAlign: 'center' }}>
        <Link href="/" className="auth-logo">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.png" alt="VideoCheck" style={{ height: 52, width: 'auto' }} />
        </Link>

        <div style={{ marginBottom: '1rem', display: 'flex', justifyContent: 'center', color: 'var(--accent)' }}>
          <Icon name="mail" size={48} strokeWidth={1.5} />
        </div>

        {error ? (
          <>
            <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '1.4rem', marginBottom: '0.5rem' }}>
              Link hiba
            </h2>
            <p style={{ color: 'var(--text2)', fontSize: '0.9rem', marginBottom: '1.5rem' }}>
              {ERROR_MESSAGES[error] || 'Hiba történt a megerősítés során.'}
            </p>
          </>
        ) : (
          <>
            <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '1.4rem', marginBottom: '0.5rem' }}>
              Ellenőrizze postaládáját
            </h2>
            <p style={{ color: 'var(--text2)', fontSize: '0.9rem', marginBottom: '0.5rem' }}>
              Megerősítő emailt küldtünk{email ? ` a(z) ` : ' '}{email && <strong>{email}</strong>} címre.
            </p>
            <p style={{ color: 'var(--text3)', fontSize: '0.8125rem', marginBottom: '1.5rem' }}>
              A link 24 óráig érvényes. Ha nem látja, ellenőrizze a spam mappát is.
            </p>
          </>
        )}

        {sent && (
          <div className="alert" style={{ background: 'rgba(0,212,170,0.08)', border: '1px solid rgba(0,212,170,0.2)', color: 'var(--success)', marginBottom: '1rem', fontSize: '0.875rem' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Icon name="check" size={14} strokeWidth={3} />
              Új megerősítő email elküldve!
            </span>
          </div>
        )}

        {resendError && (
          <div className="alert alert-error" style={{ marginBottom: '1rem', fontSize: '0.875rem' }}>
            {resendError}
          </div>
        )}

        {email && (
          <button
            onClick={handleResend}
            disabled={loading || cooldown > 0}
            className="btn btn-primary btn-full"
            style={{ marginBottom: '1rem' }}
          >
            {loading
              ? 'Küldés...'
              : cooldown > 0
              ? `Újraküldés (${cooldown}s)`
              : 'Megerősítő email újraküldése'}
          </button>
        )}

        <p style={{ fontSize: '0.8125rem', color: 'var(--text3)', lineHeight: 1.6 }}>
          Addig is{' '}
          <Link href="/dashboard" style={{ color: 'var(--accent)' }}>
            bejelentkezhet a dashboardba
          </Link>
          {' '}– az email-cím megerősítése nem kötelező a használathoz.
        </p>

        <div className="divider" style={{ marginTop: '1.25rem' }}>vagy</div>

        <p style={{ fontSize: '0.875rem', color: 'var(--text2)', marginTop: '0.75rem' }}>
          <Link href="/login" style={{ color: 'var(--accent)', fontWeight: 600 }}>
            Visszalépés a bejelentkezéshez
          </Link>
        </p>
      </div>
    </div>
  )
}

export default function VerifyEmailPendingPage() {
  return (
    <Suspense fallback={<div className="auth-page"><div className="auth-card" /></div>}>
      <VerifyEmailPendingContent />
    </Suspense>
  )
}
