'use client'

import { useState, useEffect, FormEvent } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { generateFingerprint } from '@/lib/fingerprint'
import Icon from './Icon'

type AuthMode = 'login' | 'register'
type MfaMethod = 'totp' | 'sms' | 'backup'

// ─── Landing-brand harmonizáció ────────────────────────────────────────────────
// A landing (app/page.tsx) HUD/videó-bizonyíték tematikájának visszhangja itt:
// mono "timecode" betűréteg a felirat-elemekhez, narancs accent, viewfinder-sarok motívum.
// A dekoratív elemek NEM a page.tsx-ből importáltak (ott nincs exportálva) — szándékosan
// minimál, önálló másolat, hogy az auth-form ne kössön build-időben függőséget a landing-re.
const AUTH_MONO_FONT = "ui-monospace, 'SF Mono', 'Cascadia Code', Menlo, Consolas, monospace"
const AUTH_ACCENT = '#E85420'
// Szöveges linkekhez sötétített árnyalat: a nyers #E85420 fehér alapon ~3.7:1 kontrasztot ad
// (WCAG AA szöveghez 4.5:1 kell) — ez a tónus ~5.9:1-et mér, így funkcionális linkekre biztonságos.
const AUTH_ACCENT_LINK = '#B23D1A'
// Success-banner szín a landing zöld ("Jóváhagyva" jelvény) családjából, fehér kártyán AA-kompatibilis
// árnyalatban (a globális --success teal ~3.3:1-et adna fehér alapon, ez ~5:1-et).
const AUTH_SUCCESS_TEXT = '#15803D'
const AUTH_SUCCESS_BG = 'rgba(34,197,94,0.08)'
const AUTH_SUCCESS_BORDER = 'rgba(34,197,94,0.22)'

// Viewfinder-sarok motívum — a landing kamera-kereső jelölésének visszafogott,
// dekoratív (aria-hidden) idézete a form-kártya keretén.
function AuthViewfinderCorners() {
  const base: React.CSSProperties = {
    position: 'absolute', width: 18, height: 18,
    pointerEvents: 'none', opacity: 0.55,
  }
  const t = 2
  return (
    <>
      <span aria-hidden="true" style={{ ...base, top: 10, left: 10, borderTop: `${t}px solid ${AUTH_ACCENT}`, borderLeft: `${t}px solid ${AUTH_ACCENT}` }} />
      <span aria-hidden="true" style={{ ...base, top: 10, right: 10, borderTop: `${t}px solid ${AUTH_ACCENT}`, borderRight: `${t}px solid ${AUTH_ACCENT}` }} />
      <span aria-hidden="true" style={{ ...base, bottom: 10, left: 10, borderBottom: `${t}px solid ${AUTH_ACCENT}`, borderLeft: `${t}px solid ${AUTH_ACCENT}` }} />
      <span aria-hidden="true" style={{ ...base, bottom: 10, right: 10, borderBottom: `${t}px solid ${AUTH_ACCENT}`, borderRight: `${t}px solid ${AUTH_ACCENT}` }} />
    </>
  )
}

export default function AuthForm({ initialMode }: { initialMode: AuthMode }) {
  const [mode, setMode] = useState<AuthMode>(initialMode)
  const [prefillEmail, setPrefillEmail] = useState('')

  return (
    <div className="auth-page auth-brand-vc">
      <div className="auth-card auth-brand-vc-card" style={{ maxWidth: mode === 'register' ? 460 : 430, position: 'relative' }}>
        <AuthViewfinderCorners />
        <Link href="/" className="auth-logo">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.png" alt="VideoCheck" style={{ height: 52, width: 'auto' }} />
        </Link>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: '-1.25rem', marginBottom: '1.75rem' }}>
          <span aria-hidden="true" style={{ width: 6, height: 6, borderRadius: '50%', background: AUTH_ACCENT, display: 'inline-block', flexShrink: 0 }} />
          <span style={{ fontFamily: AUTH_MONO_FONT, fontSize: 11, fontWeight: 600, letterSpacing: '0.10em', textTransform: 'uppercase', color: '#9CA3AF' }}>
            Fiók hozzáférés
          </span>
        </div>

        {mode === 'login' ? (
          <LoginPanel
            prefillEmail={prefillEmail}
            onSwitchToRegister={() => setMode('register')}
          />
        ) : (
          <RegisterPanel
            onSwitchToLogin={email => {
              if (email) setPrefillEmail(email)
              setMode('login')
            }}
          />
        )}
      </div>
    </div>
  )
}

