'use client'

import { useEffect, useState, useCallback } from 'react'
import { sanitizePhone } from '@/lib/inputSanitize'

interface ShopInfo { szervizNev: string; szervizTelefon: string | null }

const MONTHS = ['január', 'február', 'március', 'április', 'május', 'június', 'július', 'augusztus', 'szeptember', 'október', 'november', 'december']
const NAPOK = ['vasárnap', 'hétfő', 'kedd', 'szerda', 'csütörtök', 'péntek', 'szombat']

function todayStr() {
  const d = new Date()
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`
}
function prettyDate(ds: string) {
  const d = new Date(ds + 'T00:00:00.000Z')
  return `${d.getUTCFullYear()}. ${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}., ${NAPOK[d.getUTCDay()]}`
}

export default function PublicBookingClient({ token }: { token: string }) {
  const [shop, setShop] = useState<ShopInfo | null>(null)
  const [notFound, setNotFound] = useState(false)

  const [date, setDate] = useState(todayStr())
  const [slots, setSlots] = useState<string[]>([])
  const [slotsLoading, setSlotsLoading] = useState(false)
  const [open, setOpen] = useState(true)
  const [ido, setIdo] = useState('')

  const [nev, setNev] = useState('')
  const [email, setEmail] = useState('')
  const [telefon, setTelefon] = useState('')
  const [rendszam, setRendszam] = useState('')
  const [megjegyzes, setMegjegyzes] = useState('')

  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [done, setDone] = useState(false)

  useEffect(() => {
    fetch(`/api/public/booking/${token}`)
      .then(async r => { if (!r.ok) throw new Error('nf'); return r.json() })
      .then((d: ShopInfo) => setShop(d))
      .catch(() => setNotFound(true))
  }, [token])

  const loadSlots = useCallback(async (d: string) => {
    setSlotsLoading(true); setIdo('')
    try {
      const r = await fetch(`/api/public/booking/${token}/slots?date=${d}`)
      const data = await r.json()
      setOpen(!!data.open)
      setSlots(Array.isArray(data.freeSlots) ? data.freeSlots : [])
    } catch { setSlots([]); setOpen(false) }
    finally { setSlotsLoading(false) }
  }, [token])

  useEffect(() => { if (shop) loadSlots(date) }, [shop, date, loadSlots])

  async function submit() {
    setErr(null)
    if (!ido) { setErr('Válasszon időpontot.'); return }
    if (nev.trim().length < 2) { setErr('Adja meg a nevét.'); return }
    if (!email && !telefon) { setErr('Email vagy telefonszám megadása szükséges a visszaigazoláshoz.'); return }
    setSaving(true)
    try {
      const r = await fetch(`/api/public/booking/${token}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ugyfelNev: nev.trim(),
          ugyfelEmail: email || undefined,
          ugyfelTelefon: telefon || undefined,
          rendszam: rendszam || undefined,
          megjegyzes: megjegyzes || undefined,
          datum: date,
          ido,
        }),
      })
      const data = await r.json()
      if (!r.ok) { setErr(data.error || 'Hiba történt.'); if (r.status === 409) loadSlots(date); return }
      setDone(true)
    } catch { setErr('Hálózati hiba. Próbálja újra.') }
    finally { setSaving(false) }
  }

  const wrap: React.CSSProperties = {
    minHeight: '100dvh', background: 'var(--bg)', color: 'var(--text)',
    display: 'flex', justifyContent: 'center', padding: '1.5rem 1rem',
    fontFamily: 'var(--font-body, sans-serif)',
  }
  const card: React.CSSProperties = {
    width: '100%', maxWidth: 520, background: 'var(--card)', border: '1px solid var(--border)',
    borderRadius: 16, padding: '1.5rem', boxShadow: '0 8px 40px rgba(0,0,0,0.18)', height: 'fit-content',
  }

  if (notFound) {
    return (
      <div style={wrap}>
        <div style={card}>
          <h1 style={{ fontSize: '1.1rem', marginBottom: '0.5rem' }}>A foglaló oldal nem elérhető</h1>
          <p style={{ color: 'var(--text2)', fontSize: '0.9rem' }}>
            Lehet, hogy a link már nem érvényes. Kérjük, vegye fel a kapcsolatot a szervizzel telefonon.
          </p>
        </div>
      </div>
    )
  }
  if (!shop) {
    return <div style={wrap}><div style={card}><p style={{ color: 'var(--text2)' }}>Betöltés…</p></div></div>
  }

  if (done) {
    return (
      <div style={wrap}>
        <div style={{ ...card, textAlign: 'center' }}>
          <div style={{ width: 64, height: 64, borderRadius: '50%', background: 'var(--success-bg, rgba(16,185,129,0.15))', color: 'var(--success, #10b981)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 1rem', fontSize: 32 }}>✓</div>
          <h1 style={{ fontSize: '1.25rem', marginBottom: '0.5rem' }}>Foglalás rögzítve!</h1>
          <p style={{ color: 'var(--text2)', fontSize: '0.92rem', lineHeight: 1.6 }}>
            <strong style={{ color: 'var(--text)' }}>{prettyDate(date)} {ido}</strong><br />
            {shop.szervizNev}
            {email ? <><br />Visszaigazolót küldtünk a megadott email címre.</> : null}
          </p>
        </div>
      </div>
    )
  }

  const inputStyle: React.CSSProperties = {
    width: '100%', padding: '0.7rem 0.8rem', borderRadius: 9, border: '1px solid var(--border)',
    background: 'var(--surface, var(--card))', color: 'var(--text)', fontSize: '0.95rem', outline: 'none',
  }
  const labelStyle: React.CSSProperties = { fontSize: '0.78rem', color: 'var(--text2)', fontWeight: 600, display: 'block', marginBottom: 5 }

  return (
    <div style={wrap}>
      <div style={card}>
        <div style={{ marginBottom: '1.25rem' }}>
          <div style={{ fontSize: '0.72rem', letterSpacing: 2, textTransform: 'uppercase', color: 'var(--accent, #2dd4bf)', fontWeight: 700, marginBottom: 4 }}>Időpontfoglalás</div>
          <h1 style={{ fontSize: '1.4rem', fontWeight: 700 }}>{shop.szervizNev}</h1>
          {shop.szervizTelefon && <div style={{ color: 'var(--text2)', fontSize: '0.85rem', marginTop: 2 }}>{shop.szervizTelefon}</div>}
        </div>

        <div style={{ marginBottom: '1rem' }}>
          <label style={labelStyle}>Nap</label>
          <input type="date" style={inputStyle} value={date} min={todayStr()} onChange={e => setDate(e.target.value)} />
          <div style={{ fontSize: '0.8rem', color: 'var(--text2)', marginTop: 4 }}>{prettyDate(date)}</div>
        </div>

        <div style={{ marginBottom: '1rem' }}>
          <label style={labelStyle}>Szabad időpontok</label>
          {slotsLoading ? (
            <div style={{ color: 'var(--text2)', fontSize: '0.85rem', padding: '0.5rem 0' }}>Betöltés…</div>
          ) : !open ? (
            <div style={{ color: 'var(--text2)', fontSize: '0.85rem', padding: '0.5rem 0' }}>Erre a napra nincs nyitvatartás. Válasszon másik napot.</div>
          ) : slots.length === 0 ? (
            <div style={{ color: 'var(--text2)', fontSize: '0.85rem', padding: '0.5rem 0' }}>Erre a napra nincs szabad időpont.</div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(72px, 1fr))', gap: 8 }}>
              {slots.map(s => (
                <button key={s} type="button" onClick={() => setIdo(s)}
                  style={{
                    padding: '0.55rem 0', borderRadius: 8, cursor: 'pointer', fontWeight: 700, fontSize: '0.9rem',
                    border: `1px solid ${ido === s ? 'var(--accent, #2dd4bf)' : 'var(--border)'}`,
                    background: ido === s ? 'var(--accent, #2dd4bf)' : 'transparent',
                    color: ido === s ? '#fff' : 'var(--text)',
                  }}>{s}</button>
              ))}
            </div>
          )}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.7rem', marginBottom: '1rem' }}>
          <div><label style={labelStyle}>Név *</label><input style={inputStyle} value={nev} onChange={e => setNev(e.target.value)} placeholder="Kovács János" /></div>
          <div><label style={labelStyle}>Email</label><input type="email" style={inputStyle} value={email} onChange={e => setEmail(e.target.value)} placeholder="email@..." /></div>
          <div><label style={labelStyle}>Telefon</label><input type="tel" inputMode="tel" style={inputStyle} value={telefon} onChange={e => setTelefon(sanitizePhone(e.target.value))} placeholder="+36..." /></div>
          <div><label style={labelStyle}>Rendszám</label><input style={{ ...inputStyle, textTransform: 'uppercase' }} value={rendszam} onChange={e => setRendszam(e.target.value)} placeholder="ABC-123" /></div>
          <div><label style={labelStyle}>Megjegyzés</label><input style={inputStyle} value={megjegyzes} onChange={e => setMegjegyzes(e.target.value)} placeholder="Pl. milyen problémával jön" /></div>
        </div>

        {err && <div style={{ background: 'var(--error-bg, rgba(239,68,68,0.12))', color: 'var(--error, #ef4444)', padding: '0.6rem 0.8rem', borderRadius: 8, fontSize: '0.85rem', marginBottom: '0.8rem' }}>{err}</div>}

        <button type="button" onClick={submit} disabled={saving || !ido}
          style={{
            width: '100%', padding: '0.85rem', borderRadius: 9, border: 'none', cursor: saving || !ido ? 'default' : 'pointer',
            background: !ido ? 'var(--border2, #334155)' : 'var(--accent, #2dd4bf)', color: '#fff', fontWeight: 700, fontSize: '0.95rem',
            opacity: saving ? 0.7 : 1,
          }}>
          {saving ? 'Foglalás…' : ido ? `Időpont foglalása – ${ido}` : 'Válasszon időpontot'}
        </button>
      </div>
    </div>
  )
}
