'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import Icon from '@/app/_components/Icon'

const AFA_OPCIOK = [
  { value: 0,  label: '0% – Adómentes (AAM)' },
  { value: 5,  label: '5% – Kedvezményes' },
  { value: 18, label: '18% – Kedvezményes' },
  { value: 27, label: '27% – Általános' },
]

const EGYSEG_LISTA = ['db', 'óra', 'perc', 'm', 'm²', 'm³', 'kg', 'l', 'csomag', 'készlet', 'klt.']

interface Item {
  megnevezes: string
  mennyiseg: number
  egyseg: string
  nettoAr: number
  afaKulcs: number
}

interface InitialData {
  ugyfelNev?: string
  ugyfelEmail?: string | null
  ugyfelTelefon?: string | null
  rendszam?: string | null
  ervenyesIg?: Date | string | null
  megjegyzes?: string | null
  afaKulcs?: number
  tetelek?: Item[]
}

interface Props {
  mode: 'new' | 'edit'
  id?: string
  initialData?: InitialData
  felvetelId?: string
}

function formatDateInput(val: Date | string | null | undefined): string {
  if (!val) return ''
  const d = typeof val === 'string' ? new Date(val) : val
  if (isNaN(d.getTime())) return ''
  return d.toISOString().slice(0, 10)
}

