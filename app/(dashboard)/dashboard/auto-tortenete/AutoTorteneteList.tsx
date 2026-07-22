'use client'

import { useState } from 'react'
import Icon from '@/app/_components/Icon'
import { statusBadgeClass, statusLabel } from '@/lib/felvetelStatus'
import { KATEGORIA_LABELS } from '@/lib/felvetelKategoria'
import PrintMunkalapButton from '../videocheck/[id]/PrintMunkalapButton'
import FelvetelAdatokReadonly from '../videocheck/[id]/FelvetelAdatokReadonly'

export interface TortenetFelvetel {
  id: string
  rendszam: string
  ugyfelNev: string | null
  ugyfelEmail: string | null
  ugyfelTelefon: string | null
  tipus: string
  statusz: string
  createdAt: string
  updatedAt: string
  keszito: string | null
  kesziteTelefon: string | null
  megjegyzes: string | null
  kategoria: string | null
  alvazsszam: string | null
  ajanlat: string | null
}


export default function AutoTorteneteList({ felvetelek }: { felvetelek: TortenetFelvetel[] }) {
  const [openId, setOpenId] = useState<string | null>(null)
  const tipusLabel = (t: string) => (t === 'videocheck' ? 'VideoCheck' : 'Munkafelvétel')

  return (
    <div style={{ position: 'relative' }}>
      <div style={{ position: 'absolute', left: 19, top: 0, bottom: 0, width: 2, background: 'var(--border)', zIndex: 0 }} />
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        {felvetelek.map((f, idx) => {
          let ajanlatOsszeg: number | null = null
          try {
            if (f.ajanlat) {
              const a = JSON.parse(f.ajanlat) as { osszeg?: number }
              ajanlatOsszeg = a.osszeg ?? null
            }
          } catch { /* */ }

          const isFirst = idx === 0
          const isOpen = openId === f.id

          return (
            <div key={f.id} style={{ display: 'flex', gap: '1rem', position: 'relative', zIndex: 1 }}>
              <div style={{
                width: 40, height: 40, borderRadius: '50%', flexShrink: 0,
                background: isFirst ? 'var(--accent)' : 'var(--bg2)',
                border: `2px solid ${isFirst ? 'var(--accent)' : 'var(--border)'}`,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                color: isFirst ? '#fff' : 'var(--text2)',
              }}>
                <Icon name={f.tipus === 'videocheck' ? 'video' : 'wrench'} size={16} />
              </div>

              <div className="card" style={{ flex: 1, padding: '0.875rem 1rem' }}>
                <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <span style={{ fontWeight: 700, fontFamily: 'var(--font-display)', letterSpacing: 0.5 }}>{f.rendszam}</span>
                    <span className={`badge ${statusBadgeClass(f.statusz)}`} style={{ fontSize: '0.7rem' }}>{statusLabel(f.statusz)}</span>
                    <span style={{
                      fontSize: '0.7rem', fontWeight: 600, padding: '1px 6px', borderRadius: 4,
                      background: f.tipus === 'videocheck' ? 'var(--accent-soft)' : 'rgba(148,163,184,0.12)',
                      color: f.tipus === 'videocheck' ? 'var(--accent)' : 'var(--text2)',
                    }}>{tipusLabel(f.tipus)}</span>
                    {f.kategoria && KATEGORIA_LABELS[f.kategoria] && (
                      <span style={{ fontSize: '0.7rem', color: 'var(--text2)', padding: '1px 5px', border: '1px solid var(--border)', borderRadius: 4 }}>
                        {KATEGORIA_LABELS[f.kategoria]}
                      </span>
                    )}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                    {ajanlatOsszeg && (
                      <span style={{ fontFamily: 'var(--font-display)', fontWeight: 700, color: 'var(--success)', fontSize: '0.9rem' }}>
                        {ajanlatOsszeg.toLocaleString('hu-HU')} Ft
                      </span>
                    )}
                    <span style={{ fontSize: '0.8125rem', color: 'var(--text2)' }}>
                      {new Date(f.createdAt).toLocaleDateString('hu-HU', { year: 'numeric', month: 'short', day: 'numeric' })}
                    </span>
                  </div>
                </div>

                <div style={{ marginTop: '0.625rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem', flexWrap: 'wrap' }}>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpenId(isOpen ? null : f.id)}
                    aria-expanded={isOpen}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: '0.8125rem' }}>
                    {isOpen ? 'Bezárás' : 'Részletek'} <Icon name={isOpen ? 'chevron-up' : 'chevron-down'} size={12} />
                  </button>
                  <PrintMunkalapButton felvetelId={f.id} />
                </div>

                {isOpen && (
                  <div style={{ marginTop: '0.75rem', paddingTop: '0.75rem', borderTop: '1px solid var(--border)' }}>
                    <FelvetelAdatokReadonly
                      f={{
                        rendszam: f.rendszam,
                        kategoria: f.kategoria,
                        alvazsszam: f.alvazsszam,
                        ugyfelNev: f.ugyfelNev,
                        ugyfelEmail: f.ugyfelEmail,
                        ugyfelTelefon: f.ugyfelTelefon,
                        keszito: f.keszito,
                        kesziteTelefon: f.kesziteTelefon,
                        createdAt: f.createdAt,
                        updatedAt: f.updatedAt,
                        megjegyzes: f.megjegyzes,
                      }}
                    />
                  </div>
                )}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
