'use client'

import { useState, FormEvent, Suspense } from 'react'
import Link from 'next/link'
import { useSearchParams, useRouter } from 'next/navigation'
import Icon from '@/app/_components/Icon'

function ResetPasswordContent() {
  const searchParams = useSearchParams()
  const router = useRouter()
  const token = searchParams.get('token') || ''

  const [form, setForm] = useState({ password: '', passwordConfirm: '' })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(false)
  const [done, setDone] = useState(false)

  function validate(): boolean {
    const e: Record<string, string> = {}
    if (form.password.length < 12) e.password = 'Minimum 12 karakter'
    if (!/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])/.test(form.password)) {
      e.password = 'Szükséges: kisbetű, nagybetű, szám, speciális karakter (@$!%*?&)'
    }
    if (form.password !== form.passwordConfirm) e.passwordConfirm = 'A jelszavak nem egyeznek'
    setErrors(e)
    return Object.keys(e).length === 0
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (!validate()) return
    setLoading(true)
    setErrors({})
    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, password: form.password }),
      })
      if (res.ok) {
        setDone(true)
        setTimeout(() => router.push('/login'), 3000)
      } else {
        const d = await res.json()
        setErrors({ form: d.error || 'Hiba történt' })
      }
    } catch {
      setErrors({ form: 'Hálózati hiba. Kérjük próbálja újra.' })
    } finally {
      setLoading(false)
    }
  }

  if (!token) {
    return (
      <div style={{ textAlign: 'center' }}>
        <div style={{ marginBottom: '1rem', display: 'flex', justifyContent: 'center', color: 'var(--warning)' }}>
          <Icon name="alert" size={48} strokeWidth={1.5} />
        </div>
        <p style={{ color: 'var(--text2)', fontSize: '0.9rem', marginBottom: '1.5rem' }}>
          Érvénytelen visszaállítási link. Kérjen újat.
        </p>
        <Link href="/forgot-password" className="btn btn-primary btn-full">
          Új link kérése
        </Link>
      </div>
    )
  }

  if (done) {
    return (
      <div style={{ textAlign: 'center' }}>
        <div style={{ marginBottom: '1rem', display: 'flex', justifyContent: 'center', color: 'var(--success)' }}>
          <Icon name="check-circle" size={48} strokeWidth={1.5} />
        </div>
        <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '1.4rem', marginBottom: '0.5rem' }}>
          Jelszó sikeresen megváltoztatva
        </h2>
        <p style={{ color: 'var(--text2)', fontSize: '0.9rem', marginBottom: '1.5rem' }}>
          Átirányítjuk a bejelentkezési oldalra...
        </p>
        <Link href="/login" style={{ color: 'var(--accent)', fontSize: '0.875rem' }}>
          Bejelentkezés most
        </Link>
      </div>
    )
  }

  return (
    <>
      <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '1.5rem', marginBottom: '0.25rem' }}>
        Új jelszó beállítása
      </h2>
      <p style={{ color: 'var(--text2)', fontSize: '0.875rem', marginBottom: '1.5rem' }}>
        Adja meg az új jelszavát
      </p>

      {errors.form && <div className="alert alert-error mb-4">{errors.form}</div>}

      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '0.875rem' }}>
        <div className="form-group">
          <label className="label">Új jelszó *</label>
          <input
            type="password"
            className={`input${errors.password ? ' input-error' : ''}`}
            placeholder="Min. 12 karakter"
            value={form.password}
            onChange={e => setForm({ ...form, password: e.target.value })}
            autoComplete="new-password"
            autoFocus
          />
          {errors.password && <div className="field-error">{errors.password}</div>}
          <div style={{ fontSize: '0.75rem', color: 'var(--text3)', marginTop: '0.25rem' }}>
            Legalább 12 karakter, kisbetű, nagybetű, szám és speciális karakter (@$!%*?&)
          </div>
        </div>

        <div className="form-group">
          <label className="label">Jelszó megerősítése *</label>
          <input
            type="password"
            className={`input${errors.passwordConfirm ? ' input-error' : ''}`}
            placeholder="Jelszó újra"
            value={form.passwordConfirm}
            onChange={e => setForm({ ...form, passwordConfirm: e.target.value })}
            autoComplete="new-password"
          />
          {errors.passwordConfirm && <div className="field-error">{errors.passwordConfirm}</div>}
        </div>

        <button type="submit" className="btn btn-primary btn-full" disabled={loading} style={{ marginTop: '0.25rem' }}>
          {loading ? 'Mentés...' : 'Jelszó megváltoztatása'}
        </button>
      </form>
    </>
  )
}

export default function ResetPasswordPage() {
  return (
    <div className="auth-page">
      <div className="auth-card">
        <Link href="/" className="auth-logo">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.png" alt="VideoCheck" style={{ height: 52, width: 'auto' }} />
        </Link>

        <Suspense fallback={<div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text3)' }}>Betöltés...</div>}>
          <ResetPasswordContent />
        </Suspense>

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