export default function AjanlatForm({ mode, id, initialData, felvetelId }: Props) {
  const router = useRouter()
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [autoHonap, setAutoHonap] = useState(false)

  const [form, setForm] = useState({
    ugyfelNev: initialData?.ugyfelNev || '',
    ugyfelEmail: initialData?.ugyfelEmail || '',
    ugyfelTelefon: initialData?.ugyfelTelefon || '',
    rendszam: initialData?.rendszam || '',
    ervenyesIg: formatDateInput(initialData?.ervenyesIg),
    megjegyzes: initialData?.megjegyzes || '',
    afaKulcs: initialData?.afaKulcs ?? 27,
  })

  const [items, setItems] = useState<Item[]>(
    initialData?.tetelek && initialData.tetelek.length > 0
      ? initialData.tetelek
      : [{ megnevezes: '', mennyiseg: 1, egyseg: 'db', nettoAr: 0, afaKulcs: 27 }]
  )

  useEffect(() => {
    if (!autoHonap) return
    const d = new Date()
    d.setMonth(d.getMonth() + 1)
    setForm(s => ({ ...s, ervenyesIg: d.toISOString().slice(0, 10) }))
  }, [autoHonap])

  const setField = (k: keyof typeof form, v: string | number) =>
    setForm(s => ({ ...s, [k]: v }))

  const updateItem = (idx: number, patch: Partial<Item>) =>
    setItems(arr => arr.map((it, i) => (i === idx ? { ...it, ...patch } : it)))

  const addItem = () =>
    setItems(arr => [...arr, { megnevezes: '', mennyiseg: 1, egyseg: 'db', nettoAr: 0, afaKulcs: form.afaKulcs }])

  const removeItem = (idx: number) =>
    setItems(arr => (arr.length > 1 ? arr.filter((_, i) => i !== idx) : arr))

  const stepMennyiseg = (idx: number, dir: 1 | -1) => {
    const cur = items[idx].mennyiseg
    const next = Math.max(0, Math.round((cur + dir * 0.5) * 10) / 10)
    updateItem(idx, { mennyiseg: next })
  }

  const netto = items.reduce((s, t) => s + t.nettoAr * t.mennyiseg, 0)
  const brutto = Math.round(netto * (1 + form.afaKulcs / 100))

  const submit = async () => {
    if (submitting) return
    if (!form.ugyfelNev.trim()) { setError('Ügyfél neve kötelező'); return }
    if (items.some(it => !it.megnevezes.trim())) { setError('Minden tételhez kell megnevezés'); return }
    setSubmitting(true)
    setError('')
    try {
      const payload = {
        ...(mode === 'new' && felvetelId ? { felvetelId } : {}),
        ugyfelNev: form.ugyfelNev.trim(),
        ugyfelEmail: form.ugyfelEmail.trim() || null,
        ugyfelTelefon: form.ugyfelTelefon.trim() || null,
        rendszam: form.rendszam.trim() || null,
        ervenyesIg: form.ervenyesIg || null,
        megjegyzes: form.megjegyzes.trim() || null,
        afaKulcs: form.afaKulcs,
        tetelek: items.map(it => ({
          ...it,
          megnevezes: it.megnevezes.trim(),
          mennyiseg: Number(it.mennyiseg) || 0,
          nettoAr: Number(it.nettoAr) || 0,
          afaKulcs: Number(it.afaKulcs) || form.afaKulcs,
        })),
      }

      const res = mode === 'edit'
        ? await fetch(`/api/ajanlatok/${id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          })
        : await fetch('/api/ajanlatok', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          })

      const json = await res.json()
      if (!res.ok) { setError(json.error || 'Hiba történt'); setSubmitting(false); return }
      router.push(`/dashboard/ajanlatok/${mode === 'edit' ? id : json.id}`)
    } catch {
      setError('Hálózati hiba')
      setSubmitting(false)
    }
  }

  const inputStyle: React.CSSProperties = {}

  return (
    <div className="page">
      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h1 className="page-title">
          <Icon name={mode === 'edit' ? 'pencil' : 'plus'} size={20} />
          {mode === 'edit' ? 'Árajánlat szerkesztése' : 'Új árajánlat'}
        </h1>
        <Link href={mode === 'edit' && id ? `/dashboard/ajanlatok/${id}` : '/dashboard/ajanlatok'} className="btn btn-ghost btn-sm">
          <Icon name="arrow-left" size={14} /> Vissza
        </Link>
      </div>

      <div className="card" style={{ padding: '1.25rem' }}>
        <h2 style={{ fontSize: '0.85rem', textTransform: 'uppercase', color: 'var(--text2)', marginBottom: 12 }}>Ügyfél</h2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12, marginBottom: 24 }}>
          <input
            className="input"
            placeholder="Ügyfél neve *"
            value={form.ugyfelNev}
            onChange={e => setField('ugyfelNev', e.target.value)}
            style={inputStyle}
          />
          <input
            className="input"
            placeholder="Email"
            type="email"
            value={form.ugyfelEmail}
            onChange={e => setField('ugyfelEmail', e.target.value)}
            style={inputStyle}
          />
          <input
            className="input"
            placeholder="Telefon"
            value={form.ugyfelTelefon}
            onChange={e => setField('ugyfelTelefon', e.target.value)}
            style={inputStyle}
          />
          <input
            className="input"
            placeholder="Rendszám"
            value={form.rendszam}
            onChange={e => setField('rendszam', e.target.value)}
            style={inputStyle}
          />
        </div>

        <h2 style={{ fontSize: '0.85rem', textTransform: 'uppercase', color: 'var(--text2)', marginBottom: 12 }}>Tételek</h2>
        <div style={{ overflowX: 'auto', marginBottom: 12 }}>
          <table style={{ width: '100%', minWidth: 700, borderCollapse: 'collapse', fontSize: '0.875rem' }}>
            <thead>
              <tr style={{ background: 'var(--surface2)' }}>
                <th style={th}>Megnevezés</th>
                <th style={th}>Mennyiség</th>
                <th style={th}>Egység</th>
                <th style={th}>Nettó ár</th>
                <th style={th}>Összesen</th>
                <th style={th}></th>
              </tr>
            </thead>
            <tbody>
              {items.map((it, idx) => (
                <tr key={idx} style={{ borderTop: '1px solid var(--border)' }}>
                  <td style={td}>
                    <input
                      className="input"
                      value={it.megnevezes}
                      onChange={e => updateItem(idx, { megnevezes: e.target.value })}
                      style={inputStyle}
                    />
                  </td>
                  <td style={td}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                      <button
                        type="button"
                        onClick={() => stepMennyiseg(idx, -1)}
                        className="btn btn-ghost btn-sm"
                        style={{ padding: '4px 8px', lineHeight: 1 }}
                      >−</button>
                      <input
                        className="input no-spin"
                        type="number"
                        step={0.5}
                        min={0}
                        value={it.mennyiseg}
                        onChange={e => updateItem(idx, { mennyiseg: Number(e.target.value) })}
                        style={{ width: 72, textAlign: 'center', ...inputStyle }}
                      />
                      <button
                        type="button"
                        onClick={() => stepMennyiseg(idx, 1)}
                        className="btn btn-ghost btn-sm"
                        style={{ padding: '4px 8px', lineHeight: 1 }}
                      >+</button>
                    </div>
                  </td>
                  <td style={td}>
                    <select
                      className="input"
                      value={it.egyseg}
                      onChange={e => updateItem(idx, { egyseg: e.target.value })}
                      style={{ width: 110, ...inputStyle }}
                    >
                      {!EGYSEG_LISTA.includes(it.egyseg) && it.egyseg && (
                        <option value={it.egyseg}>{it.egyseg}</option>
                      )}
                      {EGYSEG_LISTA.map(o => <option key={o} value={o}>{o}</option>)}
                    </select>
                  </td>
                  <td style={td}>
                    <input
                      className="input"
                      type="number"
                      min={0}
                      value={it.nettoAr === 0 ? '' : it.nettoAr}
                      onChange={e => updateItem(idx, { nettoAr: Number(e.target.value) })}
                      style={{ width: 110, ...inputStyle }}
                      placeholder="0"
                    />
                  </td>
                  <td style={{ ...td, fontWeight: 600 }}>
                    {(it.nettoAr * it.mennyiseg).toLocaleString('hu-HU')} Ft
                  </td>
                  <td style={td}>
                    {items.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeItem(idx)}
                        className="btn btn-ghost btn-sm"
                        style={{ color: '#ef4444' }}
                      >
                        <Icon name="trash" size={12} />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <button type="button" onClick={addItem} className="btn btn-ghost btn-sm" style={{ marginBottom: 24 }}>
          <Icon name="plus" size={12} /> Új tétel hozzáadása
        </button>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12, marginBottom: 16 }}>
          <div>
            <label style={{ display: 'block', fontSize: '0.75rem', marginBottom: 4, color: 'var(--text2)' }}>Érvényes (dátum)</label>
            <input
              className="input"
              type="date"
              value={form.ervenyesIg}
              onChange={e => { setAutoHonap(false); setField('ervenyesIg', e.target.value) }}
              style={inputStyle}
            />
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 6, cursor: 'pointer', fontSize: '0.8rem', color: 'var(--text2)' }}>
              <input
                type="checkbox"
                checked={autoHonap}
                onChange={e => setAutoHonap(e.target.checked)}
                style={{ accentColor: 'var(--accent)', width: 14, height: 14 }}
              />
              1 hónap érvényesség (automatikus)
            </label>
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '0.75rem', marginBottom: 4, color: 'var(--text2)' }}>ÁFA kulcs</label>
            <select
              className="input"
              value={form.afaKulcs}
              onChange={e => setField('afaKulcs', Number(e.target.value))}
              style={inputStyle}
            >
              {AFA_OPCIOK.map(o => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          </div>
        </div>

        <div style={{ marginBottom: 16 }}>
          <label style={{ display: 'block', fontSize: '0.75rem', marginBottom: 4, color: 'var(--text2)' }}>Megjegyzés</label>
          <textarea
            className="input"
            rows={3}
            value={form.megjegyzes}
            onChange={e => setField('megjegyzes', e.target.value)}
            style={{ width: '100%', ...inputStyle }}
          />
        </div>

        <div style={{ background: 'var(--surface2)', padding: '1rem 1.25rem', borderRadius: 8, marginBottom: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.9rem' }}>
            <span style={{ color: 'var(--text2)' }}>Nettó:</span>
            <strong>{netto.toLocaleString('hu-HU')} Ft</strong>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.9rem', marginTop: 4 }}>
            <span style={{ color: 'var(--text2)' }}>ÁFA ({form.afaKulcs}%):</span>
            <strong>{(brutto - netto).toLocaleString('hu-HU')} Ft</strong>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '1.1rem', marginTop: 8, paddingTop: 8, borderTop: '1px solid var(--border)' }}>
            <strong>Bruttó:</strong>
            <strong style={{ color: 'var(--accent)' }}>{brutto.toLocaleString('hu-HU')} Ft</strong>
          </div>
        </div>

        {error && (
          <div style={{ padding: 10, background: 'rgba(239,68,68,0.1)', color: '#b91c1c', borderRadius: 8, marginBottom: 12 }}>
            {error}
          </div>
        )}

        <button type="button" onClick={submit} disabled={submitting} className="btn btn-primary">
          {submitting ? 'Mentés…' : mode === 'edit' ? 'Változások mentése' : 'Árajánlat létrehozása'}
        </button>
      </div>
    </div>
  )
}

const th: React.CSSProperties = { padding: '0.5rem 0.75rem', textAlign: 'left', fontSize: '0.7rem', textTransform: 'uppercase', color: 'var(--text2)', fontWeight: 600 }
const td: React.CSSProperties = { padding: '0.5rem 0.75rem', verticalAlign: 'middle' }
