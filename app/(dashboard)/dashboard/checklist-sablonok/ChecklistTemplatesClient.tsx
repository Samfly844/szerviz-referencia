'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Icon from '@/app/_components/Icon'

export interface ChecklistItem {
  id: string
  szoveg: string
  kotelezo?: boolean
}

export interface TemplateDTO {
  id: string
  nev: string
  leiras: string | null
  aktiv: boolean
  sorrend: number
  tetelek: ChecklistItem[]
}

interface Props {
  initialTemplates: TemplateDTO[]
}

function newItem(): ChecklistItem {
  return { id: Math.random().toString(36).slice(2, 10), szoveg: '', kotelezo: false }
}

export default function ChecklistTemplatesClient({ initialTemplates }: Props) {
  const router = useRouter()
  const [templates, setTemplates] = useState<TemplateDTO[]>(initialTemplates)
  const [editing, setEditing] = useState<TemplateDTO | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function startNew() {
    setError(null)
    setEditing({ id: '', nev: '', leiras: '', aktiv: true, sorrend: templates.length, tetelek: [newItem()] })
  }

  function startEdit(t: TemplateDTO) {
    setError(null)
    setEditing({ ...t, tetelek: t.tetelek.length ? t.tetelek.map((i) => ({ ...i })) : [newItem()] })
  }

  async function save() {
    if (!editing) return
    if (!editing.nev.trim()) { setError('A sablon neve kötelező.'); return }
    const tetelek = editing.tetelek.filter((i) => i.szoveg.trim())
    if (tetelek.length === 0) { setError('Adj meg legalább egy ellenőrzési pontot.'); return }

    setSaving(true)
    setError(null)
    const isNew = !editing.id
    const payload = {
      nev: editing.nev.trim(),
      leiras: editing.leiras?.trim() || '',
      aktiv: editing.aktiv,
      sorrend: editing.sorrend,
      tetelek: tetelek.map((i) => ({ id: i.id, szoveg: i.szoveg.trim(), kotelezo: !!i.kotelezo })),
    }
    try {
      const res = await fetch(
        isNew ? '/api/checklist-templates' : `/api/checklist-templates/${editing.id}`,
        {
          method: isNew ? 'POST' : 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        },
      )
      if (!res.ok) {
        const d = await res.json().catch(() => ({}))
        throw new Error(d.error || 'Mentés sikertelen')
      }
      setEditing(null)
      router.refresh()
      // optimista lokális frissítés a refresh-ig
      const saved = await res.json()
      setTemplates((prev) => {
        const dto: TemplateDTO = { ...saved, tetelek: payload.tetelek }
        return isNew ? [...prev, dto] : prev.map((t) => (t.id === dto.id ? dto : t))
      })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Hiba történt')
    } finally {
      setSaving(false)
    }
  }

  async function remove(id: string) {
    if (!confirm('Biztosan törlöd ezt a sablont?')) return
    try {
      const res = await fetch(`/api/checklist-templates/${id}`, { method: 'DELETE' })
      if (!res.ok) throw new Error()
      setTemplates((prev) => prev.filter((t) => t.id !== id))
      router.refresh()
    } catch {
      setError('A törlés nem sikerült.')
    }
  }

  // ── Szerkesztő nézet ──
  if (editing) {
    return (
      <div className="card" style={{ maxWidth: 640 }}>
        <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: '1.0625rem', marginBottom: '1rem' }}>
          {editing.id ? 'Sablon szerkesztése' : 'Új checklist sablon'}
        </div>

        {error && (
          <div className="alert alert-error" style={{ marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: 8 }}>
            <Icon name="alert" size={15} /> {error}
          </div>
        )}

        <label className="form-label" style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 600, marginBottom: 4 }}>Sablon neve</label>
        <input
          className="input"
          value={editing.nev}
          onChange={(e) => setEditing({ ...editing, nev: e.target.value })}
          placeholder="pl. Nagyszerviz átvizsgálás"
          style={{ marginBottom: '0.875rem', width: '100%' }}
        />

        <label className="form-label" style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 600, marginBottom: 4 }}>Leírás (opcionális)</label>
        <input
          className="input"
          value={editing.leiras ?? ''}
          onChange={(e) => setEditing({ ...editing, leiras: e.target.value })}
          placeholder="Rövid leírás a sablonról"
          style={{ marginBottom: '1.25rem', width: '100%' }}
        />

        <div style={{ fontSize: '0.8125rem', fontWeight: 600, marginBottom: '0.5rem' }}>Ellenőrzési pontok</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', marginBottom: '0.875rem' }}>
          {editing.tetelek.map((item, idx) => (
            <div key={item.id} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ color: 'var(--text3)', fontSize: '0.8125rem', width: 20, textAlign: 'right' }}>{idx + 1}.</span>
              <input
                className="input"
                value={item.szoveg}
                onChange={(e) => {
                  const tetelek = [...editing.tetelek]
                  tetelek[idx] = { ...item, szoveg: e.target.value }
                  setEditing({ ...editing, tetelek })
                }}
                placeholder="pl. Fékbetét állapota"
                style={{ flex: 1 }}
              />
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: '0.75rem', color: 'var(--text2)', whiteSpace: 'nowrap' }}>
                <input
                  type="checkbox"
                  checked={!!item.kotelezo}
                  onChange={(e) => {
                    const tetelek = [...editing.tetelek]
                    tetelek[idx] = { ...item, kotelezo: e.target.checked }
                    setEditing({ ...editing, tetelek })
                  }}
                />
                kötelező
              </label>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                aria-label="Pont törlése"
                onClick={() => setEditing({ ...editing, tetelek: editing.tetelek.filter((_, i) => i !== idx) })}
              >
                <Icon name="trash" size={14} />
              </button>
            </div>
          ))}
        </div>

        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => setEditing({ ...editing, tetelek: [...editing.tetelek, newItem()] })}
          style={{ marginBottom: '1.25rem', display: 'inline-flex', alignItems: 'center', gap: 6 }}
        >
          <Icon name="plus" size={14} /> Pont hozzáadása
        </button>

        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn btn-primary" disabled={saving} onClick={save}>
            {saving ? 'Mentés…' : 'Mentés'}
          </button>
          <button className="btn btn-ghost" disabled={saving} onClick={() => { setEditing(null); setError(null) }}>
            Mégse
          </button>
        </div>
      </div>
    )
  }

  // ── Lista nézet ──
  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '1rem' }}>
        <button className="btn btn-primary" onClick={startNew} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <Icon name="plus" size={16} /> Új sablon
        </button>
      </div>

      {error && (
        <div className="alert alert-error" style={{ marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: 8 }}>
          <Icon name="alert" size={15} /> {error}
        </div>
      )}

      {templates.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: '3rem 2rem', color: 'var(--text2)' }}>
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '1rem', color: 'var(--accent)' }}>
            <Icon name="clipboard" size={40} strokeWidth={1.5} />
          </div>
          <div style={{ fontFamily: 'var(--font-display)', fontSize: '1.05rem', fontWeight: 700, marginBottom: '0.5rem' }}>
            Még nincs checklist sablon
          </div>
          <div style={{ fontSize: '0.875rem', marginBottom: '1.5rem' }}>
            Hozd létre az első ellenőrző listádat, hogy a felvételeknél gyorsan végigmehess a fontos pontokon.
          </div>
          <button className="btn btn-primary" onClick={startNew}>+ Első sablon létrehozása</button>
        </div>
      ) : (
        <div style={{ display: 'grid', gap: '0.75rem' }}>
          {templates.map((t) => (
            <div key={t.id} className="card" style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                  <span className="icon-box icon-box-sm" style={{ color: 'var(--accent)' }}><Icon name="clipboard" size={14} /></span>
                  <span style={{ fontFamily: 'var(--font-display)', fontWeight: 700 }}>{t.nev}</span>
                  {!t.aktiv && <span className="badge badge-elutasitva">inaktív</span>}
                </div>
                {t.leiras && <div style={{ fontSize: '0.8125rem', color: 'var(--text2)', marginBottom: 4 }}>{t.leiras}</div>}
                <div style={{ fontSize: '0.75rem', color: 'var(--text3)' }}>
                  {t.tetelek.length} ellenőrzési pont
                </div>
              </div>
              <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                <button className="btn btn-ghost btn-sm" onClick={() => startEdit(t)} aria-label="Szerkesztés">
                  <Icon name="settings" size={14} />
                </button>
                <button className="btn btn-ghost btn-sm" onClick={() => remove(t.id)} aria-label="Törlés">
                  <Icon name="trash" size={14} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
