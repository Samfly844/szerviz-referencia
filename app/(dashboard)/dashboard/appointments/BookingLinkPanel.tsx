'use client'

import { useState, useEffect } from 'react'
import Icon from '@/app/_components/Icon'

/**
 * Nyilvános online foglaló be-/kikapcsolása + link megosztása.
 * Korábban az Időpontok oldalon volt; áthelyezve a Beállításokba.
 * (Később önálló oldallá bővítendő, amely a dashboarddal kommunikál.)
 */
export default function BookingLinkPanel() {
  const [bookingUrl, setBookingUrl] = useState<string | null>(null)
  const [bookingBusy, setBookingBusy] = useState(false)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    fetch('/api/appointments/booking-link')
      .then(r => r.json())
      .then(d => setBookingUrl(d?.url ?? null))
      .catch(() => {})
  }, [])

  async function enableBooking() {
    setBookingBusy(true)
    try {
      const r = await fetch('/api/appointments/booking-link', { method: 'POST' })
      const d = await r.json()
      setBookingUrl(d?.url ?? null)
    } catch { /* ignore */ }
    finally { setBookingBusy(false) }
  }
  async function disableBooking() {
    if (!window.confirm('Biztos kikapcsolja a nyilvános foglalót? A jelenlegi link érvénytelen lesz.')) return
    setBookingBusy(true)
    try {
      await fetch('/api/appointments/booking-link', { method: 'DELETE' })
      setBookingUrl(null)
    } catch { /* ignore */ }
    finally { setBookingBusy(false) }
  }
  function copyBooking() {
    if (!bookingUrl) return
    navigator.clipboard?.writeText(bookingUrl).then(() => {
      setCopied(true); setTimeout(() => setCopied(false), 2000)
    }).catch(() => {})
  }

  return (
    <div className="card" style={{ marginBottom: '1.25rem', display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
      <span style={{ color: 'var(--accent)', display: 'inline-flex' }}><Icon name="send" size={18} /></span>
      <div style={{ flex: 1, minWidth: 180 }}>
        <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: '0.92rem' }}>Nyilvános online foglaló</div>
        <div style={{ fontSize: '0.8rem', color: 'var(--text2)' }}>
          {bookingUrl ? 'Ossza meg ezt a linket — ügyfelei maguk foglalhatnak a szabad időpontokra.' : 'Kapcsolja be, hogy ügyfelei online foglalhassanak.'}
        </div>
        {bookingUrl && (
          <div title={bookingUrl} style={{ marginTop: 6, fontFamily: 'monospace', fontSize: '0.8rem', color: 'var(--text)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 360, background: 'var(--bg2)', padding: '0.4rem 0.6rem', borderRadius: 6 }}>
            {bookingUrl}
          </div>
        )}
      </div>
      {bookingUrl ? (
        <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
          <button className="btn btn-primary btn-sm" onClick={copyBooking}>{copied ? 'Másolva ✓' : 'Link másolása'}</button>
          <a className="btn btn-ghost btn-sm" href={bookingUrl} target="_blank" rel="noopener noreferrer">Megnyitás</a>
          <button className="btn btn-ghost btn-sm" onClick={disableBooking} disabled={bookingBusy} style={{ color: 'var(--error, #e53e3e)' }}>Kikapcsol</button>
        </div>
      ) : (
        <button className="btn btn-primary btn-sm" onClick={enableBooking} disabled={bookingBusy}>
          {bookingBusy ? '...' : 'Foglaló bekapcsolása'}
        </button>
      )}
    </div>
  )
}
