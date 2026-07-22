'use client'

import { useState, useEffect, useCallback } from 'react'
import Icon from '@/app/_components/Icon'
import { UpgradePrompt } from '@/app/_components/FeatureGate'
import { usePermissions } from '@/app/_hooks/usePermissions'

interface Alkatresz {
  id: string
  nev: string
  cikkszam: string | null
  keszlet: number
  egysegarar: string
  egyseg: string
  minimumKeszlet: number
  megjegyzes: string | null
  _count: { felhasznalatok: number }
}

const EMPTY_FORM = { nev: '', cikkszam: '', keszlet: 0, egysegarar: 0, egyseg: 'db', minimumKeszlet: 0, megjegyzes: '' }

export default function AlkatreszekPage() {
  const { can } = usePermissions()
  const [items, setItems] = useState<Alkatresz[]>([])
  const [loading, setLoading] = useState(true)
  const [locked, setLocked] = useState(false)
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState(EMPTY_FORM)
  const [editId, setEditId] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [msg, setMsg] = useState('')
  const [search, setSearch] = useState('')
  const [deltaTarget, setDeltaTarget] = useState<string | null>(null)
  const [delta, setDelta] = useState(0)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetch('/api/alkatreszek')
      if (res.status === 403) { setLocked(true); return }
      const data = await res.json()
      if (Array.isArray(data)) setItems(data)
    } finally { setLoading(false) }
  }, [])

  useEffect(() => { load() }, [load])

  function startEdit(item: Alkatresz) {
    setEditId(item.id)
    setForm({
      nev: item.nev,
      cikkszam: item.cikkszam || '',
      keszlet: item.keszlet,
      egysegarar: parseFloat(item.egysegarar),
      egyseg: item.egyseg,
      minimumKeszlet: item.minimumKeszlet,
      megjegyzes: item.megjegyzes || '',
    })
    setShowForm(true)
  }

  function resetForm() {
    setEditId(null); setForm(EMPTY_FORM); setShowForm(false); setError('')
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault(); setSaving(true); setError('')
    try {
      const url = editId ? `/api/alkatreszek/${editId}` : '/api/alkatreszek'
      const method = editId ? 'PATCH' : 'POST'
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      })
      const data = await res.json()
      if (!res.ok) { setError(data.error || 'Hiba történt'); return }
      setMsg(editId ? 'Alkatrész frissítve' : 'Alkatrész létrehozva')
      resetForm(); load()
    } finally { setSaving(false) }
  }

  async function handleDelete(id: string) {
    if (!confirm('Biztosan törli?')) return
    await fetch(`/api/alkatreszek/${id}`, { method: 'DELETE' })
    load()
  }

  async function handleDelta(id: string) {
    await fetch(`/api/alkatreszek/${id}/keszlet`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ delta }),
    })
    setDeltaTarget(null); setDelta(0); load()
  }

  const filtered = items.filter(i =>
    i.nev.toLowerCase().includes(search.toLowerCase()) ||
    (i.cikkszam || '').toLowerCase().includes(search.toLowerCase())
  )
  const lowStock = items.filter(i => i.keszlet <= i.minimumKeszlet && i.minimumKeszlet > 0)
  const totalValue = items.reduce((sum, i) => sum + parseFloat(i.egysegarar) * i.keszlet, 0)
  const totalUsage = items.reduce((sum, i) => sum + i._count.felhasznalatok, 0)

  if (locked) {
    return (
      <>
        <div className="page-header">
          <div className="page-title"><Icon name="wrench" size={22} /> Alkatrészek</div>
        </div>
        <UpgradePrompt requiredPlan="PROFESSIONAL" title="Az alkatrész- és készletkezelés Pro és Enterprise csomaggal érhető el" />
      </>
    )
  }

  return (
    <>
      <div className="page-header">
        <div>
          <div className="page-title"><Icon name="wrench" size={22} /> Alkatrészek</div>
          <div className="page-subtitle">Készletkezelés · {items.length} tétel</div>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
          <input
            type="text"
            placeholder="Keresés..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="input"
            style={{ width: 200, height: 38, fontSize: '0.875rem' }}
          />
          {can('alkatresz:write') && (
            <button className="btn btn-primary btn-sm" style={{ height: 38 }} onClick={() => { resetForm(); setShowForm(v => !v) }}>
              {showForm && !editId ? 'Mégse' : '+ Új alkatrész'}
            </button>
          )}
        </div>
      </div>

      <div className="page-body">
        {msg && <div className="alert alert-success mb-4">{msg}</div>}

        {/* Stat kártyák */}
        {items.length > 0 && (
          <div className="stats-grid mb-6">
            {([
              { icon: 'wrench',      label: 'Összes tétel',      value: items.length,                                              color: 'var(--accent)' },
              { icon: 'alert',       label: 'Alacsony készlet',  value: lowStock.length,                                           color: lowStock.length > 0 ? 'var(--error)' : 'var(--success)' },
              { icon: 'trending-up', label: 'Összes felhasználás', value: `${totalUsage}×`,                                       color: 'var(--accent)' },
              { icon: 'money',       label: 'Készletérték',      value: `${totalValue.toLocaleString('hu-HU')} Ft`,               color: 'var(--success)' },
            ] as { icon: import('@/app/_components/Icon').IconName; label: string; value: string | number; color: string }[]).map(s => (
              <div key={s.label} className="stat-card">
                <div className="stat-icon" style={{ color: s.color, borderColor: s.color === 'var(--error)' ? 'rgba(239,68,68,0.22)' : undefined, background: s.color === 'var(--error)' ? 'rgba(239,68,68,0.08)' : undefined }}>
                  <Icon name={s.icon} size={18} />
                </div>
                <div className="stat-number" style={{ fontSize: '1.625rem' }}>{s.value}</div>
                <div className="stat-label">{s.label}</div>
              </div>
            ))}
          </div>
        )}

        {lowStock.length > 0 && (
          <div className="alert alert-warning mb-4" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Icon name="alert" size={16} />
            {lowStock.length} alkatrész készlete elérte a minimumot: {lowStock.map(i => i.nev).join(', ')}
          </div>
        )}

        {showForm && (
          <div className="card" style={{ marginBottom: 24 }}>
            <h3 style={{ margin: '0 0 16px', fontSize: '1rem', fontWeight: 700 }}>
              {editId ? 'Alkatrész szerkesztése' : 'Új alkatrész'}
            </h3>
            {error && <div className="alert alert-danger mb-3">{error}</div>}
            <form onSubmit={handleSubmit}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12, marginBottom: 12 }}>
                {[
                  { label: 'Megnevezés *', key: 'nev', type: 'text', required: true },
                  { label: 'Cikkszám', key: 'cikkszam', type: 'text' },
                  { label: 'Készlet', key: 'keszlet', type: 'number' },
                  { label: 'Egységár (Ft)', key: 'egysegarar', type: 'number' },
                  { label: 'Egység', key: 'egyseg', type: 'text' },
                  { label: 'Min. készlet', key: 'minimumKeszlet', type: 'number' },
                ].map(f => (
                  <div key={f.key} className="form-group">
                    <label className="label">{f.label}</label>
                    <input
                      type={f.type} required={f.required}
                      value={form[f.key as keyof typeof form]}
                      onChange={e => setForm(prev => ({ ...prev, [f.key]: f.type === 'number' ? Number(e.target.value) : e.target.value }))}
                      className="input"
                    />
                  </div>
                ))}
              </div>
              <div className="form-group" style={{ marginBottom: 16 }}>
                <label className="label">Megjegyzés</label>
                <input
                  type="text" value={form.megjegyzes}
                  onChange={e => setForm(prev => ({ ...prev, megjegyzes: e.target.value }))}
                  className="input"
                />
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="submit" disabled={saving} className="btn btn-primary">
                  {saving ? 'Mentés...' : editId ? 'Mentés' : 'Létrehozás'}
                </button>
                <button type="button" className="btn btn-ghost" onClick={resetForm}>Mégse</button>
              </div>
            </form>
          </div>
        )}

        {loading ? (
          <p style={{ color: 'var(--text2)', textAlign: 'center', padding: '2rem' }}>Betöltés...</p>
        ) : filtered.length === 0 ? (
          search ? (
            <div className="card">
              <div className="empty-state">
                <div className="empty-state-icon"><Icon name="wrench" size={28} strokeWidth={1.5} /></div>
                <div className="empty-state-title">Nincs találat</div>
                <div className="empty-state-desc">Nincs &bdquo;{search}&rdquo; névvel vagy cikkszámmal alkatrész a nyilvántartásban.</div>
              </div>
            </div>
          ) : (
            <div className="card">
              <div className="empty-state">
                <div className="empty-state-icon"><Icon name="wrench" size={28} strokeWidth={1.5} /></div>
                <div className="empty-state-title">Kezdd el a készletkezelést</div>
                <div className="empty-state-desc">Vedd fel az első alkatrészt, és kövesd nyomon a raktárkészletet valós időben.</div>
                <ul className="empty-state-features">
                  <li>Kövesd az alkatrészek készletét és minimumát</li>
                  <li>Automatikus fogyás munkalap-felhasználásból</li>
                  <li>Alacsony készlet riasztás</li>
                  <li>Készletérték és felhasználási statisztika</li>
                </ul>
                {can('alkatresz:write') && (
                  <button className="btn btn-primary btn-sm" style={{ marginTop: '0.5rem' }} onClick={() => { resetForm(); setShowForm(true) }}>
                    Első alkatrész hozzáadása
                  </button>
                )}
              </div>
            </div>
          )
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Megnevezés</th>
                  <th>Cikkszám</th>
                  <th>Készlet</th>
                  <th>Egységár</th>
                  <th>Felhasználva</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {filtered.map(item => {
                  const low = item.minimumKeszlet > 0 && item.keszlet <= item.minimumKeszlet
                  return (
                    <tr key={item.id}>
                      <td style={{ fontWeight: 600 }}>
                        {item.nev}
                        {item.megjegyzes && <div style={{ fontSize: 12, color: 'var(--text2)', fontWeight: 400 }}>{item.megjegyzes}</div>}
                      </td>
                      <td style={{ color: 'var(--text2)', fontFamily: 'monospace' }}>{item.cikkszam || '–'}</td>
                      <td>
                        {deltaTarget === item.id ? (
                          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                            <input type="number" value={delta} onChange={e => setDelta(Number(e.target.value))}
                              style={{ width: 60, padding: '4px 6px', borderRadius: 6, border: '1px solid var(--border)', background: 'var(--bg)', color: 'var(--text)', fontSize: 13 }} />
                            <button className="btn btn-primary btn-sm" onClick={() => handleDelta(item.id)}>OK</button>
                            <button className="btn btn-ghost btn-sm" aria-label="Mégse" onClick={() => { setDeltaTarget(null); setDelta(0) }}><Icon name="x" size={14} /></button>
                          </div>
                        ) : (
                          <span
                            onClick={() => { setDeltaTarget(item.id); setDelta(0) }}
                            style={{ fontWeight: 700, cursor: 'pointer', color: low ? 'var(--error)' : 'inherit', borderBottom: '1px dashed var(--border)' }}
                            title="Kattints a készlet módosításához"
                          >
                            {item.keszlet} {item.egyseg}
                            {low && <Icon name="alert" size={12} style={{ marginLeft: 4, verticalAlign: 'middle' }} />}
                          </span>
                        )}
                      </td>
                      <td>{parseFloat(item.egysegarar).toLocaleString('hu-HU')} Ft</td>
                      <td style={{ color: 'var(--text2)' }}>{item._count.felhasznalatok}×</td>
                      <td>
                        {can('alkatresz:write') && (
                          <div style={{ display: 'flex', gap: 6 }}>
                            <button className="btn btn-ghost btn-sm" onClick={() => startEdit(item)}>Szerk.</button>
                            <button className="btn btn-ghost btn-sm" onClick={() => handleDelete(item.id)}
                              style={{ color: 'var(--error)' }}>Törlés</button>
                          </div>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  )
}