function LinkButton({ children, onClick }: { children: React.ReactNode; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{ background: 'none', border: 'none', padding: 0, font: 'inherit', color: AUTH_ACCENT_LINK, fontWeight: 600, cursor: 'pointer' }}
    >
      {children}
    </button>
  )
}

// ─── Bejelentkezés ────────────────────────────────────────────────────────────
function LoginPanel({ prefillEmail, onSwitchToRegister }: { prefillEmail: string; onSwitchToRegister: () => void }) {
  const router = useRouter()
  const [form, setForm] = useState({ email: prefillEmail, password: '' })
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  // MFA 2. lépés
  const [mfaStep, setMfaStep] = useState(false)
  const [methods, setMethods] = useState<MfaMethod[]>([])
  const [mfaMethod, setMfaMethod] = useState<MfaMethod>('totp')
  const [mfaCode, setMfaCode] = useState('')
  const [smsSentTo, setSmsSentTo] = useState('')
  const [resendIn, setResendIn] = useState(0)

  // Újraküldés visszaszámláló
  useEffect(() => {
    if (resendIn <= 0) return
    const t = setTimeout(() => setResendIn(resendIn - 1), 1000)
    return () => clearTimeout(t)
  }, [resendIn])

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      const body: Record<string, unknown> = { email: form.email, password: form.password }
      if (mfaStep) { body.mfaCode = mfaCode; body.mfaMethod = mfaMethod }

      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const data = await res.json()
      if (!res.ok) {
        setError(data.error || 'Bejelentkezési hiba')
        return
      }
      // 1. lépés: jelszó OK, de MFA-kód kell.
      if (data.mfaRequired) {
        const avail: MfaMethod[] = Array.isArray(data.methods) ? data.methods : ['totp']
        setMethods(avail)
        setMfaStep(true)
        // SMS-only esetén a szerver már küldött kódot (smsSentTo). Egyébként TOTP az alapértelmezett.
        if (data.smsSentTo) {
          setMfaMethod('sms'); setSmsSentTo(data.smsSentTo); setResendIn(60)
        } else {
          setMfaMethod(avail.includes('totp') ? 'totp' : 'sms')
        }
        return
      }
      router.push(data.mfaSetupSuggested ? '/dashboard/beallitasok?mfaSetup=1' : '/dashboard')
    } catch {
      setError('Hálózati hiba. Kérjük próbálja újra.')
    } finally {
      setLoading(false)
    }
  }

  async function sendSmsCode() {
    setError('')
    try {
      const res = await fetch('/api/auth/mfa/sms/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: form.email, password: form.password }),
      })
      const d = await res.json()
      if (!res.ok) { setError(d.error || 'Nem sikerült kódot küldeni.'); return }
      setSmsSentTo(d.smsSentTo || ''); setResendIn(60)
    } catch {
      setError('Hálózati hiba a kódküldéskor.')
    }
  }

  async function selectMethod(m: MfaMethod) {
    setMfaMethod(m); setMfaCode(''); setError('')
    if (m === 'sms' && !smsSentTo) await sendSmsCode()
  }

  function onCodeChange(v: string) {
    if (mfaMethod === 'backup') {
      setMfaCode(v.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 9))
    } else {
      setMfaCode(v.replace(/\D/g, '').slice(0, 6))
    }
  }

  const showMethodTabs = mfaStep && methods.length > 1 && mfaMethod !== 'backup'

  return (
    <>
      {/* h1 — ez az oldal fő fejléce (a /login-on nincs más heading). A méret
          inline van állítva, így a h2-ről váltás nem változtat a megjelenésen. */}
      <h1 style={{ fontFamily: 'var(--font-display)', fontSize: '1.5rem', marginBottom: '0.25rem' }}>
        Bejelentkezés
      </h1>
      <p style={{ color: 'var(--text2)', fontSize: '0.875rem', marginBottom: '1.5rem' }}>
        {mfaStep ? 'Második lépés: add meg a hitelesítő kódot' : 'Lépjen be fiókjába a folytatáshoz'}
      </p>

      {prefillEmail && !error && !mfaStep && (
        <div
          className="mb-4"
          style={{
            background: AUTH_SUCCESS_BG,
            border: `1px solid ${AUTH_SUCCESS_BORDER}`,
            borderRadius: 'var(--radius-sm)',
            padding: '0.75rem 1rem',
            fontSize: '0.875rem',
            color: AUTH_SUCCESS_TEXT,
            display: 'flex',
            alignItems: 'flex-start',
            gap: '0.5rem',
          }}
        >
          <Icon name="check-circle" size={18} strokeWidth={2} />
          <div>
            <div style={{ fontWeight: 600, marginBottom: 2 }}>Sikeres regisztráció!</div>
            <div style={{ color: 'var(--text2)', fontWeight: 400 }}>
              Ellenőrizze az email fiókját az aktiváló linkért, majd jelentkezzen be.
            </div>
          </div>
        </div>
      )}

      {error && <div className="alert alert-error mb-4">{error}</div>}

      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        <div className="form-group">
          <label className="label">Email cím</label>
          <input
            type="email"
            className="input"
            placeholder="nev@szerviz.hu"
            value={form.email}
            onChange={e => setForm({ ...form, email: e.target.value })}
            required
            autoComplete="email"
            disabled={mfaStep}
          />
        </div>

        {!mfaStep && (
          <div className="form-group">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.375rem' }}>
              <label className="label" style={{ margin: 0 }}>Jelszó</label>
              <Link href="/forgot-password" style={{ fontSize: '0.75rem', color: AUTH_ACCENT_LINK }}>
                Elfelejtette jelszavát?
              </Link>
            </div>
            <input
              type="password"
              className="input"
              placeholder="••••••••••••"
              value={form.password}
              onChange={e => setForm({ ...form, password: e.target.value })}
              required
              autoComplete="current-password"
            />
          </div>
        )}

        {mfaStep && (
          <div className="form-group">
            {/* Módszerválasztó, ha több is elérhető */}
            {showMethodTabs && (
              <div style={{ display: 'flex', gap: 8, marginBottom: '0.625rem', flexWrap: 'wrap' }}>
                {methods.includes('totp') && (
                  <button type="button" className={`btn btn-sm ${mfaMethod === 'totp' ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => selectMethod('totp')}>Authenticator</button>
                )}
                {methods.includes('sms') && (
                  <button type="button" className={`btn btn-sm ${mfaMethod === 'sms' ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => selectMethod('sms')}>SMS-kód</button>
                )}
              </div>
            )}

            <label className="label">
              {mfaMethod === 'backup' ? 'Tartalék kód' : 'Hitelesítő kód (MFA)'}
            </label>
            <input
              type="text"
              className="input"
              inputMode={mfaMethod === 'backup' ? 'text' : 'numeric'}
              autoComplete="one-time-code"
              placeholder={mfaMethod === 'backup' ? 'XXXX-XXXX' : '6 számjegyű kód'}
              value={mfaCode}
              onChange={e => onCodeChange(e.target.value)}
              autoFocus
              required
            />
            <div style={{ fontSize: '0.75rem', color: 'var(--text3)', marginTop: '0.3rem' }}>
              {mfaMethod === 'totp' && 'Add meg a hitelesítő alkalmazásban (Google/Microsoft Authenticator) látható kódot.'}
              {mfaMethod === 'sms' && (
                <span>
                  {smsSentTo ? `A kódot elküldtük ide: ${smsSentTo}. ` : 'Kérj kódot SMS-ben. '}
                  <button
                    type="button"
                    onClick={sendSmsCode}
                    disabled={resendIn > 0}
                    style={{ background: 'none', border: 'none', color: resendIn > 0 ? 'var(--text3)' : AUTH_ACCENT_LINK, cursor: resendIn > 0 ? 'default' : 'pointer', padding: 0, fontSize: '0.75rem' }}
                  >
                    {resendIn > 0 ? `Újraküldés (${resendIn}s)` : 'Kód (újra)küldése'}
                  </button>
                </span>
              )}
              {mfaMethod === 'backup' && 'Add meg az egyik egyszer használatos tartalék kódodat.'}
            </div>

            {/* Tartalék kód váltó */}
            <div style={{ marginTop: '0.5rem', fontSize: '0.75rem' }}>
              {mfaMethod !== 'backup' ? (
                <button type="button" onClick={() => selectMethod('backup')}
                  style={{ background: 'none', border: 'none', color: AUTH_ACCENT_LINK, cursor: 'pointer', padding: 0, fontSize: '0.75rem' }}>
                  Tartalék kód használata
                </button>
              ) : (
                <button type="button" onClick={() => selectMethod(methods.includes('totp') ? 'totp' : 'sms')}
                  style={{ background: 'none', border: 'none', color: AUTH_ACCENT_LINK, cursor: 'pointer', padding: 0, fontSize: '0.75rem' }}>
                  ← Vissza a hitelesítő kódhoz
                </button>
              )}
            </div>
          </div>
        )}

        <button type="submit" className="btn btn-primary btn-full" disabled={loading}>
          {loading ? 'Bejelentkezés...' : mfaStep ? 'Megerősítés' : 'Bejelentkezés'}
        </button>
      </form>

      {!mfaStep && (
        <>
          <div className="divider">vagy</div>
          <p style={{ textAlign: 'center', fontSize: '0.875rem', color: 'var(--text2)' }}>
            Még nincs fiókja? <LinkButton onClick={onSwitchToRegister}>Regisztráljon ingyen</LinkButton>
          </p>
        </>
      )}
    </>
  )
}

