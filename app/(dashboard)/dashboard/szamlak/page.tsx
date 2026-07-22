'use client'

import { useState, useEffect, useCallback } from 'react'
import Icon from '@/app/_components/Icon'
import { UpgradePrompt } from '@/app/_components/FeatureGate'
import { usePermissions } from '@/app/_hooks/usePermissions'

interface Tetel {
  megnevezes: string
  mennyiseg: number
  egyseg: string
  nettoAr: number
  afaKulcs: number
}

interface Szamla {
  id: string
  szamlaszam: string | null
  ugyfelNev: string
  ugyfelEmail: string | null
  tetelek: string
  nettoOsszeg: string
  bruttoOsszeg: string
  statusz: string
  createdAt: string
  createdByName?: string | null
  felvetel?: { rendszam: string } | null
}

const STATUSZ: Record<string, { label: string; color: string }> = {
  DRAFT: { label: 'Piszkozat', color: '#64748b' },
  KIALLITVA: { label: 'Kiállítva', color: '#db722a' },
  FIZETVE: { label: 'Fizetve', color: '#16a34a' },
  SZTORNOZVA: { label: 'Sztornózva', color: '#dc2626' },
}

const EMPTY_TETEL: Tetel = { megnevezes: '', mennyiseg: 1, egyseg: 'óra', nettoAr: 0, afaKulcs: 27 }

