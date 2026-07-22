'use client'

import { useRef, useState } from 'react'
import Link from 'next/link'
import Icon from '@/app/_components/Icon'
import { statusLabel, statusBadgeClass } from '@/lib/felvetelStatus'

interface Vehicle {
  rendszam: string
  ugyfelNev: string | null
  email: string | null
  telefon: string | null
  count: number
  lastDate: string | null
}

interface EloeletTetel {
  id: string
  createdAt: string
  statusz: string
  isMajorWork: boolean
  ajanlat: string | null
  megjegyzes: string | null
  tipus: string
}

interface Props {
  vehicles: Vehicle[]
}

export default function CustomersClient({ vehicles }: Props) {
  const [modalRendszam, setModalRendszam] = useState<string | null>(null)
  const [eloelet, setEloelet] = useState<EloeletTetel[]>([])
  const [eloeletError, setEloeletError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  // A modalban éppen nyitott rendszám — a lassabb, korábbi fetch válasza nem
  // írhatja felül egy másik rendszám már megnyitott előéletét (WR-10 race).
  const modalRendszamRef = useRef<string | null>(null)

  async function openEloelet(rendszam: string) {
    modalRendszamRef.current = rendszam
    setModalRendszam(rendszam)
    setEloelet([])
    setEloeletError(null)
    setLoading(true)
    try {
      const res = await fetch(`/api/autok/eloelet?rendszam=${encodeURIComponent(rendszam)}`)
      if (res.ok) {
        const data = await res.json()
        if (modalRendszamRef.current === rendszam) setEloelet(data)
      } else if (modalRendszamRef.current === rendszam) {
        setEloeletError('Nem sikerült betölteni az előéletet.')
      }
    } catch {
      if (modalRendszamRef.current === rendszam) setEloeletError('Nem sikerült betölteni az előéletet.')
    } finally {
      if (modalRendszamRef.current === rendszam) setLoading(false)
    }
  }

  function closeModal() {
    modalRendszamRef.current = null
    setModalRendszam(null)
    setEloelet([])
    setEloeletError(null)
  }

  return (
    <>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Rendszám</th>
              <th>Tulajdonos</th>
              <th>Elérhetőség</th>
              <th>Felvételek</th>
              <th>Legutóbbi felvétel</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {vehicles.map(v => (
              <tr key={v.rendszam}>
                <td>
                  <span style={{
                    fontFamily: 'var(--font-display)', fontWeight: 700, letterSpacing: '0.5px',
                    fontSize: '0.9rem', background: 'var(--accent-soft)', color: 'var(--accent)',
                    borderRadius: 4, padding: '2px 8px',
                  }}>
                    {v.rendszam}
                  </span>
                </td>
                <td><span style={{ fontWeight: 600 }}>{v.ugyfelNev || '–'}</span></td>
                <td style={{ color: 'var(--text2)', fontSize: '0.8125rem' }}>
                  {v.email || v.telefon || '–'}
                </td>
                <td>
                  <span style={{ fontFamily: 'var(--font-display)', fontWeight: 700, color: 'var(--accent)' }}>
                    {v.count}
                  </span>
                </td>
                <td style={{ color: 'var(--text2)', fontSize: '0.8125rem' }}>
                  {v.lastDate ? new Date(v.lastDate).toLocaleDateString('hu-HU') : '–'}
                </td>
                <td>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <Link
                      href={`/dashboard/auto-tortenete?rendszam=${encodeURIComponent(v.rendszam)}`}
                      className="btn btn-ghost btn-sm"
                      style={{ display: 'inline-flex', alignItems: 'center', gap: 5, whiteSpace: 'nowrap' }}
                    >
                      <Icon name="clock" size={13} /> Részletek
                    </Link>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => openEloelet(v.rendszam)}
                      style={{ display: 'inline-flex', alignItems: 'center', gap: 5, whiteSpace: 'nowrap' }}
                    >
                      <Icon name="car" size={13} /> Előélet
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Előélet Modal */}
      {modalRendszam && (
        <div
          onClick={closeModal}
          style={{ position: 'fixed', inset: 0, zIndex: 200, background: 'rgba(0,0,0,0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '2rem 1rem' }}
        >
          <div
            onClick={e => e.stopPropagation()}
            className="card"
            style={{ width: '100%', maxWidth: 520, maxHeight: '80vh', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.75rem', flexShrink: 0 }}>
              <div>
                <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: '1rem' }}>
                  Előélet – {modalRendszam}
                </div>
                <div style={{ fontSize: '0.78rem', color: 'var(--text2)' }}>Korábbi munkalapok · kiemelve: főbb munkák</div>
              </div>
              <button type="button" onClick={closeModal} className="btn btn-ghost btn-sm" aria-label="Bezárás">
                <Icon name="x" size={14} />
              </button>
            </div>

            <div style={{ overflowY: 'auto', flex: 1 }}>
              {loading ? (
                <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text2)' }}>Betöltés...</div>
              ) : eloeletError ? (
                <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--error, #ef4444)' }}>{eloeletError}</div>
              ) : eloelet.length === 0 ? (
                <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text2)' }}>Nincs bejegyzés.</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                  {eloelet.map(f => {
                    let ajanlatOsszeg: number | null = null
                    try { if (f.ajanlat) ajanlatOsszeg = (JSON.parse(f.ajanlat) as { osszeg?: number }).osszeg ?? null } catch { /* ignore */ }
                    return (
                      <div key={f.id} style={{
                        padding: '0.625rem 0.875rem',
                        borderRadius: 'var(--radius-sm)',
                        border: f.isMajorWork ? '1.5px solid var(--accent)' : '1px solid var(--border)',
                        background: f.isMajorWork ? 'var(--accent-soft)' : 'var(--bg2)',
                      }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                            <span style={{ fontFamily: 'var(--font-mono, monospace)', fontSize: '0.75rem', color: 'var(--text3)' }}>
                              {f.id.slice(0, 8)}...
                            </span>
                            <span className={`badge ${statusBadgeClass(f.statusz)}`} style={{ fontSize: '0.68rem' }}>
                              {statusLabel(f.statusz)}
                            </span>
                            {f.isMajorWork && (
                              <span style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--accent)', background: 'var(--accent-soft)', borderRadius: 4, padding: '1px 6px' }}>
                                ★ Főbb munka
                              </span>
                            )}
                          </div>
                          <span style={{ fontSize: '0.78rem', color: 'var(--text2)', whiteSpace: 'nowrap', flexShrink: 0 }}>
                            {new Date(f.createdAt).toLocaleDateString('hu-HU')}
                          </span>
                        </div>
                        {(f.megjegyzes || ajanlatOsszeg) && (
                          <div style={{ marginTop: 4, fontSize: '0.78rem', color: 'var(--text2)', display: 'flex', gap: 12 }}>
                            {f.megjegyzes && <span>{f.megjegyzes.slice(0, 80)}{f.megjegyzes.length > 80 ? '…' : ''}</span>}
                            {ajanlatOsszeg && <span style={{ color: 'var(--success)', fontWeight: 600, flexShrink: 0 }}>{ajanlatOsszeg.toLocaleString('hu-HU')} Ft</span>}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  )
}