// ─── Regisztráció ─────────────────────────────────────────────────────────────
function RegisterPanel({ onSwitchToLogin }: { onSwitchToLogin: (email?: string) => void }) {
  const router = useRouter()
  const [form, setForm] = useState({
    email: '',
    password: '',
    passwordConfirm: '',
    name: '',
  })
  const [aszf, setAszf] = useState(false)
  const [mfaOptIn, setMfaOptIn] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(false)
  const [success, setSuccess] = useState(false)
  const [registeredEmail, setRegisteredEmail] = useState('')

  function validate(): boolean {
    const e: Record<string, string> = {}
    if (!form.email) e.email = 'Email megadása kötelező'
    if (!form.name || form.name.length < 2) e.name = 'Minimum 2 karakter'
    if (form.password.length < 6) e.password = 'Minimum 6 karakter'
    if (form.password !== form.passwordConfirm) e.passwordConfirm = 'A jelszavak nem egyeznek'
    if (!aszf) e.aszf = 'Az ÁSZF és az Adatvédelmi tájékoztató elfogadása kötelező'
    setErrors(e)
    return Object.keys(e).length === 0
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (!validate()) return
    setLoading(true)
    try {
      const deviceFingerprint = await generateFingerprint().catch(() => undefined)
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: form.email,
          password: form.password,
          name: form.name,
          deviceFingerprint,
          mfaOptIn,
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        setErrors({ form: data.error || 'Regisztrációs hiba' })
        return
      }
      setRegisteredEmail(data.email || form.email)
      setSuccess(true)
    } catch {
      setErrors({ form: 'Hálózati hiba. Kérjük próbálja újra.' })
    } finally {
      setLoading(false)
    }
  }

  const f = (name: string) => ({
    value: form[name as keyof typeof form],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [name]: e.target.value }),
    className: `input${errors[name] ? ' input-error' : ''}`,
  })

  if (success) {
    return (
      <div style={{ textAlign: 'center', padding: '0.5rem 0' }}>
        <div style={{ marginBottom: '1rem', display: 'flex', justifyContent: 'center', color: AUTH_SUCCESS_TEXT }}>
          <Icon name="check-circle" size={56} strokeWidth={1.5} />
        </div>
        <h1 style={{ fontFamily: 'var(--font-display)', fontSize: '1.4rem', marginBottom: '0.5rem' }}>
          Sikeres regisztráció!
        </h1>
        <p style={{ color: 'var(--text2)', fontSize: '0.9rem', marginBottom: '0.5rem' }}>
          Megerősítő emailt küldtünk{registeredEmail ? ' a(z) ' : ' '}
          {registeredEmail && <strong>{registeredEmail}</strong>} címre.
        </p>
        <p style={{ color: 'var(--text3)', fontSize: '0.8125rem', marginBottom: '1.5rem', lineHeight: 1.6 }}>
          Kattintson a levélben lévő linkre a fiók aktiválásához. A link 24 óráig érvényes –
          ha nem látja, ellenőrizze a spam mappát is.
        </p>

        <button
          onClick={() => router.push(`/verify-email-pending?email=${encodeURIComponent(registeredEmail)}`)}
          className="btn btn-primary btn-full"
          style={{ marginBottom: '0.75rem' }}
        >
          Megértettem
        </button>

        <p style={{ fontSize: '0.8125rem', color: 'var(--text3)', lineHeight: 1.6 }}>
          Az aktiválás nem kötelező –{' '}
          <LinkButton onClick={() => onSwitchToLogin(registeredEmail)}>most is bejelentkezhet</LinkButton>.
        </p>
      </div>
    )
  }

  return (
    <>
      <h1 style={{ fontFamily: 'var(--font-display)', fontSize: '1.5rem', marginBottom: '0.25rem' }}>
        Ingyenes regisztráció
      </h1>
      <p style={{ color: 'var(--text2)', fontSize: '0.875rem', marginBottom: '1.5rem' }}>
        30 napos próbaidőszak – bankkártya nélkül
      </p>

      {/* Trial badge */}
      <div style={{
        background: AUTH_SUCCESS_BG,
        border: `1px solid ${AUTH_SUCCESS_BORDER}`,
        borderRadius: 'var(--radius-sm)',
        padding: '0.6rem 0.9rem',
        fontSize: '0.8125rem',
        color: AUTH_SUCCESS_TEXT,
        fontWeight: 600,
        marginBottom: '1.25rem',
        display: 'flex',
        alignItems: 'center',
        gap: '0.5rem',
      }}>
        <Icon name="check" size={14} strokeWidth={3} />
        30 nap ingyenes próba · Minden funkció elérhető · Nincs kötöttség
      </div>

      {errors.form && <div className="alert alert-error mb-4">{errors.form}</div>}

      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '0.875rem' }}>
        <div className="form-group">
          <label className="label">Neve *</label>
          <input type="text" placeholder="Kovács János" autoComplete="name" {...f('name')} />
          {errors.name && <div className="field-error">{errors.name}</div>}
        </div>

        <div className="form-group">
          <label className="label">Email cím *</label>
          <input type="email" placeholder="nev@szerviz.hu" autoComplete="email" {...f('email')} />
          {errors.email && <div className="field-error">{errors.email}</div>}
        </div>

        <div className="form-group">
          <label className="label">Jelszó *</label>
          <input type="password" placeholder="Min. 6 karakter" autoComplete="new-password" minLength={6} {...f('password')} />
          {errors.password && <div className="field-error">{errors.password}</div>}
          <div style={{ fontSize: '0.75rem', color: 'var(--text3)', marginTop: '0.25rem' }}>
            Legalább 6 karakter
          </div>
        </div>

        <div className="form-group">
          <label className="label">Jelszó megerősítése *</label>
          <input type="password" placeholder="Jelszó újra" autoComplete="new-password" {...f('passwordConfirm')} />
          {errors.passwordConfirm && <div className="field-error">{errors.passwordConfirm}</div>}
        </div>

        <div className="form-group" style={{ marginTop: '0.25rem' }}>
          <label style={{ display: 'flex', alignItems: 'flex-start', gap: '0.5rem', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={aszf}
              onChange={e => setAszf(e.target.checked)}
              style={{ marginTop: '2px', flexShrink: 0, accentColor: AUTH_ACCENT }}
            />
            <span style={{ fontSize: '0.8125rem', color: 'var(--text3)', lineHeight: 1.5 }}>
              Elfogadom az{' '}
              <a href="/aszf" target="_blank" rel="noopener noreferrer" style={{ color: AUTH_ACCENT_LINK }}>ÁSZF</a>-et
              {' '}és az{' '}
              <a href="/adatvedelem" target="_blank" rel="noopener noreferrer" style={{ color: AUTH_ACCENT_LINK }}>Adatvédelmi tájékoztatót</a>
            </span>
          </label>
          {errors.aszf && <div className="field-error">{errors.aszf}</div>}
        </div>

        <div className="form-group" style={{ marginTop: '-0.5rem' }}>
          <label style={{ display: 'flex', alignItems: 'flex-start', gap: '0.5rem', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={mfaOptIn}
              onChange={e => setMfaOptIn(e.target.checked)}
              style={{ marginTop: '2px', flexShrink: 0, accentColor: AUTH_ACCENT }}
            />
            <span style={{ fontSize: '0.8125rem', color: 'var(--text3)', lineHeight: 1.5 }}>
              Szeretném bekapcsolni a kétfaktoros hitelesítést (MFA) — az első bejelentkezés után beállíthatom.
            </span>
          </label>
        </div>

        <button type="submit" className="btn btn-primary btn-full" disabled={loading} style={{ marginTop: '0.25rem' }}>
          {loading ? 'Regisztráció...' : 'Regisztráció – próba kezdése'}
        </button>
      </form>

      <div className="divider" style={{ marginTop: '1rem' }}>vagy</div>

      <p style={{ textAlign: 'center', fontSize: '0.875rem', color: 'var(--text2)' }}>
        Már van fiókja? <LinkButton onClick={() => onSwitchToLogin()}>Bejelentkezés</LinkButton>
      </p>
    </>
  )
}
