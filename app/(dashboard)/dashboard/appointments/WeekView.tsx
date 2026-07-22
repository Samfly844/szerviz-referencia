'use client'

import { useState, useEffect, useCallback, useRef, FormEvent } from 'react'
import { createPortal } from 'react-dom'
import Link from 'next/link'
import Icon from '@/app/_components/Icon'
import { sanitizePhone } from '@/lib/inputSanitize'

interface Appt {
  id: string
  ugyfelNev: string
  rendszam: string | null
  datum: string
  statusz: string
  idotartamPerc: number
}
interface WorkingHour { nap: number; kezdes: string; vege: string; aktiv: boolean; slotPerc: number }
interface Lift { id: string; nev: string }
interface AutoLite { id: string; rendszam: string; marka: string; tipus: string; ugyfelNev: string | null; ugyfelEmail: string | null; ugyfelTelefon: string | null }

const NAP_ROVID = ['Hétfő', 'Kedd', 'Szerda', 'Csüt', 'Péntek', 'Szo', 'Vas']
const MONTHS = ['jan', 'feb', 'márc', 'ápr', 'máj', 'jún', 'júl', 'aug', 'szep', 'okt', 'nov', 'dec']
const STATUSZ_SZIN: Record<string, string> = {
  foglalt: 'var(--accent, #2dd4bf)',
  elvegzett: 'var(--success, #10b981)',
  lemondott: 'var(--text3, #64748b)',
  meg_nem_jelent: 'var(--warning, #f59e0b)',
}
const DURATION_OPTIONS = [30, 60, 90, 120, 180, 240, 360, 480]
function durLabel(p: number) {
  if (p < 60) return `${p} perc`
  return p % 60 === 0 ? `${p / 60} óra` : `${Math.floor(p / 60)},5 óra`
}