export default function SzamlakPage() {
  const { can } = usePermissions()
  const [szamlak, setSzamlak] = useState<Szamla[]>([])
  const [loading, setLoading] = useState(true)
  const [locked, setLocked] = useState(false)
  const [showForm, setShowForm] = useState(false)
  const [ugyfelNev, setUgyfelNev] = useState('')
  const [ugyfelEmail, setUgyfelEmail] = useState('')
  const [ugyfelCim, setUgyfelCim] = useState('')
  const [ugyfelAdoszam, setUgyfelAdoszam] = useState('')
  const [tetelek, setTetelek] = useState<Tetel[]>([{ ...EMPTY_TETEL }])
  const [megjegyzes, setMegjegyzes] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [msg, setMsg] = useState('')
  const [issuing, setIssuing] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetch('/api/szamlak')
      if (res.status === 403) { setLocked(true); return }
      const data = await res.json()
      if (Array.isArray(data)) setSzamlak(data)
    } finally { setLoading(false) }
  }, [])

  useEffect(() => { load() }, [load])

  function addTetel() { setTetelek(prev => [...prev, { ...EMPTY_TETEL }]) }
  function removeTetel(i: number) { setTetelek(prev => prev.filter((_, j) => j !== i)) }
  function updateTetel(i: number, field: keyof Tetel, value: string | number) {
    setTetelek(prev => prev.map((t, j) => j === i ? { ...t, [field]: value } : t))
  }

  const nettoTotal = tetelek.reduce((s, t) => s + t.mennyiseg * t.nettoAr, 0)
  const bruttoTotal = tetelek.reduce((s, t) => s + t.mennyiseg * t.nettoAr * (1 + t.afaKulcs / 100), 0)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault(); setSaving(true); setError('')
    try {
      const res = await fetch('/api/szamlak', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ugyfelNev, ugyfelEmail, ugyfelCim, ugyfelAdoszam, tetelek, megjegyzes }),
      })
      const data = await res.json()
      if (!res.ok) { setError(data.error || 'Hiba'); return }
      setMsg('Számla piszkozat létrehozva!')
      setShowForm(false); setUgyfelNev(''); setUgyfelEmail(''); setUgyfelCim('')
      setUgyfelAdoszam(''); setTetelek([{ ...EMPTY_TETEL }]); setMegjegyzes('')
      load()
    } finally { setSaving(false) }
  }

  async function handleKiallitas(id: string) {
    setIssuing(id); setError('')
    try {
      const res = await fetch(`/api/szamlak/${id}/kiallitas`, { method: 'POST' })
      const data = await res.json()
      if (!res.ok) { setError(data.error || 'Hiba a kiállításnál') }
      else {
        setMsg(`Számla kiállítva: ${data.szamlaszam}`)
        if (data.pdfUrl) window.open(data.pdfUrl, '_blank')
        load()
      }
    } finally { setIssuing(null) }
  }

  async function handleFizetve(id: string) {
    await fetch(`/api/szamlak/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ statusz: 'FIZETVE' }),
    })
    load()
  }

  async function handleStornо(id: string) {
    if (!confirm('Biztosan sztornózza a számlát?')) return
    await fetch(`/api/szamlak/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ statusz: 'SZTORNOZVA' }),
    })
    load()
  }

  async function handleDelete(id: string) {
    if (!confirm('Törli a piszkozatot?')) return
    await fetch(`/api/szamlak/${id}`, { method: 'DELETE' })
    load()
  }

  if (locked) {
    return (
      <>
        <div className="page-header">
          <div className="page-title"><Icon name="receipt" size={22} /> Számlák</div>
        </div>
        <UpgradePrompt requiredPlan="PROFESSIONAL" title="A számlázás Pro és Enterprise csomaggal érhető el" />
      </>
    )
  }

  return (
    <>
      <div className="page-header">
        <div>
          <div className="page-title"><Icon name="receipt" size={22} /> Számlák</div>
          <div className="page-subtitle">Számlázz.hu integráció · {szamlak.length} számla</div>
        </div>
        {can('invoice:write') && (
          <button className="btn btn-primary" onClick={() => setShowForm(v => !v)}>
            {showForm ? 'Mégse' : '+ Új számla'}
          </button>
        )}
      </div>

      <div className="page-body">
        {msg && <div className="alert alert-success mb-4">{msg}</div>}
        {error && <div className="alert alert-danger mb-4">{error}</div>}

        {showForm && (
          <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 12, padding: 24, marginBottom: 24 }}>
            <h3 style={{ margin: '0 0 16px', fontSize: '1rem', fontWeight: 700 }}>Új számla piszkozat</h3>
            <form onSubmit={handleSubmit}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12, marginBottom: 16 }}>
                {[
                  { label: 'Ügyfél neve *', value: ugyfelNev, onChange: setUgyfelNev, required: true },
                  { label: 'Email', value: ugyfelEmail, onChange: setUgyfelEmail },
                  { label: 'Cím', value: ugyfelCim, onChange: setUgyfelCim },
                  { label: 'Adószám', value: ugyfelAdoszam, onChange: setUgyfelAdoszam },
                ].map(f => (
                  <div key={f.label}>
                    <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4, color: 'var(--text2)' }}>{f.label}</label>
                    <input
                      type="text" value={f.value} onChange={e => f.onChange(e.target.value)} required={f.required}
                      style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg)', color: 'var(--text)', fontSize: 14, boxSizing: 'border-box' }}
                    />
                  </div>
                ))}
              </div>

              <div style={{ marginBottom: 16 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                  <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--text2)' }}>Tételek</label>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={addTetel}>+ Tétel</button>
                </div>
                {tetelek.map((t, i) => (
                  <div key={i} style={{ display: 'grid', gridTemplateColumns: '2fr 80px 80px 100px 70px auto', gap: 8, marginBottom: 8, alignItems: 'center' }}>
                    <input placeholder="Megnevezés" value={t.megnevezes} required
                      onChange={e => updateTetel(i, 'megnevezes', e.target.value)}
                      style={{ padding: '8px 10px', borderRadius: 7, border: '1px solid var(--border)', background: 'var(--bg)', color: 'var(--text)', fontSize: 13 }} />
                    <input type="number" placeholder="Menny." value={t.mennyiseg} min={0.01} step={0.01}
                      onChange={e => updateTetel(i, 'mennyiseg', Number(e.target.value))}
                      style={{ padding: '8px 10px', borderRadius: 7, border: '1px solid var(--border)', background: 'var(--bg)', color: 'var(--text)', fontSize: 13 }} />
                    <input placeholder="Egység" value={t.egyseg}
                      onChange={e => updateTetel(i, 'egyseg', e.target.value)}
                      style={{ padding: '8px 10px', borderRadius: 7, border: '1px solid var(--border)', background: 'var(--bg)', color: 'var(--text)', fontSize: 13 }} />
                    <input type="number" placeholder="Nettó ár" value={t.nettoAr} min={0}
                      onChange={e => updateTetel(i, 'nettoAr', Number(e.target.value))}
                      style={{ padding: '8px 10px', borderRadius: 7, border: '1px solid var(--border)', background: 'var(--bg)', color: 'var(--text)', fontSize: 13 }} />
                    <select value={t.afaKulcs} onChange={e => updateTetel(i, 'afaKulcs', Number(e.target.value))}
                      style={{ padding: '8px 10px', borderRadius: 7, border: '1px solid var(--border)', background: 'var(--bg)', color: 'var(--text)', fontSize: 13 }}>
                      <option value={27}>27%</option>
                      <option value={18}>18%</option>
                      <option value={5}>5%</option>
                      <option value={0}>0%</option>
                    </select>
                    {tetelek.length > 1 && (
                      <button type="button" className="btn btn-ghost btn-sm" aria-label="Tétel törlése" onClick={() => removeTetel(i)} style={{ color: 'var(--error)' }}><Icon name="x" size={14} /></button>
                    )}
                  </div>
                ))}
                <div style={{ textAlign: 'right', fontSize: 13, color: 'var(--text2)', marginTop: 4 }}>
                  Nettó: {nettoTotal.toLocaleString('hu-HU')} Ft · <strong>Bruttó: {Math.round(bruttoTotal).toLocaleString('hu-HU')} Ft</strong>
                </div>
              </div>

              <div style={{ marginBottom: 16 }}>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4, color: 'var(--text2)' }}>Megjegyzés</label>
                <input type="text" value={megjegyzes} onChange={e => setMegjegyzes(e.target.value)}
                  style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg)', color: 'var(--text)', fontSize: 14, boxSizing: 'border-box' }} />
              </div>

              <div style={{ display: 'flex', gap: 8 }}>
                <button type="submit" disabled={saving} className="btn btn-primary">
                  {saving ? 'Mentés...' : 'Piszkozat létrehozása'}
                </button>
                <button type="button" className="btn btn-ghost" onClick={() => setShowForm(false)}>Mégse</button>
              </div>
            </form>
          </div>
        )}

        {loading ? (
          <p style={{ color: 'var(--text2)', textAlign: 'center', padding: '2rem' }}>Betöltés...</p>
        ) : szamlak.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '3rem', color: 'var(--text2)' }}>
            <div style={{ marginBottom: 8, display: 'flex', justifyContent: 'center', color: 'var(--accent)' }}>
              <Icon name="receipt" size={40} strokeWidth={1.5} />
            </div>
            <div>Még nincs számla. Hozzon létre egy piszkozatot, majd állítsa ki a Számlázz.hu-n keresztül.</div>
          </div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Számlaszám</th>
                  <th>Ügyfél</th>
                  <th>Bruttó</th>
                  <th>Státusz</th>
                  <th>Dátum</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {szamlak.map(sz => {
                  const st = STATUSZ[sz.statusz] ?? { label: sz.statusz, color: '#64748b' }
                  return (
                    <tr key={sz.id}>
                      <td style={{ fontFamily: 'monospace', fontWeight: 700 }}>
                        {sz.szamlaszam || <span style={{ color: 'var(--text2)' }}>Piszkozat</span>}
                      </td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{sz.ugyfelNev}</div>
                        {sz.felvetel && <div style={{ fontSize: 12, color: 'var(--text2)' }}>{sz.felvetel.rendszam}</div>}
                        {sz.createdByName && <div style={{ fontSize: 11, color: 'var(--text2)' }}>Rögzítette: {sz.createdByName}</div>}
                      </td>
                      <td style={{ fontWeight: 700 }}>
                        {Math.round(parseFloat(sz.bruttoOsszeg)).toLocaleString('hu-HU')} Ft
                      </td>
                      <td>
                        <span style={{ fontSize: 12, fontWeight: 700, borderRadius: 6, padding: '3px 8px', background: `${st.color}20`, color: st.color }}>
                          {st.label}
                        </span>
                      </td>
                      <td style={{ fontSize: 13, color: 'var(--text2)' }}>
                        {new Date(sz.createdAt).toLocaleDateString('hu-HU')}
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: 4 }}>
                          {sz.szamlaszam && (
                            <a
                              href={`/api/szamlak/${sz.id}/pdf`} target="_blank" rel="noopener noreferrer"
                              className="btn btn-ghost btn-sm"
                              style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
                            >
                              <Icon name="download" size={13} /> Letöltés
                            </a>
                          )}
                          {can('invoice:write') && sz.statusz === 'DRAFT' && (
                            <>
                              <button className="btn btn-primary btn-sm" onClick={() => handleKiallitas(sz.id)}
                                disabled={issuing === sz.id}>
                                {issuing === sz.id ? '...' : 'Kiállítás'}
                              </button>
                              <button className="btn btn-ghost btn-sm" onClick={() => handleDelete(sz.id)}
                                style={{ color: 'var(--error)' }}>Törlés</button>
                            </>
                          )}
                          {can('invoice:write') && sz.statusz === 'KIALLITVA' && (
                            <>
                              <button className="btn btn-ghost btn-sm" onClick={() => handleFizetve(sz.id)}>Fizetve</button>
                              <button className="btn btn-ghost btn-sm" onClick={() => handleStornо(sz.id)}
                                style={{ color: 'var(--error)' }}>Sztornó</button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}

        <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 12, padding: 20, marginTop: 24 }}>
          <p style={{ margin: 0, fontSize: 13, color: 'var(--text2)' }}>
            A Számlázz.hu API kulcsát a{' '}
            <a href="/dashboard/beallitasok" style={{ color: 'var(--accent)' }}>Beállítások</a>
            {' '}oldalon adhatja meg. A kiállítás után a számla közvetlenül megjelenik a Számlázz.hu fiókjában.
          </p>
        </div>
      </div>
    </>
  )
}
