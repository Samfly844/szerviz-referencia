'use client'

import { useState, useEffect } from 'react'
import Icon from '@/app/_components/Icon'

interface Lift { id: string; nev: string }
interface WorkingHour { nap: number; kezdes: string; vege: string; aktiv: boolean; slotPerc: number }

const NAP_NEVEK = ['Hétfő', 'Kedd', 'Szerda', 'Csütörtök', 'Péntek', 'Szombat', 'Vasárnap']
const SLOT_OPTIONS = [
  { v: 15, l: '15 perc' }, { v: 30, l: '30 perc' }, { v: 45, l: '45 perc' },
  { v: 60, l: '1 óra' }, { v: 90, l: '1,5 óra' }, { v: 120, l: '2 óra' },
]
const DEFAULT_HOURS: WorkingHour[] = Array.from({ length: 7 }, (_, nap) => ({
  nap, kezdes: '07:00', vege: '19:00', aktiv: true, slotPerc: 60,
}))

/**
 * Munkarend beállítása (emelők/szerelők + nyitvatartás + slot-méret).
 * Önálló panel: a Beállítások oldalon él, saját adatbetöltéssel.
 */
export default function MunkarendPanel() {
  const [lifts, setLifts] = useState<Lift[]>([])
  const [hours, setHours] = useState<WorkingHour[]>(DEFAULT_HOURS)
  const [savingH, setSavingH] = useState(false)
  const [savedH, setSavedH] = useState(false)

  // Lift management
  const [newLiftName, setNewLiftName] = useState('')
  const [savingLift, setSavingLift] = useState(false)
  const [editingLift, setEditingLift] = useState<string | null>(null)
  const [editLiftName, setEditLiftName] = useState('')

  useEffect(() => {
    fetch('/api/appointments/lifts')
      .then(r => r.json())
      .then(d => { if (Array.isArray(d)) setLifts(d) })
      .catch(() => {})
    fetch('/api/appointments/munkarend')
      .then(r => r.json())
      .then(d => { if (Array.isArray(d) && d.length > 0) setHours(d) })
      .catch(() => {})
  }, [])

  function updateHour(nap: number, field: keyof WorkingHour, value: unknown) {
    setHours(h => h.map(d => d.nap === nap ? { ...d, [field]: value } : d))
  }
  function updateSlotPerc(v: number) { setHours(h => h.map(d => ({ ...d, slotPerc: v }))) }

  async function saveHours() {
    setSavingH(true)
    try {
      await fetch('/api/appointments/munkarend', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(hours),
      })
      setSavedH(true); setTimeout(() => setSavedH(false), 2500)
    } catch { /* ignore */ }
    finally { setSavingH(false) }
  }

  async function addLift() {
    if (!newLiftName.trim()) return
    setSavingLift(true)
    try {
      const res = await fetch('/api/appointments/lifts', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nev: newLiftName.trim() }),
      })
      if (res.ok) {
        const lift = await res.json()
        setLifts(l => [...l, lift])
        setNewLiftName('')
      }
    } catch { /* ignore */ }
    finally { setSavingLift(false) }
  }

  async function saveLiftName(id: string) {
    if (!editLiftName.trim()) return
    const res = await fetch(`/api/appointments/lifts/${id}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nev: editLiftName.trim() }),
    })
    if (res.ok) {
      setLifts(l => l.map(x => x.id === id ? { ...x, nev: editLiftName.trim() } : x))
      setEditingLift(null)
    }
  }

  async function deleteLift(id: string) {
    if (!window.confirm('Biztos törli az emelőt? A meglévő időpontok megmaradnak.')) return
    const res = await fetch(`/api/appointments/lifts/${id}`, { method: 'DELETE' })
    if (res.ok) setLifts(l => l.filter(x => x.id !== id))
  }

  return (
    <div className="card">
      <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, marginBottom: '1.25rem', display: 'flex', alignItems: 'center', gap: 8 }}>
        <Icon name="calendar" size={18} /> Munkarend beállítása
      </div>

      {savedH && <div className="alert alert-success" style={{ marginBottom: '1rem', fontSize: '0.875rem', display: 'flex', alignItems: 'center', gap: 6 }}><Icon name="check" size={13} strokeWidth={3} />Elmentve</div>}

      {/* Emelők */}
      <div style={{ marginBottom: '1.5rem', paddingBottom: '1.5rem', borderBottom: '1px solid var(--border)' }}>
        <div style={{ fontWeight: 700, marginBottom: '0.75rem', fontSize: '0.9rem' }}>Emelők / Szerelők</div>
        {lifts.length === 0 && (
          <div style={{ fontSize: '0.85rem', color: 'var(--text2)', marginBottom: '0.75rem' }}>Még nincs emelő hozzáadva.</div>
        )}
        {lifts.map(lift => (
          <div key={lift.id} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.4rem' }}>
            {editingLift === lift.id ? (
              <>
                <input type="text" className="input" value={editLiftName} onChange={e => setEditLiftName(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') saveLiftName(lift.id) }} style={{ flex: 1 }} autoFocus />
                <button className="btn btn-primary btn-sm" onClick={() => saveLiftName(lift.id)}>Ment</button>
                <button className="btn btn-ghost btn-sm" aria-label="Mégse" onClick={() => setEditingLift(null)}><Icon name="x" size={14} /></button>
              </>
            ) : (
              <>
                <span style={{ flex: 1, fontSize: '0.9rem' }}>{lift.nev}</span>
                <button className="btn btn-ghost btn-sm" onClick={() => { setEditingLift(lift.id); setEditLiftName(lift.nev) }}>Átnevez</button>
                <button className="btn btn-ghost btn-sm" style={{ color: 'var(--error, #e53e3e)' }} onClick={() => deleteLift(lift.id)}>Töröl</button>
              </>
            )}
          </div>
        ))}
        <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.75rem' }}>
          <input type="text" className="input" placeholder="Pl. 1-es emelő" value={newLiftName}
            onChange={e => setNewLiftName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') addLift() }} style={{ flex: 1 }} />
          <button className="btn btn-primary btn-sm" onClick={addLift} disabled={!newLiftName.trim() || savingLift}>+ Hozzáad</button>
        </div>
      </div>

      {/* Slot méret */}
      <div style={{ marginBottom: '1.25rem' }}>
        <label className="label" style={{ marginBottom: '0.5rem', display: 'block' }}>Egy időpont hossza</label>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          {SLOT_OPTIONS.map(o => (
            <button key={o.v} type="button" onClick={() => updateSlotPerc(o.v)}
              className={`btn btn-sm ${hours[0]?.slotPerc === o.v ? 'btn-primary' : 'btn-ghost'}`}>{o.l}</button>
          ))}
        </div>
      </div>

      {/* Napok */}
      <div style={{ borderTop: '1px solid var(--border)', marginBottom: '1.25rem' }}>
        {[...hours].sort((a, b) => a.nap - b.nap).map(d => (
          <div key={d.nap} style={{ display: 'grid', gridTemplateColumns: '140px 90px 90px 1fr', gap: '0.75rem', alignItems: 'center', padding: '0.6rem 0', borderBottom: '1px solid var(--border)', opacity: d.aktiv ? 1 : 0.5 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <input type="checkbox" id={`nap-${d.nap}`} checked={d.aktiv} onChange={e => updateHour(d.nap, 'aktiv', e.target.checked)} />
              <label htmlFor={`nap-${d.nap}`} style={{ fontWeight: 600, cursor: 'pointer', fontSize: '0.9rem' }}>{NAP_NEVEK[d.nap]}</label>
            </div>
            {d.aktiv ? (
              <>
                <input type="time" className="input" value={d.kezdes} onChange={e => updateHour(d.nap, 'kezdes', e.target.value)} />
                <input type="time" className="input" value={d.vege} onChange={e => updateHour(d.nap, 'vege', e.target.value)} />
                <span style={{ fontSize: '0.8rem', color: 'var(--text2)' }}>{d.kezdes} – {d.vege}</span>
              </>
            ) : (
              <span style={{ gridColumn: 'span 3', fontSize: '0.85rem', color: 'var(--text2)' }}>Zárva</span>
            )}
          </div>
        ))}
      </div>

      <button onClick={saveHours} disabled={savingH} className="btn btn-primary btn-sm">
        {savingH ? 'Mentés...' : 'Mentés'}
      </button>
    </div>
  )
}