function pad(n: number) { return String(n).padStart(2, '0') }
function ymd(d: Date) { return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}` }
function genRows(kezdes: string, vege: string, perc: number) {
  const [sh, sm] = kezdes.split(':').map(Number)
  const [eh, em] = vege.split(':').map(Number)
  const out: string[] = []
  for (let m = sh * 60 + sm; m < eh * 60 + em; m += perc) out.push(`${pad(Math.floor(m / 60))}:${pad(m % 60)}`)
  return out
}
function weekMonday(d: Date) {
  const r = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()))
  const dow = (r.getUTCDay() + 6) % 7
  r.setUTCDate(r.getUTCDate() - dow)
  return r
}

export default function WeekView({ onChanged }: { onChanged?: () => void }) {
  const [monday, setMonday] = useState(() => weekMonday(new Date()))
  const [appts, setAppts] = useState<Appt[]>([])
  const [hours, setHours] = useState<WorkingHour[]>([])
  const [loading, setLoading] = useState(false)
  const [dragId, setDragId] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)

  // Foglalás modal
  const [lifts, setLifts] = useState<Lift[]>([])
  const [autos, setAutos] = useState<AutoLite[]>([])
  const [bk, setBk] = useState<{ dayStr: string; time: string } | null>(null)
  const [bkLiftId, setBkLiftId] = useState('')
  const [bkIdotartam, setBkIdotartam] = useState(60)
  const [bkNev, setBkNev] = useState('')
  const [bkRendszam, setBkRendszam] = useState('')
  const [bkEmail, setBkEmail] = useState('')
  const [bkTelefon, setBkTelefon] = useState('')
  const [bkMegjegyzes, setBkMegjegyzes] = useState('')
  const [bkAutoId, setBkAutoId] = useState('')
  const [rendszamSug, setRendszamSug] = useState<AutoLite[]>([])
  const [saving, setSaving] = useState(false)
  const [bkErr, setBkErr] = useState<string | null>(null)

  // Drag-to-select: egérrel több sor kijelölése egy naposzlopban
  const [dragSel, setDragSel] = useState<{ dayStr: string; startIdx: number; endIdx: number } | null>(null)
  const [isDragSel, setIsDragSel] = useState(false)
  // Ref-ek a document mouseup closure-hoz (stale state elkerülése)
  const dragSelRef = useRef(dragSel)
  const isDragSelRef = useRef(isDragSel)
  const percRef = useRef(60)
  // Megakadályozza, hogy drag vége után az onClick is megnyissa a modalt
  const dragJustEndedRef = useRef(false)

  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(monday); d.setUTCDate(d.getUTCDate() + i); return d
  })
  const fromStr = ymd(days[0])
  const toStr = ymd(days[6])

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const r = await fetch(`/api/appointments?from=${fromStr}&to=${toStr}`)
      const d = await r.json()
      setAppts(Array.isArray(d) ? d : [])
    } catch { setAppts([]) }
    finally { setLoading(false) }
  }, [fromStr, toStr])

  useEffect(() => { load() }, [load])
  useEffect(() => {
    fetch('/api/appointments/munkarend').then(r => r.json())
      .then(d => { if (Array.isArray(d)) setHours(d) }).catch(() => {})
    fetch('/api/appointments/lifts').then(r => r.json())
      .then(d => { if (Array.isArray(d)) setLifts(d) }).catch(() => {})
    fetch('/api/autok').then(r => r.json())
      .then(d => { const list = Array.isArray(d) ? d : (d?.autok ?? []); setAutos(list) }).catch(() => {})
  }, [])

  const aktivak = hours.filter(h => h.aktiv)
  const kezdes = aktivak.length ? aktivak.map(h => h.kezdes).sort()[0] : '08:00'
  const vege = aktivak.length ? aktivak.map(h => h.vege).sort().slice(-1)[0] : '17:00'
  const perc = aktivak[0]?.slotPerc || 60
  const rows = genRows(kezdes, vege, perc)

  // Ref-ek frissítése a renderkor
  useEffect(() => { percRef.current = perc }, [perc])

  const byCell = new Map<string, Appt[]>()
  for (const a of appts) {
    const key = `${a.datum.slice(0, 10)}_${a.datum.slice(11, 16)}`
    const arr = byCell.get(key) || []; arr.push(a); byCell.set(key, arr)
  }

  // Document-szintű mouseup: drag-select befejezése bárhol
  useEffect(() => {
    function onMouseUp() {
      if (!isDragSelRef.current || !dragSelRef.current) {
        setIsDragSel(false)
        return
      }
      const ds = dragSelRef.current
      const startIdx = Math.min(ds.startIdx, ds.endIdx)
      const endIdx = Math.max(ds.startIdx, ds.endIdx)
      const durationMin = (endIdx - startIdx + 1) * percRef.current
      const startTime = rows[startIdx]
      if (startTime) {
        dragJustEndedRef.current = true
        openBookingWithDuration(ds.dayStr, startTime, durationMin)
      }
      setIsDragSel(false)
      setDragSel(null)
      dragSelRef.current = null
      isDragSelRef.current = false
    }
    document.addEventListener('mouseup', onMouseUp)
    return () => document.removeEventListener('mouseup', onMouseUp)
    // rows változásakor újra kell regisztrálni, hogy ne legyen stale closure
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows])

  async function reschedule(id: string, dayStr: string, time: string) {
    setErr(null)
    const newIso = `${dayStr}T${time}:00.000Z`
    setAppts(prev => prev.map(a => a.id === id ? { ...a, datum: newIso } : a))
    try {
      const r = await fetch(`/api/appointments/${id}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ datum: newIso }),
      })
      if (!r.ok) { const d = await r.json().catch(() => ({})); setErr(d.error || 'Áthelyezés sikertelen'); load() }
      else onChanged?.()
    } catch { setErr('Hálózati hiba'); load() }
  }

  function shiftWeek(n: number) {
    const m = new Date(monday); m.setUTCDate(m.getUTCDate() + n * 7); setMonday(m)
  }

  // ── Foglalás ──────────────────────────────────────────
  function openBooking(dayStr: string, time: string) {
    setBk({ dayStr, time })
    setBkLiftId(lifts[0]?.id ?? ''); setBkIdotartam(perc)
    setBkNev(''); setBkRendszam(''); setBkEmail(''); setBkTelefon(''); setBkMegjegyzes('')
    setBkAutoId(''); setRendszamSug([]); setBkErr(null)
  }

  function openBookingWithDuration(dayStr: string, time: string, duration: number) {
    setBk({ dayStr, time })
    setBkLiftId(lifts[0]?.id ?? ''); setBkIdotartam(duration)
    setBkNev(''); setBkRendszam(''); setBkEmail(''); setBkTelefon(''); setBkMegjegyzes('')
    setBkAutoId(''); setRendszamSug([]); setBkErr(null)
  }

  // ── Drag-to-select kezelők ────────────────────────────
  function onCellMouseDown(dayStr: string, rowIdx: number) {
    setIsDragSel(true)
    isDragSelRef.current = true
    const next = { dayStr, startIdx: rowIdx, endIdx: rowIdx }
    setDragSel(next)
    dragSelRef.current = next
  }

  function onCellMouseEnter(dayStr: string, rowIdx: number) {
    if (!isDragSelRef.current || !dragSelRef.current) return
    if (dragSelRef.current.dayStr !== dayStr) return
    const next = { ...dragSelRef.current, endIdx: rowIdx }
    setDragSel(next)
    dragSelRef.current = next
  }

  function isCellHighlighted(dayStr: string, rowIdx: number) {
    if (!isDragSel || !dragSel || dragSel.dayStr !== dayStr) return false
    const lo = Math.min(dragSel.startIdx, dragSel.endIdx)
    const hi = Math.max(dragSel.startIdx, dragSel.endIdx)
    return rowIdx >= lo && rowIdx <= hi
  }

  function onRendszamChange(val: string) {
    setBkRendszam(val); setBkAutoId('')
    const q = val.trim().toUpperCase()
    if (q.length < 1) { setRendszamSug([]); return }
    setRendszamSug(autos.filter(a => a.rendszam.toUpperCase().includes(q)).slice(0, 6))
  }
  function pickAuto(a: AutoLite) {
    setBkRendszam(a.rendszam)
    if (a.ugyfelNev) setBkNev(a.ugyfelNev)
    if (a.ugyfelEmail) setBkEmail(a.ugyfelEmail)
    if (a.ugyfelTelefon) setBkTelefon(a.ugyfelTelefon)
    setBkAutoId(a.id); setRendszamSug([])
  }

  async function submitBooking(e: FormEvent) {
    e.preventDefault()
    if (!bk) return
    if (!bkNev.trim()) { setBkErr('Ügyfél neve kötelező'); return }
    setSaving(true); setBkErr(null)
    try {
      const res = await fetch('/api/appointments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ugyfelNev: bkNev,
          ugyfelEmail: bkEmail || undefined,
          ugyfelTelefon: bkTelefon || undefined,
          rendszam: bkRendszam ? bkRendszam.toUpperCase() : undefined,
          megjegyzes: bkMegjegyzes || undefined,
          liftId: bkLiftId || undefined,
          autoId: bkAutoId || undefined,
          datum: `${bk.dayStr}T${bk.time}:00.000Z`,
          idotartamPerc: bkIdotartam || perc,
        }),
      })
      if (!res.ok) { const d = await res.json().catch(() => ({})); setBkErr(d.error || 'Hiba'); return }
      setBk(null)
      load(); onChanged?.()
    } catch { setBkErr('Hálózati hiba') }
    finally { setSaving(false) }
  }

  const todayY = ymd(new Date())

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '1rem', flexWrap: 'wrap' }}>
        <button onClick={() => shiftWeek(-1)} className="btn btn-ghost btn-sm" aria-label="Előző hét"><Icon name="arrow-left" size={14} /></button>
        <span style={{ fontWeight: 600, fontSize: '0.95rem' }}>
          {days[0].getUTCDate()}. {MONTHS[days[0].getUTCMonth()]} – {days[6].getUTCDate()}. {MONTHS[days[6].getUTCMonth()]} {days[6].getUTCFullYear()}
        </span>
        <button onClick={() => shiftWeek(1)} className="btn btn-ghost btn-sm" aria-label="Következő hét"><Icon name="arrow-right" size={14} /></button>
        <button onClick={() => setMonday(weekMonday(new Date()))} className="btn btn-ghost btn-sm">Aktuális hét</button>
        {loading && <span style={{ fontSize: '0.8rem', color: 'var(--text2)' }}>...</span>}
        <span style={{ marginLeft: 'auto', fontSize: '0.78rem', color: 'var(--text2)' }}>Kattints vagy húzz ki egy tartományt a foglaláshoz, vagy húzd át az időpontot.</span>
      </div>

      {err && <div className="alert alert-error" style={{ marginBottom: '0.75rem', fontSize: '0.82rem' }}>{err}</div>}

      <div className="card" style={{ padding: 0, overflow: 'auto' }}>
        <div style={{ minWidth: 760, userSelect: isDragSel ? 'none' : undefined }}>
          {/* Fejléc */}
          <div style={{ display: 'grid', gridTemplateColumns: '60px repeat(7, 1fr)', borderBottom: '2px solid var(--border)', position: 'sticky', top: 0, background: 'var(--bg2)', zIndex: 1 }}>
            <div style={{ padding: '0.5rem', fontSize: '0.72rem', color: 'var(--text2)', fontWeight: 700 }}></div>
            {days.map((d, i) => {
              const isToday = ymd(d) === todayY
              return (
                <div key={i} style={{ padding: '0.5rem', textAlign: 'center', borderLeft: '1px solid var(--border)', background: isToday ? 'var(--accent-soft)' : 'transparent' }}>
                  <div style={{ fontSize: '0.78rem', fontWeight: 700, color: isToday ? 'var(--accent)' : 'var(--text)' }}>{NAP_ROVID[i]}</div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text2)' }}>{d.getUTCDate()}.</div>
                </div>
              )
            })}
          </div>

          {/* Sorok */}
          {rows.map((time, ri) => (
            <div key={time} style={{ display: 'grid', gridTemplateColumns: '60px repeat(7, 1fr)', borderBottom: '1px solid var(--border)' }}>
              <div style={{ padding: '0.35rem 0.5rem', fontSize: '0.75rem', fontWeight: 700, color: 'var(--text2)', background: 'var(--bg2)', whiteSpace: 'nowrap' }}>{time}</div>
              {days.map((d, di) => {
                const dayStr = ymd(d)
                const cell = byCell.get(`${dayStr}_${time}`) || []
                const highlighted = isCellHighlighted(dayStr, ri)
                return (
                  <div key={di}
                    onDragOver={e => { e.preventDefault() }}
                    onDrop={() => { if (dragId) { reschedule(dragId, dayStr, time); setDragId(null) } }}
                    onMouseDown={e => { if (cell.length === 0) { e.preventDefault(); onCellMouseDown(dayStr, ri) } }}
                    onMouseEnter={() => onCellMouseEnter(dayStr, ri)}
                    onClick={() => {
                      if (dragJustEndedRef.current) { dragJustEndedRef.current = false; return }
                      if (!isDragSel && cell.length === 0) openBooking(dayStr, time)
                    }}
                    title={cell.length === 0 ? 'Kattints vagy húzz a foglaláshoz' : undefined}
                    className="weekcell"
                    style={{
                      borderLeft: '1px solid var(--border)',
                      minHeight: 40, padding: 3,
                      display: 'flex', flexDirection: 'column', gap: 3,
                      cursor: cell.length === 0 ? (isDragSel ? 'row-resize' : 'pointer') : 'default',
                      background: highlighted ? 'var(--accent-glow-strong)' : 'transparent',
                    }}>
                    {cell.map(a => (
                      <div key={a.id}
                        draggable
                        onClick={e => e.stopPropagation()}
                        onMouseDown={e => e.stopPropagation()}
                        onDragStart={() => setDragId(a.id)}
                        onDragEnd={() => setDragId(null)}
                        style={{
                          borderLeft: `3px solid ${STATUSZ_SZIN[a.statusz] || 'var(--accent)'}`,
                          background: 'var(--surface)',
                          borderRadius: 5, padding: '3px 5px', cursor: 'grab', fontSize: '0.74rem',
                          opacity: a.statusz === 'lemondott' ? 0.5 : 1,
                        }}>
                        <Link href={`/dashboard/appointments/${a.id}/edit`} style={{ textDecoration: 'none', color: 'var(--text)', display: 'block' }}>
                          <div style={{ fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{a.ugyfelNev}</div>
                          {a.rendszam && <div style={{ color: 'var(--text2)', fontFamily: 'var(--font-display)', letterSpacing: 0.5 }}>{a.rendszam}</div>}
                        </Link>
                      </div>
                    ))}
                  </div>
                )
              })}
            </div>
          ))}
        </div>
      </div>

      {/* Foglalás modal — portal → document.body, hogy stacking context ne blokkolja */}
      {bk && createPortal(
        <div onClick={() => setBk(null)} style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(0,0,0,0.55)', backdropFilter: 'blur(6px)', WebkitBackdropFilter: 'blur(6px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem', overflowY: 'auto' }}>
          <div onClick={e => e.stopPropagation()} className="card" style={{ width: '100%', maxWidth: 420 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.85rem' }}>
              <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: '0.95rem' }}>
                Új időpont — {NAP_ROVID[(new Date(bk.dayStr + 'T00:00:00.000Z').getUTCDay() + 6) % 7]} {bk.dayStr.slice(8, 10)}. · {bk.time}
              </div>
              <button type="button" onClick={() => setBk(null)} className="btn btn-ghost btn-sm" aria-label="Bezárás"><Icon name="x" size={14} /></button>
            </div>
            <form onSubmit={submitBooking}>
              {bkErr && <div className="alert alert-error" style={{ marginBottom: '0.75rem', fontSize: '0.82rem' }}>{bkErr}</div>}

              {/* Emelő */}
              {lifts.length > 0 && (
                <div className="form-group" style={{ marginBottom: '0.75rem' }}>
                  <label className="label" style={{ display: 'block', marginBottom: '0.4rem' }}>Emelő / szerelő</label>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                    {lifts.map(l => (
                      <button key={l.id} type="button" onClick={() => setBkLiftId(l.id)}
                        className={`btn btn-sm ${bkLiftId === l.id ? 'btn-primary' : 'btn-ghost'}`}>{l.nev}</button>
                    ))}
                  </div>
                </div>
              )}

              {/* Időtartam */}
              <div className="form-group" style={{ marginBottom: '0.75rem' }}>
                <label className="label" style={{ display: 'block', marginBottom: '0.4rem' }}>Meddig tart?</label>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                  {DURATION_OPTIONS.map(p => (
                    <button key={p} type="button" onClick={() => setBkIdotartam(p)}
                      className={`btn btn-sm ${bkIdotartam === p ? 'btn-primary' : 'btn-ghost'}`}>{durLabel(p)}</button>
                  ))}
                </div>
              </div>

              {/* Ügyfél adatok */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', marginBottom: '0.75rem' }}>
                <div className="form-group">
                  <label className="label">Ügyfél neve *</label>
                  <input type="text" className="input" placeholder="Kovács János" value={bkNev} onChange={e => setBkNev(e.target.value)} />
                </div>
                <div className="form-group" style={{ position: 'relative' }}>
                  <label className="label">Rendszám</label>
                  <input type="text" className="input" placeholder="ABC-123" style={{ textTransform: 'uppercase' }} value={bkRendszam}
                    autoComplete="off"
                    onChange={e => onRendszamChange(e.target.value)}
                    onBlur={() => setTimeout(() => setRendszamSug([]), 150)} />
                  {rendszamSug.length > 0 && (
                    <div style={{ position: 'absolute', top: '100%', left: 0, right: 0, zIndex: 20, background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 8, marginTop: 2, boxShadow: '0 8px 24px rgba(0,0,0,0.25)', overflow: 'hidden' }}>
                      {rendszamSug.map(a => (
                        <button key={a.id} type="button" onMouseDown={() => pickAuto(a)}
                          style={{ display: 'block', width: '100%', textAlign: 'left', padding: '0.5rem 0.7rem', background: 'none', border: 'none', borderBottom: '1px solid var(--border)', cursor: 'pointer', color: 'var(--text)', fontSize: '0.82rem' }}>
                          <span style={{ fontFamily: 'var(--font-display)', fontWeight: 700, letterSpacing: 1 }}>{a.rendszam}</span>
                          <span style={{ color: 'var(--text2)' }}> · {a.marka} {a.tipus}{a.ugyfelNev ? ` · ${a.ugyfelNev}` : ''}</span>
                        </button>
                      ))}
                    </div>
                  )}
                  {bkAutoId && <div style={{ fontSize: '0.72rem', color: 'var(--accent2)', marginTop: 3, display: 'flex', alignItems: 'center', gap: 4 }}><Icon name="check" size={11} strokeWidth={3} />Meglévő autóhoz kötve</div>}
                </div>
                <div className="form-group">
                  <label className="label">Email</label>
                  <input type="email" className="input" placeholder="email@..." value={bkEmail} onChange={e => setBkEmail(e.target.value)} />
                </div>
                <div className="form-group">
                  <label className="label">Telefon</label>
                  <input type="tel" className="input" inputMode="tel" placeholder="+36..." value={bkTelefon} onChange={e => setBkTelefon(sanitizePhone(e.target.value))} />
                </div>
                <div className="form-group">
                  <label className="label">Megjegyzés</label>
                  <input type="text" className="input" placeholder="Pl. olajcsere..." value={bkMegjegyzes} onChange={e => setBkMegjegyzes(e.target.value)} />
                </div>
              </div>

              {bkEmail && (
                <div style={{ fontSize: '0.78rem', color: 'var(--text2)', marginBottom: '0.5rem', display: 'flex', alignItems: 'center', gap: 5 }}>
                  <Icon name="mail" size={12} />
                  Visszaigazolót kap emailben
                </div>
              )}

              <button type="submit" className="btn btn-primary btn-full" disabled={saving} style={{ marginTop: '0.25rem' }}>
                {saving ? 'Mentés...' : `Foglalás – ${bk.time} (${durLabel(bkIdotartam)})`}
              </button>
            </form>
          </div>
        </div>,
        document.body
      )}
    </div>
  )
}
