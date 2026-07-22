'use client'

import { useState, useRef, useEffect } from 'react'
import Icon from '@/app/_components/Icon'
import type { MunkalapRow } from '@/lib/munkalap/data'

type EditableRow = MunkalapRow & { _id: string }

function makeId() { return Math.random().toString(36).slice(2) }

function emptyRow(): EditableRow {
  return { _id: makeId(), megnevezes: '', mennyiseg: '1 db', egysegar: '', afa: '', osszeg: '' }
}

export default function PrintMunkalapButton({ felvetelId }: { felvetelId: string }) {
  const [open, setOpen] = useState(false)
  const [sorszam, setSorszam] = useState('')
  const [rows, setRows] = useState<EditableRow[]>([])
  const [rowsLoading, setRowsLoading] = useState(false)
  const [printing, setPrinting] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  // Sorok betöltése modal nyitásakor
  useEffect(() => {
    if (!open) return
    setRowsLoading(true)
    fetch(`/api/felvetelek/${felvetelId}/munkalap-print?format=json`)
      .then(r => {
        if (!r.ok) throw new Error('A sorok betöltése nem sikerült')
        return r.json()
      })
      .then((data: { rows: MunkalapRow[] }) =>
        setRows((data.rows ?? []).map(r => ({ ...r, _id: makeId() })))
      )
      .catch(() => setRows([]))
      .finally(() => setRowsLoading(false))
    const focusTimer = setTimeout(() => inputRef.current?.focus(), 50)
    return () => clearTimeout(focusTimer)
  }, [open, felvetelId])

  function addRow() {
    setRows(prev => [...prev, emptyRow()])
  }

  function removeRow(id: string) {
    setRows(prev => prev.filter(r => r._id !== id))
  }

  function updateRow(id: string, field: keyof MunkalapRow, value: string) {
    setRows(prev => prev.map(r => r._id === id ? { ...r, [field]: value } : r))
  }

  async function print() {
    setPrinting(true)
    try {
      const res = await fetch(`/api/felvetelek/${felvetelId}/munkalap-print`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sorszam: sorszam || '',
          // eslint-disable-next-line no-unused-vars
          rows: rows.map(({ _id, ...r }) => r),
        }),
      })
      if (!res.ok) throw new Error('A nyomtatás előállítása nem sikerült')
      const html = await res.text()
      const blob = new Blob([html], { type: 'text/html; charset=utf-8' })
      const url = URL.createObjectURL(blob)

      const iframe = document.createElement('iframe')
      iframe.style.cssText = 'position:fixed;top:-9999px;left:-9999px;width:1px;height:1px;border:0;visibility:hidden'
      iframe.src = url

      const cleanup = () => {
        URL.revokeObjectURL(url)
        try { document.body.removeChild(iframe) } catch { /* */ }
      }

      iframe.onload = () => {
        try { iframe.contentWindow?.print() } catch { /* */ }
        setTimeout(() => {
          setPrinting(false)
          setOpen(false)
          cleanup()
        }, 1500)
      }

      iframe.onerror = () => {
        setPrinting(false)
        cleanup()
      }

      document.body.appendChild(iframe)
    } catch {
      setPrinting(false)
    }
  }

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="btn btn-secondary btn-sm"
        style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
        title="Munkalap nyomtatása"
      >
        <Icon name="printer" size={14} />
        Munkalap nyomtatás
      </button>

      {open && (
        <div
          onClick={() => setOpen(false)}
          style={{
            position: 'fixed', inset: 0, zIndex: 9999,
            background: 'rgba(0,0,0,0.45)', backdropFilter: 'blur(6px)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            padding: '1rem',
          }}
        >
          <div
            onClick={e => e.stopPropagation()}
            style={{
              background: 'var(--bg)', border: '1px solid var(--border)',
              borderRadius: 12, padding: '1.5rem',
              width: '100%', maxWidth: 560,
              boxShadow: '0 24px 64px rgba(0,0,0,0.4)',
              maxHeight: '90vh', overflowY: 'auto',
            }}
          >
            {/* Fejléc */}
            <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: '1rem', marginBottom: '0.25rem', display: 'flex', alignItems: 'center', gap: 8 }}>
              <Icon name="printer" size={16} /> Munkalap nyomtatása
            </div>
            <p style={{ fontSize: '0.8125rem', color: 'var(--text2)', marginBottom: '1.25rem', lineHeight: 1.5 }}>
              Szerkeszd a tételeket, majd nyomtasd ki. A módosítások nem kerülnek mentésre.
            </p>

            {/* Sorszám */}
            <div className="form-group" style={{ marginBottom: '1.25rem' }}>
              <label className="label">Sorszám</label>
              <div style={{ display: 'flex', alignItems: 'center' }}>
                <span style={{
                  padding: '0 0.625rem', height: 36,
                  display: 'flex', alignItems: 'center',
                  background: 'var(--bg2)', border: '1px solid var(--border)', borderRight: 'none',
                  borderRadius: '8px 0 0 8px', color: 'var(--text2)', fontSize: '0.875rem',
                  flexShrink: 0,
                }}>
                  {new Date().getFullYear()}/
                </span>
                <input
                  ref={inputRef}
                  className="input"
                  style={{ borderRadius: '0 8px 8px 0', height: 36 }}
                  placeholder="001"
                  value={sorszam}
                  onChange={e => setSorszam(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter' && !printing && !rowsLoading) print() }}
                />
              </div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text3)', marginTop: '0.375rem' }}>
                Üresen hagyva: {new Date().getFullYear()}/______ (kézzel kitölthető)
              </div>
            </div>

            {/* Tételsorok */}
            <div style={{ marginBottom: '1rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
                <label className="label" style={{ margin: 0 }}>
                  Munkák és tételek {rows.length > 0 && <span style={{ color: 'var(--text3)', fontWeight: 400 }}>({rows.length})</span>}
                </label>
              </div>

              {rowsLoading ? (
                <div style={{ padding: '1rem', textAlign: 'center', color: 'var(--text2)', fontSize: '0.8125rem' }}>
                  Betöltés…
                </div>
              ) : (
                <>
                  {rows.length === 0 && (
                    <div style={{ padding: '0.75rem', textAlign: 'center', color: 'var(--text3)', fontSize: '0.8125rem', border: '1px dashed var(--border)', borderRadius: 8, marginBottom: '0.5rem' }}>
                      Nincs tétel — adj hozzá egyet a gombbal.
                    </div>
                  )}

                  {rows.length > 0 && (
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 90px 90px 28px', gap: 4, marginBottom: 4 }}>
                      <div style={{ fontSize: '0.6875rem', color: 'var(--text3)' }}>Megnevezés</div>
                      <div style={{ fontSize: '0.6875rem', color: 'var(--text3)' }}>Mennyiség</div>
                      <div style={{ fontSize: '0.6875rem', color: 'var(--text3)' }}>Összeg</div>
                      <div />
                    </div>
                  )}

                  {rows.map((row) => (
                    <div
                      key={row._id}
                      style={{
                        display: 'grid',
                        gridTemplateColumns: '1fr 90px 90px 28px',
                        gap: 4,
                        marginBottom: 6,
                        alignItems: 'center',
                      }}
                    >
                      <input
                        className="input"
                        style={{ height: 32, fontSize: '0.8125rem' }}
                        placeholder="Megnevezés…"
                        value={row.megnevezes}
                        onChange={e => updateRow(row._id, 'megnevezes', e.target.value)}
                      />
                      <input
                        className="input"
                        style={{ height: 32, fontSize: '0.8125rem' }}
                        placeholder="1 db"
                        value={row.mennyiseg}
                        onChange={e => updateRow(row._id, 'mennyiseg', e.target.value)}
                      />
                      <input
                        className="input"
                        style={{ height: 32, fontSize: '0.8125rem' }}
                        placeholder="0 Ft"
                        value={row.osszeg}
                        onChange={e => updateRow(row._id, 'osszeg', e.target.value)}
                      />
                      <button
                        onClick={() => removeRow(row._id)}
                        style={{
                          width: 28, height: 32, border: '1px solid var(--border)',
                          borderRadius: 6, background: 'transparent', cursor: 'pointer',
                          display: 'flex', alignItems: 'center', justifyContent: 'center',
                          color: 'var(--text2)', flexShrink: 0,
                        }}
                        title="Sor törlése"
                      >
                        <Icon name="x" size={12} />
                      </button>
                    </div>
                  ))}

                  <button
                    onClick={addRow}
                    className="btn btn-ghost btn-sm"
                    style={{ width: '100%', marginTop: 4 }}
                  >
                    <Icon name="plus" size={12} /> Tétel hozzáadása
                  </button>
                </>
              )}
            </div>

            {/* Akciók */}
            <div style={{ display: 'flex', gap: '0.75rem', marginTop: '1rem' }}>
              <button
                onClick={() => setOpen(false)}
                className="btn btn-ghost"
                style={{ flex: 1 }}
                disabled={printing}
              >
                Mégse
              </button>
              <button
                onClick={print}
                className="btn btn-primary"
                style={{ flex: 2, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}
                disabled={printing || rowsLoading}
              >
                <Icon name="printer" size={14} />
                {printing ? 'Nyomtatás…' : 'Nyomtatás'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
