'use client'

import { useState, useEffect, useCallback, FormEvent } from 'react'
import Icon from '@/app/_components/Icon'
import WeekView from './WeekView'
import { sanitizePhone } from '@/lib/inputSanitize'
import { usePermissions } from '@/app/_hooks/usePermissions'

interface Lift { id: string; nev: string }
interface AutoLite { id: string; rendszam: string; marka: string; tipus: string; ugyfelNev: string | null; ugyfelEmail: string | null; ugyfelTelefon: string | null }

interface Appt {
  id: string
  ugyfelNev: string
  ugyfelEmail: string | null
  ugyfelTelefon: string | null
  rendszam: string | null
  datum: string
  statusz: string
  megjegyzes: string | null
  idotartamPerc: number
  liftId: string | null
}

interface GridData {
  slots: string[]
  slotPerc: number
  noWorkingHours: boolean
  lifts: Lift[]
  grid: Record<string, Record<string, { id: string; ugyfelNev: string; rendszam: string | null; continuation?: boolean; idotartamPerc?: number }[]>>
}

interface Props {
  initialYear: number
  initialMonth: number
  initialAppts: Appt[]
}

const NAP_NEVEK = ['Hétfő', 'Kedd', 'Szerda', 'Csütörtök', 'Péntek', 'Szombat', 'Vasárnap']
const CAL_DAYS = ['H', 'K', 'Sze', 'Cs', 'P', 'Szo', 'V']
const MONTHS = ['Január', 'Február', 'Március', 'Április', 'Május', 'Június', 'Július', 'Augusztus', 'Szeptember', 'Október', 'November', 'December']
const STATUSZ_BADGE: Record<string, [string, string]> = {
  foglalt: ['badge-kikulve', 'Foglalt'],
  elvegzett: ['badge-elfogadva', 'Elvégzett'],
  lemondott: ['badge-elutasitva', 'Lemondott'],
  meg_nem_jelent: ['badge-uj', 'Nem jelent meg'],
}
// Cellára kattintva felugró ablak időtartam-opciói (perc)
const DURATION_OPTIONS = [30, 60, 90, 120, 180, 240, 360, 480]
function durLabel(p: number) {
  if (p < 60) return `${p} perc`
  return p % 60 === 0 ? `${p / 60} óra` : `${Math.floor(p / 60)},5 óra`
}
// "HH:MM" eltolása perccel, a napon belül körbeforgatva (0–1439)
function shiftTime(hhmm: string, deltaMin: number): string {
  const [h, m] = hhmm.split(':').map(Number)
  const total = (((h * 60 + m + deltaMin) % 1440) + 1440) % 1440
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`
}
const utcDateStr = (d: Date) =>
  `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`

function dateLabel(ds: string) {
  const d = new Date(ds + 'T00:00:00.000Z')
  const dow = NAP_NEVEK[(d.getUTCDay() + 6) % 7]
  return `${dow}, ${d.getUTCFullYear()}. ${MONTHS[d.getUTCMonth()].toLowerCase()} ${d.getUTCDate()}.`
}

export default function AppointmentsClient({ initialYear, initialMonth, initialAppts }: Props) {
  const { can } = usePermissions()
  const now = new Date()
  const todayStr = utcDateStr(now)

  // Nézet: nap (rácsozat + foglalás) vagy hét (áttekintő + drag&drop)
  const [view, setView] = useState<'nap' | 'het'>('nap')

  // Day grid state
  const [selDate, setSelDate] = useState(todayStr)
  const [gridData, setGridData] = useState<GridData | null>(null)
  const [gridError, setGridError] = useState(false)
  const [loadingGrid, setLoadingGrid] = useState(false)

  // Lifts
  const [lifts, setLifts] = useState<Lift[]>([])

  // Sidebar booking form
  const [sbLiftId, setSbLiftId] = useState('')
  const [sbAutoId, setSbAutoId] = useState('')
  const [sbIdo, setSbIdo] = useState('')
  // Foglalás hossza (perc) — a rácscellára kattintva felugró ablakban választható
  const [sbIdotartam, setSbIdotartam] = useState(60)
  // Cellára kattintva felugró teljes foglaló modal (emelő + idő előtöltve)
  const [cellPopup, setCellPopup] = useState<{ liftId: string; slot: string; liftNev: string } | null>(null)
  const [sbNev, setSbNev] = useState('')
  const [sbEmail, setSbEmail] = useState('')
  const [sbTelefon, setSbTelefon] = useState('')
  const [sbRendszam, setSbRendszam] = useState('')
  const [sbMegjegyzes, setSbMegjegyzes] = useState('')
  const [saving, setSaving] = useState(false)
  const [fErr, setFErr] = useState<string | null>(null)
  const [savedMsg, setSavedMsg] = useState(false)

  // Meglévő foglalás szerkesztése (ugyanaz a modal, mint az új foglalásnál)
  const [editAppt, setEditAppt] = useState<Appt | null>(null)
  const [editStatusz, setEditStatusz] = useState('foglalt')
  const [editDate, setEditDate] = useState('')
  const [deleting, setDeleting] = useState(false)

  // Mini calendar (sidebar)
  const [calYear, setCalYear] = useState(initialYear)
  const [calMonth, setCalMonth] = useState(initialMonth)

  // Havi adatok (a mini naptár pöttyeihez + a grid-cellából nyíló szerkesztéshez).
  // A Havi lista nézet a Beállítások oldalra került, ezért itt fix az aktuális hónap.
  const year = initialYear
  const month = initialMonth
  const [monthAppts, setMonthAppts] = useState<Appt[]>(initialAppts)

  // Autó autocomplete
  const [autos, setAutos] = useState<AutoLite[]>([])
  const [rendszamSug, setRendszamSug] = useState<AutoLite[]>([])

  // Drag-to-select: tartva húzva több slot is kijelölhető
  const [dragState, setDragState] = useState<{ liftId: string; liftNev: string; startSlotIdx: number; endSlotIdx: number } | null>(null)
  const [isDragging, setIsDragging] = useState(false)

  // Drag-to-reschedule: meglévő foglalás áthúzása másik időpontra/emelőre
  const [dragApptId, setDragApptId] = useState<string | null>(null)
  const [dropTarget, setDropTarget] = useState<{ liftId: string; slot: string } | null>(null)

  // ── Fetching ──────────────────────────────────────────

  const fetchGrid = useCallback(async (date: string) => {
    setLoadingGrid(true)
    setGridError(false)
    try {
      const res = await fetch(`/api/appointments/slots?date=${date}`)
      // Hibaválasznál ({ error }) nem írunk korrupt adatot a gridbe — a UI
      // hibaüzenetet mutat "nincs időslot" helyett (IN-03).
      if (!res.ok) { setGridData(null); setGridError(true); return }
      const data = await res.json()
      setGridData(data)
      if (Array.isArray(data.lifts)) setLifts(data.lifts)
    } catch { setGridData(null); setGridError(true) }
    finally { setLoadingGrid(false) }
  }, [])

  useEffect(() => { fetchGrid(selDate) }, [selDate, fetchGrid])

  useEffect(() => {
    function onMouseUp() { setIsDragging(false); setDragState(null) }
    document.addEventListener('mouseup', onMouseUp)
    return () => document.removeEventListener('mouseup', onMouseUp)
  }, [])

  // Autók betöltése (egyszer, mountkor) — rendszám autocomplete-hez
  useEffect(() => {
    fetch('/api/autok')
      .then(r => r.json())
      .then(d => { const list = Array.isArray(d) ? d : (d?.autok ?? []); setAutos(list) })
      .catch(() => {})
  }, [])

  // Drag-to-reschedule: PATCH-csel áthelyezi a foglalást az új időpontra/emelőre, majd frissít
  async function moveAppointment(apptId: string, slot: string, liftId: string) {
    const newDatum = `${selDate}T${slot}:00.000Z`
    setDragApptId(null)
    setDropTarget(null)
    try {
      const res = await fetch(`/api/appointments/${apptId}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ datum: newDatum, liftId }),
      })
      if (!res.ok) { const d = await res.json().catch(() => ({})); alert(d.error || 'Az áthelyezés nem sikerült'); return }
      fetchGrid(selDate)
      fetchMonth(year, month)
    } catch {
      alert('Hálózati hiba az áthelyezéskor')
    }
  }

  // Rendszám autocomplete: gépelésre szűr a meglévő autókból
  function onRendszamChange(val: string) {
    setSbRendszam(val)
    const q = val.trim().toUpperCase()
    if (q.length < 1) { setRendszamSug([]); return }
    setRendszamSug(autos.filter(a => a.rendszam.toUpperCase().includes(q)).slice(0, 6))
  }
  function pickAuto(a: AutoLite) {
    setSbRendszam(a.rendszam)
    if (a.ugyfelNev) setSbNev(a.ugyfelNev)
    if (a.ugyfelEmail) setSbEmail(a.ugyfelEmail)
    if (a.ugyfelTelefon) setSbTelefon(a.ugyfelTelefon)
    setSbAutoId(a.id)
    setRendszamSug([])
  }


  const fetchMonth = useCallback(async (y: number, m: number) => {
    try {
      const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate()
      const from = `${y}-${String(m).padStart(2, '0')}-01`
      const to = `${y}-${String(m).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`
      const res = await fetch(`/api/appointments?from=${from}&to=${to}`)
      if (!res.ok) { setMonthAppts([]); return }
      const data = await res.json()
      setMonthAppts(Array.isArray(data) ? data : [])
    } catch { /* ignore */ }
  }, [])

  // Havi lista „Megnyitás" link: ?date=YYYY-MM-DD esetén arra a napra ugrunk.
  useEffect(() => {
    try {
      const d = new URLSearchParams(window.location.search).get('date')
      if (d && /^\d{4}-\d{2}-\d{2}$/.test(d)) setSelDate(d)
    } catch { /* ignore */ }
  }, [])

  // ── Date navigation ───────────────────────────────────

  function shiftDate(days: number) {
    const d = new Date(selDate + 'T00:00:00.000Z')
    d.setUTCDate(d.getUTCDate() + days)
    setSbIdo('')
    setSelDate(utcDateStr(d))
  }

  // ── Sidebar interaction ───────────────────────────────

  function selectCell(liftId: string, slot: string) {
    setSbLiftId(liftId)
    setSbIdo(slot)
  }

  // Szabad cellára kattintva: teljes foglaló modal megnyitása előtöltött emelővel/idővel
  function openBookingModal(liftId: string, slot: string, liftNev: string) {
    setEditAppt(null)
    setSbLiftId(liftId); setSbIdo(slot); setSbIdotartam(60)
    setSbNev(''); setSbEmail(''); setSbTelefon(''); setSbRendszam(''); setSbMegjegyzes('')
    setSbAutoId(''); setRendszamSug([]); setFErr(null)
    setCellPopup({ liftId, slot, liftNev })
  }

  // Modal bezárása + űrlap reset (új és szerkesztő módban is)
  function closeModal() {
    setCellPopup(null); setEditAppt(null); setFErr(null)
    setSbIdo(''); setSbNev(''); setSbEmail(''); setSbTelefon(''); setSbRendszam(''); setSbMegjegyzes('')
    setSbAutoId(''); setRendszamSug([])
  }

  // Meglévő foglalás megnyitása szerkesztésre (előtöltött űrlap)
  function openEditModal(a: Appt) {
    setCellPopup(null)
    setEditAppt(a)
    setEditStatusz(a.statusz || 'foglalt')
    setEditDate(a.datum.slice(0, 10))
    setSbIdo(a.datum.slice(11, 16))
    setSbIdotartam(a.idotartamPerc || 60)
    setSbLiftId(a.liftId || '')
    setSbNev(a.ugyfelNev || '')
    setSbEmail(a.ugyfelEmail || '')
    setSbTelefon(a.ugyfelTelefon || '')
    setSbRendszam(a.rendszam || '')
    setSbMegjegyzes(a.megjegyzes || '')
    setSbAutoId(''); setRendszamSug([]); setFErr(null)
  }

  // Grid-cellából csak részadat van — a teljes foglalást a havi listából vagy API-ból töltjük
  async function openEditModalById(id: string) {
    const fromList = monthAppts.find(a => a.id === id)
    if (fromList) { openEditModal(fromList); return }
    try {
      const r = await fetch(`/api/appointments/${id}`)
      if (r.ok) openEditModal(await r.json())
    } catch { /* ignore */ }
  }

  async function deleteAppt() {
    if (!editAppt) return
    if (!window.confirm('Biztosan törli ezt az időpontot?')) return
    setDeleting(true)
    try {
      const res = await fetch(`/api/appointments/${editAppt.id}`, { method: 'DELETE' })
      if (res.ok) {
        closeModal()
        fetchGrid(selDate)
        fetchMonth(year, month)
      }
    } catch { /* ignore */ }
    finally { setDeleting(false) }
  }

  function selectSlot(slot: string) {
    setSbIdo(prev => prev === slot ? '' : slot)
  }

  function onCellMouseDown(liftId: string, liftNev: string, slotIdx: number) {
    setIsDragging(true)
    setDragState({ liftId, liftNev, startSlotIdx: slotIdx, endSlotIdx: slotIdx })
  }

  function onCellMouseEnter(liftId: string, slotIdx: number) {
    if (!isDragging || !dragState || dragState.liftId !== liftId) return
    // Nyers indexet tárolunk — a min/max a renderben és mouseup-kor fut, így a
    // highlight felfelé húzáskor is követi a kijelölést (IN-07).
    setDragState(d => d ? { ...d, endSlotIdx: slotIdx } : d)
  }

  function onCellMouseUp(liftId: string, slotIdx: number) {
    if (!isDragging || !dragState) { setIsDragging(false); return }
    const startIdx = Math.min(dragState.startSlotIdx, slotIdx)
    const endIdx = Math.max(dragState.startSlotIdx, slotIdx)
    const durationSlots = endIdx - startIdx + 1
    const slotPerc = gridData?.slotPerc ?? 60
    const durationMin = durationSlots * slotPerc
    const startSlot = slots[startIdx]
    setIsDragging(false)
    setDragState(null)
    openBookingModal(liftId, startSlot, dragState.liftNev)
    setSbIdotartam(durationMin)
  }

  async function submitAppointment(e: FormEvent) {
    e.preventDefault()
    if (!sbIdo) { setFErr('Válasszon időpontot'); return }
    if (!sbNev.trim()) { setFErr('Ügyfél neve kötelező'); return }
    setSaving(true); setFErr(null)
    try {
      let res: Response
      if (editAppt) {
        // Meglévő foglalás módosítása
        res = await fetch(`/api/appointments/${editAppt.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ugyfelNev: sbNev,
            ugyfelEmail: sbEmail || '',
            ugyfelTelefon: sbTelefon || undefined,
            rendszam: sbRendszam ? sbRendszam.toUpperCase() : undefined,
            megjegyzes: sbMegjegyzes || undefined,
            liftId: sbLiftId || null,
            statusz: editStatusz,
            datum: `${editDate || selDate}T${sbIdo}:00.000Z`,
            idotartamPerc: sbIdotartam || 60,
          }),
        })
      } else {
        res = await fetch('/api/appointments', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ugyfelNev: sbNev,
            ugyfelEmail: sbEmail || undefined,
            ugyfelTelefon: sbTelefon || undefined,
            rendszam: sbRendszam ? sbRendszam.toUpperCase() : undefined,
            megjegyzes: sbMegjegyzes || undefined,
            liftId: sbLiftId || undefined,
            autoId: sbAutoId || undefined,
            datum: `${selDate}T${sbIdo}:00.000Z`,
            idotartamPerc: sbIdotartam || gridData?.slotPerc || 60,
          }),
        })
      }
      if (!res.ok) { const d = await res.json().catch(() => ({})); setFErr(d.error || 'Hiba'); return }
      closeModal()
      setSavedMsg(true); setTimeout(() => setSavedMsg(false), 2500)
      fetchGrid(selDate)
      fetchMonth(year, month)
    } catch { setFErr('Hálózati hiba') }
    finally { setSaving(false) }
  }

  // ── Calendar helpers ──────────────────────────────────

  function prevCalMonth() {
    if (calMonth === 1) { setCalYear(y => y - 1); setCalMonth(12) } else setCalMonth(m => m - 1)
  }
  function nextCalMonth() {
    if (calMonth === 12) { setCalYear(y => y + 1); setCalMonth(1) } else setCalMonth(m => m + 1)
  }

  const calFirstDOW = (new Date(Date.UTC(calYear, calMonth - 1, 1)).getUTCDay() + 6) % 7
  const calDaysInMonth = new Date(Date.UTC(calYear, calMonth, 0)).getUTCDate()
  const calCells: (number | null)[] = [...Array(calFirstDOW).fill(null), ...Array.from({ length: calDaysInMonth }, (_, i) => i + 1)]
  while (calCells.length % 7 !== 0) calCells.push(null)

  const apptCountByDate = new Map<string, number>()
  monthAppts.forEach(a => {
    const d = a.datum.slice(0, 10)
    apptCountByDate.set(d, (apptCountByDate.get(d) || 0) + 1)
  })

  // ── Derived ───────────────────────────────────────────

  const slots = gridData?.slots ?? []
  const gridLifts = gridData?.lifts ?? lifts

  // Egy cella ÖSSZES foglalása (kezdők + átnyúló folytatások) — overlap engedélyezve,
  // ezért minden elemet renderelünk, nem csak az elsőt (WR-01).
  function slotAppts(slot: string, liftId: string) {
    return gridData?.grid[slot]?.[liftId] ?? []
  }

  // ── Render ────────────────────────────────────────────

  return (
    <>
      <div className="page-header">
        <div className="page-title" style={{ fontFamily: 'var(--font-display)', letterSpacing: 1 }}>Időpontok</div>
      </div>

      <div className="page-body">

        {/* ── Nézetváltó (Nap / Hét) ── */}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.3rem', marginBottom: '1.25rem' }}>
          <button onClick={() => setView('nap')} className={`btn btn-sm ${view === 'nap' ? 'btn-primary' : 'btn-ghost'}`}>Nap</button>
          <button onClick={() => setView('het')} className={`btn btn-sm ${view === 'het' ? 'btn-primary' : 'btn-ghost'}`}>Hét</button>
        </div>

        {/* ── Dátum navigáció (csak Nap nézet) ── */}
        {view === 'nap' && (
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '1.25rem' }}>
          <button onClick={() => shiftDate(-1)} className="btn btn-ghost btn-sm" aria-label="Előző nap"><Icon name="arrow-left" size={14} /></button>
          <input
            type="date"
            className="input"
            value={selDate}
            onChange={e => { setSbIdo(''); setSelDate(e.target.value) }}
            style={{ width: 160 }}
          />
          <span style={{ fontWeight: 600, fontSize: '0.95rem' }}>{dateLabel(selDate)}</span>
          <button onClick={() => shiftDate(1)} className="btn btn-ghost btn-sm" aria-label="Következő nap"><Icon name="arrow-right" size={14} /></button>
          {selDate !== todayStr && (
            <button onClick={() => { setSbIdo(''); setSelDate(todayStr) }} className="btn btn-ghost btn-sm" style={{ marginLeft: '0.25rem' }}>
              Ma
            </button>
          )}
        </div>
        )}

        {/* ── Fő terület: Nap = rácsozat + oldalsáv, Hét = áttekintő + drag&drop ── */}
        {view === 'nap' ? (
        <div className="split-main-side-lg" style={{ marginBottom: '1.25rem' }}>

          {/* Rácsozat */}
          <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
            {loadingGrid ? (
              <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text2)' }}>Betöltés...</div>
            ) : gridLifts.length === 0 ? (
              <div style={{ padding: '2.5rem 2rem', textAlign: 'center' }}>
                <div style={{ marginBottom: '0.5rem', display: 'flex', justifyContent: 'center', color: 'var(--accent)' }}>
                  <Icon name="wrench" size={24} strokeWidth={1.5} />
                </div>
                <div style={{ fontWeight: 700, marginBottom: '0.4rem' }}>Nincs emelő beállítva</div>
                <div style={{ color: 'var(--text2)', fontSize: '0.875rem' }}>
                  Adja hozzá az emelőket / szerelőket a Beállítások → Munkarend fülön.
                </div>
              </div>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr style={{ borderBottom: '2px solid var(--border)' }}>
                      <th style={{ width: 88, padding: '0.85rem 0.9rem', textAlign: 'center', fontSize: '0.82rem', color: 'var(--text2)', fontWeight: 700, background: 'var(--bg2)' }}>
                        Időpont
                      </th>
                      {gridLifts.map(l => (
                        <th key={l.id} style={{ padding: '0.85rem 0.9rem', textAlign: 'center', fontSize: '0.95rem', fontWeight: 700, minWidth: 160, background: 'var(--bg2)', borderLeft: '1px solid var(--border)' }}>
                          {l.nev}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {slots.length === 0 && (
                      <tr>
                        <td colSpan={gridLifts.length + 1} style={{ padding: '2rem', textAlign: 'center', color: 'var(--text2)', fontSize: '0.875rem' }}>
                          {gridError
                            ? 'Nem sikerült betölteni a napi rácsot. Frissítsd az oldalt, vagy próbáld újra később.'
                            : gridData?.noWorkingHours
                              ? 'Erre a napra nincs munkaidő beállítva — módosítsd a Beállítások → Munkarend fülön.'
                              : 'Erre a napra nincs időslot.'}
                        </td>
                      </tr>
                    )}
                    {slots.map((slot, ri) => (
                      <tr key={slot} style={{ borderBottom: '1px solid var(--border)', background: ri % 2 === 0 ? 'transparent' : 'rgba(0,0,0,0.012)' }}>
                        <td style={{ padding: '0.85rem 0.75rem', textAlign: 'center', fontWeight: 700, fontSize: '0.95rem', color: 'var(--text2)', background: 'var(--bg2)', borderRight: '1px solid var(--border)', whiteSpace: 'nowrap' }}>
                          {slot}
                        </td>
                        {gridLifts.map(lift => {
                          const cellAppts = slotAppts(slot, lift.id)
                          if (cellAppts.length > 0) {
                            // Minden átfedő foglalás megjelenik: a kezdők teljes chipként,
                            // az átnyúló folytatások halvány, kompakt chipként (WR-01).
                            const starters = cellAppts.filter(a => !a.continuation)
                            const continuations = cellAppts.filter(a => a.continuation)
                            return (
                              <td key={lift.id}
                                onDragOver={e => { if (dragApptId) { e.preventDefault(); setDropTarget({ liftId: lift.id, slot }) } }}
                                onDrop={e => { e.preventDefault(); if (dragApptId) moveAppointment(dragApptId, slot, lift.id) }}
                                style={{ padding: '0.4rem 0.6rem', borderLeft: '1px solid var(--border)', background: dropTarget?.liftId === lift.id && dropTarget?.slot === slot ? 'var(--accent-glow-strong)' : 'var(--accent-glow)', verticalAlign: 'top' }}>
                                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                                  {starters.map(appt => (
                                    <div key={appt.id} role="button" tabIndex={0}
                                      draggable
                                      onDragStart={e => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', appt.id); setDragApptId(appt.id) }}
                                      onDragEnd={() => { setDragApptId(null); setDropTarget(null) }}
                                      onClick={() => openEditModalById(appt.id)}
                                      onKeyDown={e => { if (e.key === 'Enter') openEditModalById(appt.id) }}
                                      title="Húzd át másik időpontra/emelőre, vagy kattints a szerkesztéshez"
                                      style={{ cursor: 'grab', display: 'flex', gap: 6 }}>
                                      <span style={{ width: 3, background: 'var(--accent)', borderRadius: 2, flexShrink: 0 }} />
                                      <span style={{ display: 'block' }}>
                                        <span style={{ display: 'block', fontWeight: 600, fontSize: '0.82rem', color: 'var(--text)' }}>{appt.ugyfelNev}</span>
                                        {appt.rendszam && <span style={{ display: 'block', fontSize: '0.75rem', color: 'var(--text2)', fontFamily: 'var(--font-display)', letterSpacing: 1 }}>{appt.rendszam}</span>}
                                        <span style={{ display: 'block', fontSize: '0.7rem', color: 'var(--accent)', marginTop: 2 }}>{durLabel(appt.idotartamPerc ?? gridData?.slotPerc ?? 60)}</span>
                                      </span>
                                    </div>
                                  ))}
                                  {continuations.map(appt => (
                                    <div key={`${appt.id}-folyt`} role="button" tabIndex={0}
                                      onClick={() => openEditModalById(appt.id)}
                                      onKeyDown={e => { if (e.key === 'Enter') openEditModalById(appt.id) }}
                                      title={`${appt.ugyfelNev} — folytatás`}
                                      style={{ cursor: 'pointer', display: 'flex', gap: 6, opacity: 0.55 }}>
                                      <span style={{ width: 3, background: 'var(--accent)', borderRadius: 2, flexShrink: 0 }} />
                                      <span style={{ fontSize: '0.72rem', color: 'var(--text2)' }}>{appt.ugyfelNev}</span>
                                    </div>
                                  ))}
                                </div>
                              </td>
                            )
                          }
                          const dragHighlight = isDragging && dragState?.liftId === lift.id
                            && ri >= Math.min(dragState.startSlotIdx, dragState.endSlotIdx)
                            && ri <= Math.max(dragState.startSlotIdx, dragState.endSlotIdx)
                          return (
                            <td key={lift.id}
                              onMouseDown={() => onCellMouseDown(lift.id, lift.nev, ri)}
                              onMouseEnter={() => onCellMouseEnter(lift.id, ri)}
                              onMouseUp={() => onCellMouseUp(lift.id, ri)}
                              onDragOver={e => { if (dragApptId) { e.preventDefault(); setDropTarget({ liftId: lift.id, slot }) } }}
                              onDrop={e => { e.preventDefault(); if (dragApptId) moveAppointment(dragApptId, slot, lift.id) }}
                              style={{
                                padding: '0.4rem 0.6rem', borderLeft: '1px solid var(--border)',
                                cursor: isDragging ? 'row-resize' : 'pointer',
                                userSelect: 'none',
                                background: dropTarget?.liftId === lift.id && dropTarget?.slot === slot
                                  ? 'var(--accent-glow-strong)'
                                  : dragHighlight
                                  ? 'var(--border2)'
                                  : sbLiftId === lift.id && sbIdo === slot ? 'var(--accent-glow)' : 'transparent',
                              }}
                            >
                              <span style={{ fontSize: '0.75rem', color: 'var(--text2)', opacity: dragHighlight ? 0 : 0.45, userSelect: 'none' }}>szabad</span>
                            </td>
                          )
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Oldalsáv */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>

            {/* Mini naptár */}
            <div className="card" style={{ padding: '0.85rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
                <button onClick={prevCalMonth} className="btn btn-ghost btn-sm" aria-label="Előző hónap" style={{ padding: '2px 6px' }}><Icon name="arrow-left" size={12} /></button>
                <span style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: '0.78rem' }}>
                  {MONTHS[calMonth - 1]} {calYear}
                </span>
                <button onClick={nextCalMonth} className="btn btn-ghost btn-sm" aria-label="Következő hónap" style={{ padding: '2px 6px' }}><Icon name="arrow-right" size={12} /></button>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '1px', marginBottom: '2px' }}>
                {CAL_DAYS.map(d => (
                  <div key={d} style={{ textAlign: 'center', fontSize: '0.58rem', color: 'var(--text2)', fontWeight: 600, padding: '1px 0' }}>{d}</div>
                ))}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '1px' }}>
                {calCells.map((day, i) => {
                  if (!day) return <div key={`e${i}`} />
                  const ds = `${calYear}-${String(calMonth).padStart(2, '0')}-${String(day).padStart(2, '0')}`
                  const count = apptCountByDate.get(ds) || 0
                  const isToday = ds === todayStr
                  const isSel = ds === selDate
                  return (
                    <button key={ds}
                      onClick={() => { setSbIdo(''); setSelDate(ds) }}
                      style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '2px 1px', borderRadius: 4, border: isToday && !isSel ? '1px solid var(--accent)' : 'none', cursor: 'pointer', minHeight: 26, background: isSel ? 'var(--accent)' : isToday ? 'var(--accent-glow)' : 'transparent', color: isSel ? '#fff' : isToday ? 'var(--accent)' : 'var(--text)' }}>
                      <span style={{ fontSize: '0.68rem', fontWeight: isToday || isSel ? 700 : 400 }}>{day}</span>
                      {count > 0 && <span style={{ width: 3, height: 3, borderRadius: '50%', marginTop: 1, display: 'block', background: isSel ? 'rgba(255,255,255,0.8)' : 'var(--accent)' }} />}
                    </button>
                  )
                })}
              </div>
            </div>

          </div>
        </div>
        ) : (
          <WeekView onChanged={() => fetchMonth(year, month)} />
        )}

        {/* ── Foglaló / szerkesztő modal — szabad cellára kattintva (új) vagy meglévő foglalásra kattintva (szerkesztés) ── */}
        {(cellPopup || editAppt) && (
        <div onClick={closeModal} style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(0,0,0,0.55)', backdropFilter: 'blur(6px)', WebkitBackdropFilter: 'blur(6px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
          <div onClick={e => e.stopPropagation()} className="card" style={{ width: '100%', maxWidth: 480, maxHeight: 'calc(100vh - 2rem)', overflowY: 'auto', display: 'flex', flexDirection: 'column' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.85rem' }}>
                  <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: '0.95rem' }}>
                    {editAppt ? 'Időpont szerkesztése' : `Új időpont — ${cellPopup?.liftNev ?? ''} · ${sbIdo || cellPopup?.slot || ''}`}
                  </div>
                  <button type="button" onClick={closeModal} className="btn btn-ghost btn-sm" aria-label="Bezárás"><Icon name="x" size={14} /></button>
                </div>
                <form onSubmit={submitAppointment}>
                  {fErr && <div className="alert alert-error" style={{ marginBottom: '0.75rem', fontSize: '0.82rem' }}>{fErr}</div>}

                  {/* Kezdési időpont — ±óra / ±15 perc állítás */}
                  <div className="form-group" style={{ marginBottom: '0.75rem' }}>
                    <label className="label" style={{ display: 'block', marginBottom: '0.4rem' }}>Kezdés</label>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <button type="button" className="btn btn-ghost btn-sm" aria-label="-1 óra"
                        onClick={() => setSbIdo(t => shiftTime(t || cellPopup?.slot || '08:00', -60))}>−1ó</button>
                      <button type="button" className="btn btn-ghost btn-sm" aria-label="-15 perc"
                        onClick={() => setSbIdo(t => shiftTime(t || cellPopup?.slot || '08:00', -15))}>−15p</button>
                      <input type="time" className="input" step={300}
                        value={sbIdo || cellPopup?.slot || ''}
                        onChange={e => { if (e.target.value) setSbIdo(e.target.value) }}
                        style={{ width: 110, textAlign: 'center', fontWeight: 700 }} />
                      <button type="button" className="btn btn-ghost btn-sm" aria-label="+15 perc"
                        onClick={() => setSbIdo(t => shiftTime(t || cellPopup?.slot || '08:00', 15))}>+15p</button>
                      <button type="button" className="btn btn-ghost btn-sm" aria-label="+1 óra"
                        onClick={() => setSbIdo(t => shiftTime(t || cellPopup?.slot || '08:00', 60))}>+1ó</button>
                    </div>
                  </div>

                  {/* Időtartam */}
                  <div className="form-group" style={{ marginBottom: '0.75rem' }}>
                    <label className="label" style={{ display: 'block', marginBottom: '0.4rem' }}>Meddig tart?</label>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                      {DURATION_OPTIONS.map(p => (
                        <button key={p} type="button" onClick={() => setSbIdotartam(p)}
                          className={`btn btn-sm ${sbIdotartam === p ? 'btn-primary' : 'btn-ghost'}`}>{durLabel(p)}</button>
                      ))}
                    </div>
                  </div>

                  {/* Státusz — csak szerkesztéskor */}
                  {editAppt && (
                    <div className="form-group" style={{ marginBottom: '0.75rem' }}>
                      <label className="label" style={{ display: 'block', marginBottom: '0.4rem' }}>Státusz</label>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                        {(['foglalt', 'elvegzett', 'lemondott', 'meg_nem_jelent'] as const).map(s => (
                          <button key={s} type="button" onClick={() => setEditStatusz(s)}
                            className={`btn btn-sm ${editStatusz === s ? 'btn-primary' : 'btn-ghost'}`}>{STATUSZ_BADGE[s][1]}</button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Ügyfél adatok */}
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.45rem', marginBottom: '0.75rem' }}>
                    <div className="form-group" style={{ gridColumn: '1 / -1' }}>
                      <label className="label">Ügyfél neve *</label>
                      <input type="text" className="input" placeholder="Kovács János" value={sbNev} onChange={e => setSbNev(e.target.value)} />
                    </div>
                    <div className="form-group" style={{ gridColumn: '1 / -1', position: 'relative' }}>
                      <label className="label">Rendszám</label>
                      <input type="text" className="input" placeholder="ABC-123" style={{ textTransform: 'uppercase' }} value={sbRendszam}
                        autoComplete="off"
                        onChange={e => { onRendszamChange(e.target.value); setSbAutoId('') }}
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
                      {sbAutoId && <div style={{ fontSize: '0.72rem', color: 'var(--accent2)', marginTop: 3, display: 'flex', alignItems: 'center', gap: 4 }}><Icon name="check" size={11} strokeWidth={3} />Meglévő autóhoz kötve</div>}
                    </div>
                    <div className="form-group">
                      <label className="label">Email</label>
                      <input type="email" className="input" placeholder="email@..." value={sbEmail} onChange={e => setSbEmail(e.target.value)} />
                    </div>
                    <div className="form-group">
                      <label className="label">Telefon</label>
                      <input type="tel" className="input" inputMode="tel" placeholder="+36..." value={sbTelefon} onChange={e => setSbTelefon(sanitizePhone(e.target.value))} />
                    </div>
                    <div className="form-group" style={{ gridColumn: '1 / -1' }}>
                      <label className="label">Megjegyzés</label>
                      <input type="text" className="input" placeholder="Pl. olajcsere..." value={sbMegjegyzes} onChange={e => setSbMegjegyzes(e.target.value)} />
                    </div>
                  </div>

                  {sbEmail && sbIdo && (
                    <div style={{ fontSize: '0.78rem', color: 'var(--text2)', marginBottom: '0.5rem', display: 'flex', alignItems: 'center', gap: 5 }}>
                      <Icon name="mail" size={12} />
                      Visszaigazolót kap emailben
                    </div>
                  )}

                  <div style={{ display: 'flex', gap: 8, marginTop: '0.25rem' }}>
                    {can('appointment:write') && editAppt && (
                      <button type="button" onClick={deleteAppt} disabled={deleting} className="btn btn-ghost"
                        style={{ color: 'var(--error, #e53e3e)' }}>
                        {deleting ? '...' : 'Törlés'}
                      </button>
                    )}
                    {can('appointment:write') && (
                      <button type="submit" className="btn btn-primary" disabled={saving} style={{ flex: 1 }}>
                        {saving ? 'Mentés...' : editAppt ? 'Mentés' : `Foglalás – ${sbIdo || cellPopup?.slot || ''} (${durLabel(sbIdotartam)})`}
                      </button>
                    )}
                  </div>
                </form>
          </div>
        </div>
        )}

      </div>
    </>
  )
}
