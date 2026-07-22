'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import Icon from '@/app/_components/Icon'

const DISMISS_KEY = 'mfa-nudge-dismissed'

// Opcionális, kihagyható MFA-felajánlás a dashboardon. Csak akkor jelenik meg, ha a
// felhasználónak még NINCS bekapcsolt MFA-ja (és korábban nem zárta be). Az enrollment a
// Beállítások panelen történik (újrahasznosított végpontok).
export default function MfaNudge() {
  const [show, setShow] = useState(false)

  useEffect(() => {
    if (typeof window !== 'undefined' && localStorage.getItem(DISMISS_KEY) === '1') return
    fetch('/api/auth/mfa/status')
      .then(r => (r.ok ? r.json() : null))
      .then(d => { if (d && !d.totpEnabled && !d.smsEnabled) setShow(true) })
      .catch(() => {})
  }, [])

  if (!show) return null

  function dismiss() {
    try { localStorage.setItem(DISMISS_KEY, '1') } catch { /* ignore */ }
    setShow(false)
  }

  return (
    <div
      className="card mb-6"
      style={{
        display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap',
        borderColor: 'var(--border2)', background: 'var(--accent-soft)',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flex: 1, minWidth: 240 }}>
        <span className="icon-box icon-box-sm" style={{ color: 'var(--accent)', flexShrink: 0 }}>
          <Icon name="shield" size={16} />
        </span>
        <div>
          <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>Védd a fiókodat kétfaktoros hitelesítéssel</div>
          <div style={{ fontSize: '0.8125rem', color: 'var(--text2)' }}>
            Authenticator app vagy SMS-kód — pár perc, és sokkal biztonságosabb a belépés.
          </div>
        </div>
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <Link href="/dashboard/beallitasok" className="btn btn-primary btn-sm">Beállítom</Link>
        <button type="button" className="btn btn-ghost btn-sm" onClick={dismiss}>Később</button>
      </div>
    </div>
  )
}
