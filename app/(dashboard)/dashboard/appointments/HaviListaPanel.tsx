'use client'

import { useState, useEffect, useCallback } from 'react'
import Link from 'next/link'
import Icon from '@/app/_components/Icon'

interface Lift { id: string; nev: string }
interface Appt {
  id: string
  ugyfelNev: string
  ugyfelTelefon: string | null
  rendszam: string | null
  datum: string
  statusz: string
  liftId: string | null
  createdByName?: string | null
}

const MONTHS = ['Január', 'Február', 'Március', 'Április', 'Május', 'Június', 'Július', 'Augusztus', 'Szeptember', 'Október', 'November', 'December']
const STATUSZ_BADGE: Record<string, [string, string]> = {
  foglalt: ['badge-kikulve', 'Foglalt'],
  elvegzett: ['badge-elfogadva', 'Elvégzett'],
  lemondott: ['badge-elutasitva', 'Lemondott'],
  meg_nem_jelent: ['badge-uj', 'Nem jelent meg'],
}

/**
 * Havi időpont-áttekintő. Önálló panel a Beállítások oldalon.
 * Szerkesztés az Időpontok oldalon történik (ott él a foglaló modal).
 */
export default function HaviListaPanel() {
  const now = new Date()
  const [year, setYear] = useState(now.getUTCFullYear())
  const [month, setMonth] = useState(now.getUTCMonth() + 1)
  const [appts, setAppts] = useState<Appt[]>([])
  const [lifts, setLifts] = useState<Lift[]>([])
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    fetch('/api/appointments/lifts')
      .then(r => r.json())
      .then(d => { if (Array.isArray(d)) setLifts(d) })
      .catch(() => {})
  }, [])

  const fetchMonth = useCallback(async (y: number, m: number) => {
    setLoading(true)
    try {
      const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate()
      const from = `${y}-${String(m).padStart(2, '0')}-01`
      const to = `${y}-${String(m).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`
      const res = await fetch(`/api/appointments?from=${from}&to=${to}`)
      if (!res.ok) { setAppts([]); return }
      const data = await res.json()
      setAppts(Array.isArray(data) ? data : [])
    } catch { /* ignore */ }
    finally { setLoading(false) }
  }, [])

  useEffect(() => { fetchMonth(year, month) }, [year, month, fetchMonth])

  return (
    <div className="card">
      <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, marginBottom: '0.25rem', display: 'flex', alignItems: 'center', gap: 8 }}>
        <Icon name="calendar" size={18} /> Havi lista
      </div>
      <div style={{ fontSize: '0.8125rem', color: 'var(--text2)', marginBottom: '1rem' }}>
        {MONTHS[month - 1]} {year} — {appts.length} időpont
      </div>

      {/* Hónap nav */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '1rem' }}>
        <button onClick={() => { if (month === 1) { setYear(y => y - 1); setMonth(12) } else setMonth(m => m - 1) }} className="btn btn-ghost btn-sm" aria-label="Előző hónap"><Icon name="arrow-left" size={13} /></button>
        <span style={{ fontWeight: 600, fontSize: '0.9rem' }}>{MONTHS[month - 1]} {year}</span>
        <button onClick={() => { if (month === 12) { setYear(y => y + 1); setMonth(1) } else setMonth(m => m + 1) }} className="btn btn-ghost btn-sm" aria-label="Következő hónap"><Icon name="arrow-right" size={13} /></button>
        {loading && <span style={{ fontSize: '0.8rem', color: 'var(--text2)' }}>...</span>}
      </div>

      {appts.length === 0 ? (
        <div style={{ textAlign: 'center', color: 'var(--text2)', padding: '1.5rem 1rem', fontSize: '0.875rem' }}>Nincs időpont ebben a hónapban.</div>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Időpont</th>
                <th>Ügyfél</th>
                <th>Rendszám</th>
                <th>Emelő</th>
                <th>Státusz</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {appts.map(a => {
                const [cls, lbl] = STATUSZ_BADGE[a.statusz] ?? ['badge-uj', a.statusz]
                const liftNev = a.liftId ? (lifts.find(l => l.id === a.liftId)?.nev ?? '–') : '–'
                const ds = new Date(a.datum).toLocaleDateString('hu-HU', { timeZone: 'UTC', month: 'short', day: 'numeric' })
                return (
                  <tr key={a.id}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{a.datum.slice(11, 16)}</div>
                      <div style={{ color: 'var(--text2)', fontSize: '0.8rem' }}>{ds}</div>
                    </td>
                    <td>
                      <div>{a.ugyfelNev}</div>
                      {a.ugyfelTelefon && <div style={{ color: 'var(--text2)', fontSize: '0.8rem' }}>{a.ugyfelTelefon}</div>}
                      {a.createdByName && <div style={{ color: 'var(--text2)', fontSize: '0.75rem' }}>Rögzítette: {a.createdByName}</div>}
                    </td>
                    <td style={{ fontFamily: 'var(--font-display)', letterSpacing: 1, fontSize: '0.875rem' }}>{a.rendszam || '–'}</td>
                    <td style={{ fontSize: '0.875rem', color: 'var(--text2)' }}>{liftNev}</td>
                    <td><span className={`badge ${cls}`}>{lbl}</span></td>
                    <td>
                      <Link href={`/dashboard/appointments?date=${a.datum.slice(0, 10)}`} className="btn btn-ghost btn-sm">Megnyitás</Link>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
