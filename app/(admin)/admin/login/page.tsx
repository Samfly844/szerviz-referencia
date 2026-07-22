'use client'

import { useState, FormEvent, useRef, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import Icon from '@/app/_components/Icon'

type Step = 'credentials' | 'otp'

export default function AdminLoginPage() {
  const router = useRouter()
  const [step, setStep] = useState<Step>('credentials')
  const [form, setForm] = useState({ email: '', password: '' })
  const [otp, setOtp] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const otpInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (step === 'otp') otpInputRef.current?.focus()
  }, [step])

  async function submitCredentials(e: FormEvent) {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      const res = await fetch('/api/admin/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
        credentials: 'same-origin',
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setError(data?.error || 'Bejelentkezési hiba')
        return
      }
      if (data?.needs2fa) {
        setStep('otp')
        return
      }
      router.push('/admin')
      router.refresh()
    } catch {
      setError('Hálózati hiba. Kérjük próbálja újra.')
    } finally {
      setLoading(false)
    }
  }

  async function submitOtp(e: FormEvent) {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      const res = await fetch('/api/admin/auth/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: otp.trim() }),
        credentials: 'same-origin',
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setError(data?.error || 'Hibás kód')
        if (
          data?.error?.includes('Lejárt') ||
          data?.error?.includes('Túl sok') ||
          data?.error?.includes('Nincs aktív')
        ) {
          setStep('credentials')
          setOtp('')
        }
        return
      }
      router.push('/admin')
      router.refresh()
    } catch {
      setError('Hálózati hiba. Kérjük próbálja újra.')
    } finally {
      setLoading(false)
    }
  }

  function backToCredentials() {
    setStep('credentials')
    setOtp('')
    setError('')
  }

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '2rem',
        background: 'var(--bg)',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 400,
          background: 'var(--surface)',
          border: '1px solid var(--border)',
          borderRadius: 12,
          padding: '2rem',
          boxShadow: '0 20px 60px rgba(0,0,0,0.45)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: '1.5rem' }}>
          <div
            style={{
              width: 44,
              height: 44,
              borderRadius: 10,
              background: 'linear-gradient(135deg, #ef4444, #f97316)',
              color: '#fff',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Icon name="shield" size={22} />
          </div>
          <div>
            <h1 style={{ fontFamily: 'var(--font-display)', fontSize: '1.4rem', margin: 0 }}>
              {step === 'credentials' ? 'Admin belépés' : 'SMS kód ellenőrzés'}
            </h1>
            <div style={{ color: 'var(--text2)', fontSize: '0.8rem' }}>
              {step === 'credentials' ? 'SUPERADMIN PANEL' : '2. lépés a 2-ből'}
            </div>
          </div>
        </div>

        <div
          style={{
            background: 'rgba(239, 68, 68, 0.06)',
            border: '1px solid rgba(239, 68, 68, 0.2)',
            color: 'var(--text2)',
            padding: '0.6rem 0.85rem',
            borderRadius: 6,
            fontSize: '0.75rem',
            marginBottom: '1.25rem',
            display: 'flex',
            alignItems: 'flex-start',
            gap: 8,
          }}
        >
          <Icon name="alert" size={14} />
          <span>
            Korlátozott hozzáférés. Minden belépési kísérlet (sikeres és sikertelen) naplózásra
            kerül IP-címmel együtt.
          </span>
        </div>

        {error && <div className="alert alert-error mb-4">{error}</div>}

        {step === 'credentials' ? (
          <form onSubmit={submitCredentials} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div className="form-group">
              <label className="label">Email cím</label>
              <input
                type="email"
                className="input"
                autoComplete="username"
                autoFocus
                value={form.email}
                onChange={e => setForm({ ...form, email: e.target.value })}
                required
                maxLength={254}
              />
            </div>

            <div className="form-group">
              <label className="label">Jelszó</label>
              <input
                type="password"
                className="input"
                autoComplete="current-password"
                value={form.password}
                onChange={e => setForm({ ...form, password: e.target.value })}
                required
                maxLength={200}
              />
            </div>

            <button type="submit" className="btn btn-primary btn-full" disabled={loading}>
              {loading ? 'Belépés…' : 'Belépés'}
            </button>
          </form>
        ) : (
          <form onSubmit={submitOtp} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div
              style={{
                background: 'rgba(45,212,191,0.06)',
                border: '1px solid rgba(45,212,191,0.2)',
                color: 'var(--text2)',
                padding: '0.7rem 0.9rem',
                borderRadius: 6,
                fontSize: '0.8rem',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <Icon name="phone" size={14} />
              <span>
                SMS-ben kiküldtük a 6 jegyű kódot a regisztrált telefonszámra. <strong>5 percig</strong> érvényes.
              </span>
            </div>

            <div className="form-group">
              <label className="label">SMS kód</label>
              <input
                ref={otpInputRef}
                type="text"
                className="input"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="\d{6}"
                maxLength={6}
                placeholder="123456"
                value={otp}
                onChange={e => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                required
                style={{
                  textAlign: 'center',
                  fontSize: '1.5rem',
                  letterSpacing: '0.5rem',
                  fontFamily: 'monospace',
                }}
              />
            </div>

            <button type="submit" className="btn btn-primary btn-full" disabled={loading || otp.length !== 6}>
              {loading ? 'Ellenőrzés…' : 'Megerősítés'}
            </button>

            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={backToCredentials}
              disabled={loading}
            >
              ← Vissza a belépéshez
            </button>
          </form>
        )}
      </div>
    </div>
  )
}
