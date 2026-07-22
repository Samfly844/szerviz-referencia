'use client'

import { useState } from 'react'
import Icon from '@/app/_components/Icon'
import ValaszPopup from './ValaszPopup'

interface Props {
  id: string
  token: string
  valasz: 'elfogadva' | 'elutasitva'
  rendszam: string
}

// Megerősítő lépés: az email-link CSAK ide navigál (GET, nincs mutáció).
// A tényleges válasz csak a gomb megnyomására, POST-tal megy ki — így a
// link-prefetch / email-scanner nem tud automatikusan elfogadni/elutasítani.
export default function ValaszConfirm({ id, token, valasz, rendszam }: Props) {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState<{ elfogadva: boolean; marValaszolt: boolean } | null>(null)

  const elfogad = valasz === 'elfogadva'
  const accent = elfogad ? '#16a34a' : '#dc2626'
  const accentLight = elfogad ? 'rgba(22,163,74,0.08)' : 'rgba(220,38,38,0.08)'

  async function submit() {
    setLoading(true)
    setError('')
    try {
      const res = await fetch('/api/public/felvetel-valasz', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, token, valasz }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setError(data.error || 'Hiba történt. Kérjük, próbálja újra.')
        setLoading(false)
        return
      }
      setDone({ elfogadva: data.statusz === 'elfogadva', marValaszolt: !!data.alreadyResponded })
    } catch {
      setError('Hálózati hiba. Kérjük, próbálja újra.')
      setLoading(false)
    }
  }

  if (done) {
    return <ValaszPopup elfogadva={done.elfogadva} rendszam={rendszam} marValaszolt={done.marValaszolt} />
  }

  return (
    <div data-theme="light" style={{
      minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center',
      background: 'var(--bg)', color: 'var(--text)', padding: '1rem',
      fontFamily: 'var(--font-body)',
    }}>
      <div style={{
        background: 'var(--surface)', border: '1px solid var(--border)',
        borderRadius: 'var(--radius-xl)', padding: '2.5rem 2rem',
        boxShadow: 'var(--shadow-lg)', maxWidth: 400, width: '100%', textAlign: 'center',
      }}>
        <div style={{
          width: 72, height: 72, borderRadius: '50%', background: accentLight,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          color: elfogad ? 'var(--success)' : 'var(--error)', margin: '0 auto 1.25rem',
        }}>
          <Icon name={elfogad ? 'check-circle' : 'x-circle'} size={40} strokeWidth={1.7} />
        </div>

        <h1 style={{ fontFamily: 'var(--font-display)', margin: '0 0 0.5rem', fontSize: '1.35rem', fontWeight: 700, color: 'var(--text)' }}>
          {elfogad ? 'Elfogadja az ajánlatot?' : 'Elutasítja az ajánlatot?'}
        </h1>

        {rendszam && (
          <p style={{ margin: '0 0 0.5rem', color: 'var(--text2)', fontSize: '0.9rem' }}>
            Rendszám: <strong style={{ color: 'var(--text)', letterSpacing: '0.5px' }}>{rendszam}</strong>
          </p>
        )}

        <p style={{ color: 'var(--text2)', fontSize: '0.875rem', margin: '0 0 1.75rem', lineHeight: 1.6 }}>
          A megerősítéshez kérjük, nyomja meg az alábbi gombot.
        </p>

        {error && (
          <p style={{ color: 'var(--error)', fontSize: '0.85rem', margin: '0 0 1rem' }}>{error}</p>
        )}

        <button
          onClick={submit}
          disabled={loading}
          style={{
            width: '100%', padding: '0.85rem 1rem', borderRadius: 'var(--radius)',
            border: 'none', cursor: loading ? 'default' : 'pointer', color: '#fff',
            background: accent, fontWeight: 700, fontSize: '0.95rem',
            opacity: loading ? 0.7 : 1, fontFamily: 'var(--font-body)',
          }}
        >
          {loading ? 'Feldolgozás…' : elfogad ? 'Igen, elfogadom' : 'Igen, elutasítom'}
        </button>
      </div>
    </div>
  )
}
