'use client'

import { useEffect, useState } from 'react'

interface Appt {
  datum: string
  statusz: string
  rendszam: string | null
  szervizNev: string
  szervizTelefon: string | null
  mult: boolean
}

const NAPOK = ['vasárnap', 'hétfő', 'kedd', 'szerda', 'csütörtök', 'péntek', 'szombat']
const MONTHS = ['január', 'február', 'március', 'április', 'május', 'június', 'július', 'augusztus', 'szeptember', 'október', 'november', 'december']

function pretty(iso: string) {
  const d = new Date(iso)
  return `${d.getUTCFullYear()}. ${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}., ${NAPOK[d.getUTCDay()]} ${iso.slice(11, 16)}`
}

export default function ManageAppointmentClient({ token }: { token: string }) {
  const [appt, setAppt] = useState<Appt | null>(null)
  const [notFound, setNotFound] = useState(false)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const [confirmed, setConfirmed] = useState(false)

  useEffect(() => {
    fetch(`/api/public/appointment/${token}`)
      .then(async r => { if (!r.ok) throw new Error('nf'); return r.json() })
      .then((d: Appt) => setAppt(d))
      .catch(() => setNotFound(true))
  }, [token])

  async function act(action: 'confirm' | 'cancel') {
    if (action === 'cancel' && !window.confirm('Biztosan lemondja az időpontot?')) return
    setBusy(true); setMsg(null)
    try {
      const r = await fetch(`/api/public/appointment/${token}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      })
      const d = await r.json()
      if (!r.ok) { setMsg(d.error || 'Hiba történt.'); return }
      if (action === 'cancel') { setAppt(a => a ? { ...a, statusz: 'lemondott' } : a) }
      else setConfirmed(true)
    } catch { setMsg('Hálózati hiba.') }
    finally { setBusy(false) }
  }

  const wrap: React.CSSProperties = {
    minHeight: '100dvh', background: 'var(--bg)', color: 'var(--text)',
    display: 'flex', justifyContent: 'center', alignItems: 'flex-start', padding: '2rem 1rem',
    fontFamily: 'var(--font-body, sans-serif)',
  }
  const card: React.CSSProperties = {
    width: '100%', maxWidth: 460, background: 'var(--card)', border: '1px solid var(--border)',
    borderRadius: 16, padding: '1.75rem', boxShadow: '0 8px 40px rgba(0,0,0,0.18)',
  }

  if (notFound) return <div style={wrap}><div style={card}><h1 style={{ fontSize: '1.1rem' }}>Az időpont nem található</h1><p style={{ color: 'var(--text2)', fontSize: '0.9rem', marginTop: 8 }}>A link érvénytelen vagy lejárt.</p></div></div>
  if (!appt) return <div style={wrap}><div style={card}><p style={{ color: 'var(--text2)' }}>Betöltés…</p></div></div>

  const cancelled = appt.statusz === 'lemondott'

  return (
    <div style={wrap}>
      <div style={card}>
        <div style={{ fontSize: '0.72rem', letterSpacing: 2, textTransform: 'uppercase', color: 'var(--accent, #2dd4bf)', fontWeight: 700, marginBottom: 6 }}>Foglalt időpont</div>
        <div style={{ fontSize: '1.3rem', fontWeight: 700, marginBottom: 4 }}>{pretty(appt.datum)}</div>
        <div style={{ color: 'var(--text2)', fontSize: '0.9rem', marginBottom: 4 }}>{appt.szervizNev}{appt.szervizTelefon ? ` · ${appt.szervizTelefon}` : ''}</div>
        {appt.rendszam && <div style={{ color: 'var(--text2)', fontSize: '0.9rem' }}>Rendszám: <strong style={{ color: 'var(--text)' }}>{appt.rendszam}</strong></div>}

        <div style={{ marginTop: '1.5rem' }}>
          {cancelled ? (
            <div style={{ background: 'var(--error-bg, rgba(239,68,68,0.12))', color: 'var(--error, #ef4444)', padding: '0.8rem 1rem', borderRadius: 10, fontSize: '0.92rem', fontWeight: 600, textAlign: 'center' }}>
              Ez az időpont le lett mondva.
            </div>
          ) : confirmed ? (
            <div style={{ background: 'var(--success-bg, rgba(16,185,129,0.12))', color: 'var(--success, #10b981)', padding: '0.8rem 1rem', borderRadius: 10, fontSize: '0.92rem', fontWeight: 600, textAlign: 'center' }}>
              Köszönjük, az időpontot megerősítette! Várjuk a megadott időpontban.
            </div>
          ) : appt.mult ? (
            <div style={{ color: 'var(--text2)', fontSize: '0.9rem', textAlign: 'center' }}>Ez az időpont már elmúlt.</div>
          ) : (
            <>
              {msg && <div style={{ background: 'var(--error-bg, rgba(239,68,68,0.12))', color: 'var(--error, #ef4444)', padding: '0.6rem 0.8rem', borderRadius: 8, fontSize: '0.85rem', marginBottom: '0.8rem' }}>{msg}</div>}
              <button type="button" onClick={() => act('confirm')} disabled={busy}
                style={{ width: '100%', padding: '0.85rem', borderRadius: 9, border: 'none', cursor: 'pointer', background: 'var(--accent, #2dd4bf)', color: '#fff', fontWeight: 700, fontSize: '0.95rem', marginBottom: '0.6rem', opacity: busy ? 0.7 : 1 }}>
                Megérkezem — időpont megerősítése
              </button>
              <button type="button" onClick={() => act('cancel')} disabled={busy}
                style={{ width: '100%', padding: '0.75rem', borderRadius: 9, border: '1px solid var(--border)', cursor: 'pointer', background: 'transparent', color: 'var(--error, #ef4444)', fontWeight: 600, fontSize: '0.9rem' }}>
                Sajnos nem tudok jönni — lemondás
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
