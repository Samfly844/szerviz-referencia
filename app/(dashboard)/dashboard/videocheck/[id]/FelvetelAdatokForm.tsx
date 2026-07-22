'use client'

import { useState, useEffect, FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import Icon from '@/app/_components/Icon'
import { sanitizePhone } from '@/lib/inputSanitize'
import { grossToNet } from '@/lib/grossToNet'

const EGYSEG_LISTA = ['db', 'óra', 'perc', 'm', 'm²', 'm³', 'kg', 'l', 'csomag', 'készlet', 'klt.']
const AFA_OPCIOK = [
  { value: 0, label: '0% – Adómentes (AAM)' },
  { value: 5, label: '5% – Kedvezményes' },
  { value: 18, label: '18% – Kedvezményes' },
  { value: 27, label: '27% – Általános' },
]

interface AjanlatTetelForm {
  megnevezes: string
  mennyiseg: number
  egyseg: string
  nettoAr: number
}

export interface FelvetelFormInitial {
  rendszam: string
  alvazsszam: string
  ugyfelNev: string
  ugyfelEmail: string
  ugyfelTelefon: string
  keszito: string
  kesziteTelefon: string
  megjegyzes: string
  belsoMegjegyzes: string
  kategoria: string
  statusz: string
  ajanlat: {
    osszeg?: number
    leiras?: string
    ervenyesig?: string
    afaKulcs?: number
    tetelek?: { leiras: string; mennyiseg?: number; egyseg?: string; nettoAr?: number; osszeg: number }[]
  } | null
  isMajorWork: boolean
}

export default function FelvetelAdatokForm({ felvetelId, initial }: { felvetelId: string; initial: FelvetelFormInitial }) {
  const router = useRouter()

  const [form, setForm] = useState({
    rendszam: initial.rendszam,
    alvazsszam: initial.alvazsszam,
    ugyfelNev: initial.ugyfelNev,
    ugyfelEmail: initial.ugyfelEmail,
    ugyfelTelefon: initial.ugyfelTelefon,
    keszito: initial.keszito,
    kesziteTelefon: initial.kesziteTelefon,
    megjegyzes: initial.megjegyzes,
    belsoMegjegyzes: initial.belsoMegjegyzes,
    kategoria: initial.kategoria,
    statusz: initial.statusz || 'uj',
    isMajorWork: initial.isMajorWork ?? false,
  })

  function initItems(): AjanlatTetelForm[] {
    const a = initial.ajanlat
    if (a?.tetelek && a.tetelek.length > 0) {
      return a.tetelek.map(t => ({
        megnevezes: t.leiras,
        mennyiseg: t.mennyiseg ?? 1,
        egyseg: t.egyseg ?? 'db',
        nettoAr: t.nettoAr ?? grossToNet(t.osszeg, a.afaKulcs ?? 27),
      }))
    }
    if (a?.osszeg) {
      return [{ megnevezes: a.leiras?.trim() || 'Árajánlat', mennyiseg: 1, egyseg: 'db', nettoAr: grossToNet(a.osszeg, a.afaKulcs ?? 27) }]
    }
    return [{ megnevezes: '', mennyiseg: 1, egyseg: 'db', nettoAr: 0 }]
  }

  const [items, setItems] = useState<AjanlatTetelForm[]>(initItems)
  const [afaKulcs, setAfaKulcs] = useState(initial.ajanlat?.afaKulcs ?? 27)
  const [ervenyesig, setErvenyesig] = useState(initial.ajanlat?.ervenyesig ?? '')
  // Régi (tétel nélküli) ajánlatnál a leírás volt a tétel neve is — ne duplázzuk az új Megjegyzés mezőbe.
  const [leiras, setLeiras] = useState(initial.ajanlat?.tetelek?.length ? initial.ajanlat.leiras ?? '' : '')
  const [ajanlatAktiv, setAjanlatAktiv] = useState(!!initial.ajanlat)
  const [auto1Honap, setAuto1Honap] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    if (form.keszito && form.kesziteTelefon) return
    fetch('/api/auth/me')
      .then(r => r.json())
      .then(me => {
        setForm(f => ({
          ...f,
          keszito: f.keszito || me?.name || '',
          kesziteTelefon: f.kesziteTelefon || me?.phone || '',
        }))
      })
      .catch(() => {})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function plus1MonthISO() {
    const d = new Date()
    d.setMonth(d.getMonth() + 1)
    return d.toISOString().split('T')[0]
  }
  useEffect(() => {
    if (auto1Honap) setErvenyesig(plus1MonthISO())
  }, [auto1Honap])

  function v(name: keyof typeof form) {
    return {
      value: form[name] as string,
      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
        setForm(f => ({ ...f, [name]: e.target.value })),
    }
  }
  function vPhone(name: keyof typeof form) {
    return {
      value: form[name] as string,
      inputMode: 'tel' as const,
      onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
        setForm(f => ({ ...f, [name]: sanitizePhone(e.target.value) })),
    }
  }

  const updateItem = (idx: number, patch: Partial<AjanlatTetelForm>) =>
    setItems(arr => arr.map((it, i) => (i === idx ? { ...it, ...patch } : it)))
  const addItem = () =>
    setItems(arr => [...arr, { megnevezes: '', mennyiseg: 1, egyseg: 'db', nettoAr: 0 }])
  const removeItem = (idx: number) =>
    setItems(arr => (arr.length > 1 ? arr.filter((_, i) => i !== idx) : arr))
  const stepMennyiseg = (idx: number, dir: 1 | -1) => {
    const cur = items[idx].mennyiseg
    const next = Math.max(0, Math.round((cur + dir * 0.5) * 10) / 10)
    updateItem(idx, { mennyiseg: next })
  }

  const netto = items.reduce((s, it) => s + it.nettoAr * it.mennyiseg, 0)
  const brutto = Math.round(netto * (1 + afaKulcs / 100))

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (!form.rendszam) { setError('A rendszám kötelező'); return }
    setSaving(true); setError(null); setSaved(false)
    try {
      const validItems = items.filter(it => it.megnevezes.trim())
      const tetelek = validItems.map(it => ({
        leiras: it.megnevezes.trim(),
        mennyiseg: it.mennyiseg,
        egyseg: it.egyseg,
        nettoAr: it.nettoAr,
        osszeg: Math.round(it.nettoAr * it.mennyiseg * (1 + afaKulcs / 100)),
      }))
      const osszeg = tetelek.reduce((s, t) => s + t.osszeg, 0)
      const ajanlatJson = ajanlatAktiv && (tetelek.length > 0 || leiras)
        ? JSON.stringify({
            osszeg: osszeg || undefined,
            leiras: leiras || undefined,
            ervenyesig: ervenyesig || undefined,
            afaKulcs,
            tetelek: tetelek.length > 0 ? tetelek : undefined,
          })
        : null
      const res = await fetch(`/api/felvetelek/${felvetelId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          // A "– Nincs –" opció üres stringje nem érvényes enum-érték — null = kategória törlése
          kategoria: form.kategoria === '' ? null : form.kategoria,
          // null = ajánlat törlése (checkbox kikapcsolva)
          ajanlat: ajanlatJson,
        }),
      })
      if (!res.ok) {
        const d = await res.json().catch(() => ({}))
        setError(d.error || 'Mentési hiba')
        return
      }
      setSaved(true)
      router.refresh()
    } catch {
      setError('Hálózati hiba')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="card">
      <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, marginBottom: '1rem' }}>
        Adatok
      </div>
      <form onSubmit={handleSubmit}>
        {error && <div className="alert alert-error mb-4">{error}</div>}
        {saved && !error && <div className="alert alert-success mb-4">Mentve.</div>}

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem', marginBottom: '0.75rem' }}>
          {/* Rendszám */}
          <div className="form-group" style={{ gridColumn: '1 / -1' }}>
            <label className="label">Rendszám *</label>
            <input type="text" className="input" placeholder="ABC-123" style={{ textTransform: 'uppercase' }} {...v('rendszam')} />
          </div>
          {/* Alvázszám */}
          <div className="form-group" style={{ gridColumn: '1 / -1' }}>
            <label className="label" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span>Alvázszám</span>
              <span style={{ fontSize: '0.75rem', fontWeight: 400, color: form.alvazsszam.length === 17 ? 'var(--color-success, #22c55e)' : 'var(--text3)' }}>
                {form.alvazsszam.length} / 17
              </span>
            </label>
            <input type="text" className="input" placeholder="WBA1234567890" maxLength={17} style={{ textTransform: 'uppercase' }} {...v('alvazsszam')} />
          </div>
          {/* Ügyfél neve */}
          <div className="form-group">
            <label className="label">Ügyfél neve</label>
            <input type="text" className="input" placeholder="Kovács János" {...v('ugyfelNev')} />
          </div>
          {/* Ügyfél email */}
          <div className="form-group">
            <label className="label">Ügyfél email</label>
            <input type="email" className="input" placeholder="kovacs@email.hu" {...v('ugyfelEmail')} />
          </div>
          {/* Ügyfél telefon */}
          <div className="form-group">
            <label className="label">Ügyfél telefon</label>
            <input type="tel" className="input" placeholder="+36 30 123 4567" {...vPhone('ugyfelTelefon')} />
          </div>
          {/* Kategória */}
          <div className="form-group">
            <label className="label">Kategória</label>
            <select className="input" value={form.kategoria} onChange={e => setForm(f => ({ ...f, kategoria: e.target.value }))}>
              <option value="">– Nincs –</option>
              <option value="kulso">Külső</option>
              <option value="belso">Belső</option>
              <option value="motor">Motor</option>
              <option value="alvaz">Alváz</option>
              <option value="egyeb">Egyéb</option>
            </select>
          </div>
          {/* Készítő neve */}
          <div className="form-group">
            <label className="label">Készítő neve</label>
            <input type="text" className="input" placeholder="Nagy Péter" {...v('keszito')} />
          </div>
          {/* Készítő telefon */}
          <div className="form-group">
            <label className="label">Készítő telefon</label>
            <input type="tel" className="input" placeholder="+36 30..." {...vPhone('kesziteTelefon')} />
          </div>
          {/* Megjegyzés */}
          <div className="form-group" style={{ gridColumn: '1 / -1' }}>
            <label className="label">Megjegyzés (ügyfélnek is látható)</label>
            <textarea className="input" rows={2} placeholder="Megjegyzések..." {...v('megjegyzes')} />
          </div>
          {/* Belső megjegyzés */}
          <div className="form-group" style={{ gridColumn: '1 / -1' }}>
            <label className="label" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <Icon name="lock" size={13} /> Belső megjegyzés
              <span style={{ fontSize: '0.75rem', fontWeight: 400, color: 'var(--text3)' }}>— csak csapat látja</span>
            </label>
            <textarea className="input" rows={2} placeholder="Belső megjegyzés..." {...v('belsoMegjegyzes')} />
          </div>
          {/* isMajorWork */}
          <div className="form-group" style={{ gridColumn: '1 / -1' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', fontSize: '0.875rem' }}>
              <input
                type="checkbox"
                checked={form.isMajorWork}
                onChange={e => setForm(f => ({ ...f, isMajorWork: e.target.checked }))}
              />
              <span style={{ fontWeight: 600 }}>Főbb munka</span>
              <span style={{ color: 'var(--text3)', fontSize: '0.75rem' }}>— kiemelt a jármű előéletében</span>
            </label>
          </div>
        </div>

        {/* Ajánlat szekció */}
        <div style={{ marginBottom: '0.75rem', padding: '0.75rem', background: 'var(--bg2)', borderRadius: 'var(--radius-sm)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: ajanlatAktiv ? '0.75rem' : 0 }}>
            <div style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.875rem' }}>
              <Icon name="money" size={14} /> Ajánlat
            </div>
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.8125rem', cursor: 'pointer' }}>
              <input type="checkbox" checked={ajanlatAktiv} onChange={e => setAjanlatAktiv(e.target.checked)} />
              Ajánlat küldése
            </label>
          </div>
          {ajanlatAktiv && (
            <>
              <div style={{ overflowX: 'auto', marginBottom: '0.5rem' }}>
                <table style={{ width: '100%', minWidth: 560, borderCollapse: 'collapse', fontSize: '0.8125rem' }}>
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
                            placeholder="Pl. Fékbetét csere, Munkadíj..."
                            value={it.megnevezes}
                            onChange={e => updateItem(idx, { megnevezes: e.target.value })}
                          />
                        </td>
                        <td style={td}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                            <button type="button" onClick={() => stepMennyiseg(idx, -1)} className="btn btn-ghost btn-sm" style={{ padding: '4px 8px', lineHeight: 1 }}>−</button>
                            <input
                              className="input no-spin"
                              type="number"
                              step={0.5}
                              min={0}
                              value={it.mennyiseg}
                              onChange={e => updateItem(idx, { mennyiseg: Number(e.target.value) })}
                              style={{ width: 64, textAlign: 'center' }}
                            />
                            <button type="button" onClick={() => stepMennyiseg(idx, 1)} className="btn btn-ghost btn-sm" style={{ padding: '4px 8px', lineHeight: 1 }}>+</button>
                          </div>
                        </td>
                        <td style={td}>
                          <select
                            className="input"
                            value={it.egyseg}
                            onChange={e => updateItem(idx, { egyseg: e.target.value })}
                            style={{ width: 100 }}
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
                            placeholder="0"
                            value={it.nettoAr === 0 ? '' : it.nettoAr}
                            onChange={e => updateItem(idx, { nettoAr: Number(e.target.value) })}
                            style={{ width: 100 }}
                          />
                        </td>
                        <td style={{ ...td, fontWeight: 600, whiteSpace: 'nowrap' }}>
                          {(it.nettoAr * it.mennyiseg).toLocaleString('hu-HU')} Ft
                        </td>
                        <td style={td}>
                          {items.length > 1 && (
                            <button type="button" onClick={() => removeItem(idx)} className="btn btn-ghost btn-sm" style={{ color: '#ef4444' }}>
                              <Icon name="trash" size={12} />
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <button type="button" onClick={addItem} className="btn btn-ghost btn-sm" style={{ marginBottom: '0.75rem' }}>
                <Icon name="plus" size={12} /> Tétel hozzáadása
              </button>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
                <div className="form-group">
                  <label className="label">Érvényesség</label>
                  <input type="date" className="input" disabled={auto1Honap} value={ervenyesig} onChange={e => setErvenyesig(e.target.value)} />
                  <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.78rem', marginTop: '0.35rem', cursor: 'pointer', color: 'var(--text3)' }}>
                    <input type="checkbox" checked={auto1Honap} onChange={e => setAuto1Honap(e.target.checked)} />
                    1 hónap automatikusan
                  </label>
                </div>
                <div className="form-group">
                  <label className="label">ÁFA kulcs</label>
                  <select className="input" value={afaKulcs} onChange={e => setAfaKulcs(Number(e.target.value))}>
                    {AFA_OPCIOK.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </select>
                </div>
                <div className="form-group" style={{ gridColumn: '1 / -1' }}>
                  <label className="label">Megjegyzés</label>
                  <textarea className="input" rows={2} placeholder="Pl. Az ajánlat 1 hónapig érvényes..." value={leiras} onChange={e => setLeiras(e.target.value)} />
                </div>
              </div>

              <div style={{ marginTop: '0.75rem', paddingTop: '0.75rem', borderTop: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: 2, fontSize: '0.8125rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: 'var(--text3)' }}>Nettó:</span>
                  <span>{netto.toLocaleString('hu-HU')} Ft</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: 'var(--text3)' }}>ÁFA ({afaKulcs}%):</span>
                  <span>{(brutto - netto).toLocaleString('hu-HU')} Ft</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '1rem', fontWeight: 700 }}>
                  <span>Bruttó:</span>
                  <span style={{ color: 'var(--accent)' }}>{brutto.toLocaleString('hu-HU')} Ft</span>
                </div>
              </div>
            </>
          )}
        </div>

        <div style={{ display: 'flex', gap: '0.75rem' }}>
          <button type="submit" className="btn btn-primary btn-sm" disabled={saving}>{saving ? 'Mentés...' : 'Mentés'}</button>
        </div>
      </form>
    </div>
  )
}

const th: React.CSSProperties = { padding: '0.4rem 0.5rem', textAlign: 'left', fontSize: '0.68rem', textTransform: 'uppercase', color: 'var(--text3)', fontWeight: 600 }
const td: React.CSSProperties = { padding: '0.35rem 0.5rem', verticalAlign: 'middle' }
