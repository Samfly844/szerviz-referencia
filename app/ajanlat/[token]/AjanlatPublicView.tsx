'use client'

import { useMemo, useState } from 'react'
import MediaLightbox from '@/app/_components/MediaLightbox'
import { computeSelectedTotals, type AjanlatTetel } from '@/lib/ajanlatSelection'

type Tetel = AjanlatTetel

interface MediaFajl { url: string; tipus: string }

interface AjanlatData {
  id: string
  ugyfelNev: string
  rendszam: string | null
  tetelek: Tetel[]
  nettoOsszeg: string
  bruttoOsszeg: string
  afaKulcs: number
  statusz: string
  ervenyesIg: string | null
  megjegyzes: string | null
  createdAt: string
  alairva: boolean
  mediaFajlok?: MediaFajl[]
  // Korábbi (részleges) elfogadáskor rögzített választás + összegek
  valasztott?: number[] | null
  elfogadottNetto?: string | null
  elfogadottBrutto?: string | null
}

interface SzervizData {
  name: string
  email: string
  phone: string
}

const FT = (n: number) => n.toLocaleString('hu-HU') + ' Ft'

export default function AjanlatPublicView({
  token,
  ajanlat,
  szerviz,
}: {
  token: string
  ajanlat: AjanlatData
  szerviz: SzervizData
}) {
  const [status, setStatus] = useState(ajanlat.statusz)
  const [submitting, setSubmitting] = useState<'accept' | 'reject' | null>(null)
  const [signedBy, setSignedBy] = useState(ajanlat.ugyfelNev || '')
  const [error, setError] = useState('')
  const [lightbox, setLightbox] = useState<number | null>(null)

  // Kiválasztott tétel-indexek (alapból mind kijelölve)
  const [selected, setSelected] = useState<Set<number>>(
    () => new Set(ajanlat.tetelek.map((_, i) => i)),
  )

  // A lezárás után megjelenítendő választás (props vagy frissen elfogadott)
  const [lockedSelection, setLockedSelection] = useState<number[] | null>(ajanlat.valasztott ?? null)
  const [lockedBrutto, setLockedBrutto] = useState<number | null>(
    ajanlat.elfogadottBrutto != null ? Number(ajanlat.elfogadottBrutto) : null,
  )
  const [lockedNetto, setLockedNetto] = useState<number | null>(
    ajanlat.elfogadottNetto != null ? Number(ajanlat.elfogadottNetto) : null,
  )

  const isLocked = status === 'ELFOGADVA' || status === 'RESZBEN_ELFOGADVA' || status === 'ELUTASITVA' || status === 'LEJART'

  // Élő összegek a kijelölt tételekből (interaktív állapotban)
  const liveTotals = useMemo(
    () => computeSelectedTotals(ajanlat.tetelek, [...selected].sort((a, b) => a - b), ajanlat.afaKulcs),
    [selected, ajanlat.tetelek, ajanlat.afaKulcs],
  )
  const allSelected = selected.size === ajanlat.tetelek.length
  const noneSelected = selected.size === 0

  // Lezárt állapotban megjelölt sorok (ELFOGADVA/RESZBEN); ELUTASITVA/LEJART → nincs jelölés
  const showMarks = (status === 'ELFOGADVA' || status === 'RESZBEN_ELFOGADVA') && lockedSelection != null
  const markSet = useMemo(() => new Set(lockedSelection ?? []), [lockedSelection])
  const showLeadCol = !isLocked || showMarks

  const toggle = (i: number) => {
    setSelected(prev => {
      const next = new Set(prev)
      if (next.has(i)) next.delete(i); else next.add(i)
      return next
    })
  }

  const submit = async (action: 'accept' | 'reject') => {
    if (submitting) return
    if (action === 'accept') {
      if (!signedBy.trim()) { setError('Kérjük adja meg a nevét az elfogadáshoz'); return }
      if (noneSelected) { setError('Válasszon legalább egy tételt az elfogadáshoz'); return }
    }
    setSubmitting(action)
    setError('')
    try {
      const valasztott = action === 'accept' ? [...selected].sort((a, b) => a - b) : undefined
      const res = await fetch(`/api/public/ajanlat/${token}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, alairo: signedBy.trim() || undefined, valasztott }),
      })
      const json = await res.json()
      if (!res.ok) {
        setError(json.error || 'Hiba történt')
      } else {
        setStatus(json.statusz)
        if (action === 'accept') {
          setLockedSelection(valasztott ?? null)
          // A nettót a kliens számolja (az API csak bruttót ad vissza); a liveTotals
          // épp a most elfogadott kiválasztás összegeit tükrözi.
          setLockedNetto(liveTotals.netto)
          setLockedBrutto(typeof json.elfogadottBrutto === 'number' ? json.elfogadottBrutto : liveTotals.brutto)
        }
      }
    } catch {
      setError('Hálózati hiba')
    } finally {
      setSubmitting(null)
    }
  }

  const datum = new Date(ajanlat.createdAt).toLocaleDateString('hu-HU', {
    year: 'numeric', month: 'long', day: 'numeric',
  })

  const media = ajanlat.mediaFajlok ?? []

  return (
    <div style={{ maxWidth: 720, margin: '0 auto', padding: '2rem 1.25rem' }}>
      <div style={{
        background: 'var(--surface)',
        border: '1px solid var(--border)',
        borderRadius: 16,
        boxShadow: '0 4px 16px rgba(0,0,0,0.08)',
        overflow: 'hidden',
      }}>
        <div style={{
          background: '#0f172a',
          color: '#fff',
          padding: '1.5rem 2rem',
          display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start',
          flexWrap: 'wrap', gap: 12,
        }}>
          <div>
            <div style={{ fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: 1, color: '#94a3b8' }}>
              {szerviz.name || 'Szerviz'}
            </div>
            <h1 style={{ margin: '4px 0 0', fontSize: '1.5rem' }}>Árajánlat</h1>
          </div>
          <div style={{ textAlign: 'right', fontSize: '0.8rem', color: '#94a3b8' }}>
            <div>Kelt: {datum}</div>
            <div>Sz.: {ajanlat.id.slice(0, 8).toUpperCase()}</div>
            {ajanlat.ervenyesIg && (
              <div>Érvényes: {new Date(ajanlat.ervenyesIg).toLocaleDateString('hu-HU')}</div>
            )}
          </div>
        </div>

        <div style={{ padding: '1.5rem 2rem' }}>
          <h2 style={{ fontSize: '0.85rem', textTransform: 'uppercase', color: 'var(--text2)', margin: '0 0 8px' }}>Ügyfél</h2>
          <div style={{ marginBottom: 24, fontSize: '0.95rem' }}>
            <div><strong>{ajanlat.ugyfelNev}</strong></div>
            {ajanlat.rendszam && <div style={{ color: 'var(--text2)' }}>Rendszám: {ajanlat.rendszam}</div>}
          </div>

          <h2 style={{ fontSize: '0.85rem', textTransform: 'uppercase', color: 'var(--text2)', margin: '0 0 8px' }}>Tételek</h2>
          {!isLocked && (
            <p style={{ margin: '0 0 8px', fontSize: '0.85rem', color: 'var(--text2)' }}>
              Pipálja ki, mely tételeket kéri. Az összeg automatikusan frissül.
            </p>
          )}
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.875rem', marginBottom: 16 }}>
              <thead>
                <tr style={{ background: 'var(--surface2)' }}>
                  {showLeadCol && <th style={{ ...th, width: 40, textAlign: 'center' }}>{isLocked ? 'Kért' : 'Kérem'}</th>}
                  <th style={th}>Megnevezés</th>
                  <th style={{ ...th, textAlign: 'right' }}>Mennyiség</th>
                  <th style={{ ...th, textAlign: 'right' }}>Egységár</th>
                  <th style={{ ...th, textAlign: 'right' }}>Összesen</th>
                </tr>
              </thead>
              <tbody>
                {ajanlat.tetelek.map((t, i) => {
                  const checked = selected.has(i)
                  const marked = markSet.has(i)
                  const dimmed = showMarks && !marked
                  return (
                    <tr
                      key={i}
                      onClick={!isLocked ? () => toggle(i) : undefined}
                      style={{
                        borderTop: '1px solid var(--border)',
                        cursor: !isLocked ? 'pointer' : 'default',
                        opacity: dimmed ? 0.4 : 1,
                      }}
                    >
                      {showLeadCol && (
                        <td style={{ ...td, textAlign: 'center' }}>
                          {!isLocked ? (
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggle(i)}
                              onClick={e => e.stopPropagation()}
                              aria-label={`${t.megnevezes} kérése`}
                              style={{ width: 18, height: 18, cursor: 'pointer', accentColor: 'var(--accent)' }}
                            />
                          ) : (
                            <span style={{ color: marked ? '#16a34a' : 'var(--text2)', fontWeight: 700 }}>
                              {marked ? '✓' : '—'}
                            </span>
                          )}
                        </td>
                      )}
                      <td style={{ ...td, textDecoration: dimmed ? 'line-through' : 'none' }}>{t.megnevezes}</td>
                      <td style={{ ...td, textAlign: 'right' }}>{t.mennyiseg} {t.egyseg}</td>
                      <td style={{ ...td, textAlign: 'right' }}>{t.nettoAr.toLocaleString('hu-HU')} Ft</td>
                      <td style={{ ...td, textAlign: 'right', fontWeight: 600 }}>{FT(t.nettoAr * t.mennyiseg)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          {/* Összegző doboz */}
          {isLocked ? (
            <SummaryBox
              netto={showMarks ? (lockedNetto ?? (ajanlat.elfogadottNetto != null ? Number(ajanlat.elfogadottNetto) : 0)) : Number(ajanlat.nettoOsszeg)}
              brutto={showMarks ? (lockedBrutto ?? (ajanlat.elfogadottBrutto != null ? Number(ajanlat.elfogadottBrutto) : 0)) : Number(ajanlat.bruttoOsszeg)}
              afaKulcs={ajanlat.afaKulcs}
              note={status === 'RESZBEN_ELFOGADVA'
                ? `Az ügyfél ${markSet.size}/${ajanlat.tetelek.length} tételt kért. Teljes ajánlat bruttó: ${FT(Number(ajanlat.bruttoOsszeg))}.`
                : undefined}
            />
          ) : (
            <SummaryBox
              netto={liveTotals.netto}
              brutto={liveTotals.brutto}
              afaKulcs={ajanlat.afaKulcs}
              note={!allSelected && !noneSelected
                ? `Csak a kipipált ${selected.size}/${ajanlat.tetelek.length} tételt fogadja el.`
                : noneSelected ? 'Nincs kiválasztott tétel.' : undefined}
            />
          )}

          {ajanlat.megjegyzes && (
            <div style={{ marginBottom: 16, padding: 12, background: 'var(--surface2)', borderRadius: 8, fontSize: '0.875rem' }}>
              <strong>Megjegyzés: </strong>{ajanlat.megjegyzes}
            </div>
          )}

          {media.length > 0 && (
            <div style={{ marginBottom: 20 }}>
              <h2 style={{ fontSize: '0.85rem', textTransform: 'uppercase', color: 'var(--text2)', margin: '0 0 10px' }}>
                Képek és videók
              </h2>
              <div style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))',
                gap: 10,
              }}>
                {media.map((f, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => setLightbox(i)}
                    aria-label={`${i + 1}. médiafájl megnyitása`}
                    style={{
                      position: 'relative', padding: 0, border: '1px solid var(--border)',
                      borderRadius: 8, overflow: 'hidden', cursor: 'zoom-in', background: '#000',
                      aspectRatio: '1/1', display: 'block',
                    }}
                  >
                    {f.tipus === 'video' ? (
                      <>
                        <video src={f.url} preload="metadata" muted playsInline
                          style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                        <span style={{
                          position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
                          color: '#fff', fontSize: 28, background: 'rgba(0,0,0,0.25)',
                        }}>▶</span>
                      </>
                    ) : (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={f.url} alt={`Kép ${i + 1}`} loading="lazy"
                        style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}

          {isLocked ? (
            <div style={{
              padding: 16,
              borderRadius: 8,
              background: status === 'ELFOGADVA' ? 'rgba(34,197,94,0.1)'
                : status === 'RESZBEN_ELFOGADVA' ? 'rgba(34,197,94,0.08)'
                : status === 'LEJART' ? 'rgba(100,116,139,0.1)' : 'rgba(239,68,68,0.1)',
              border: `1px solid ${status === 'ELFOGADVA' ? '#22c55e'
                : status === 'RESZBEN_ELFOGADVA' ? '#22c55e'
                : status === 'LEJART' ? '#94a3b8' : '#ef4444'}`,
              color: status === 'ELFOGADVA' || status === 'RESZBEN_ELFOGADVA' ? '#15803d'
                : status === 'LEJART' ? '#475569' : '#b91c1c',
              fontWeight: 600,
              textAlign: 'center',
            }}>
              {status === 'ELFOGADVA' && '✓ Az ajánlatot elfogadta'}
              {status === 'RESZBEN_ELFOGADVA' && `✓ Részben elfogadta az ajánlatot (${markSet.size}/${ajanlat.tetelek.length} tétel)`}
              {status === 'ELUTASITVA' && '✗ Az ajánlatot elutasította'}
              {status === 'LEJART' && '⌛ Az ajánlat lejárt'}
            </div>
          ) : (
            <>
              <div style={{ marginBottom: 12 }}>
                <label style={{ display: 'block', fontSize: '0.85rem', marginBottom: 4, color: 'var(--text2)' }}>
                  Aláíró neve (kötelező az elfogadáshoz)
                </label>
                <input
                  value={signedBy}
                  onChange={e => setSignedBy(e.target.value)}
                  className="input"
                  placeholder="Teljes név"
                  maxLength={200}
                  style={{ width: '100%' }}
                />
              </div>
              {error && (
                <div style={{ padding: 10, background: 'rgba(239,68,68,0.1)', color: '#b91c1c', borderRadius: 8, marginBottom: 12, fontSize: '0.875rem' }}>
                  {error}
                </div>
              )}
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  onClick={() => submit('accept')}
                  disabled={!!submitting || noneSelected}
                  className="btn btn-primary"
                  style={{ flex: 1, minWidth: 200 }}
                >
                  {submitting === 'accept'
                    ? 'Feldolgozás…'
                    : allSelected ? '✓ Ajánlat elfogadása' : `✓ Kiválasztottak elfogadása (${FT(liveTotals.brutto)})`}
                </button>
                <button
                  onClick={() => submit('reject')}
                  disabled={!!submitting}
                  className="btn btn-ghost"
                  style={{ flex: 1, minWidth: 200 }}
                >
                  {submitting === 'reject' ? 'Feldolgozás…' : '✗ Ajánlat elutasítása'}
                </button>
              </div>
            </>
          )}
        </div>

        <div style={{ padding: '0.75rem 2rem', background: 'var(--surface2)', borderTop: '1px solid var(--border)', fontSize: '0.75rem', color: 'var(--text2)' }}>
          <strong>{szerviz.name}</strong>
          {szerviz.email && <> · {szerviz.email}</>}
          {szerviz.phone && <> · {szerviz.phone}</>}
        </div>
      </div>

      <MediaLightbox
        fajlok={media}
        index={lightbox}
        onClose={() => setLightbox(null)}
        onNavigate={setLightbox}
        publicDownload
      />
    </div>
  )
}

function SummaryBox({ netto, brutto, afaKulcs, note }: { netto: number; brutto: number; afaKulcs: number; note?: string }) {
  return (
    <div style={{ background: 'var(--surface2)', padding: '1rem 1.25rem', borderRadius: 8, marginBottom: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.9rem' }}>
        <span style={{ color: 'var(--text2)' }}>Nettó:</span>
        <strong>{FT(netto)}</strong>
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.9rem', marginTop: 4 }}>
        <span style={{ color: 'var(--text2)' }}>ÁFA ({afaKulcs}%):</span>
        <strong>{FT(brutto - netto)}</strong>
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '1.1rem', marginTop: 8, paddingTop: 8, borderTop: '1px solid var(--border)' }}>
        <strong>Bruttó összesen:</strong>
        <strong style={{ color: 'var(--accent)' }}>{FT(brutto)}</strong>
      </div>
      {note && <p style={{ margin: '8px 0 0', fontSize: '0.8rem', color: 'var(--text2)' }}>{note}</p>}
    </div>
  )
}

const th: React.CSSProperties = { padding: '8px 12px', textAlign: 'left', fontSize: '0.75rem', textTransform: 'uppercase', color: 'var(--text2)', fontWeight: 600 }
const td: React.CSSProperties = { padding: '8px 12px', verticalAlign: 'top' }
