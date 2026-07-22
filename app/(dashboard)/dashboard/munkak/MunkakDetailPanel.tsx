'use client'

import { useState } from 'react'
import Link from 'next/link'
import Icon from '@/app/_components/Icon'
import MediaLightbox from '@/app/_components/MediaLightbox'
import { statusLabel, statusColor, SIMPLIFIED_STATUSES } from '@/lib/felvetelStatus'
import type { WorkspaceDetail, WorkspaceTab, WsChecklistTetel, WsAuto } from './workspace-types'

interface Props {
  detail: WorkspaceDetail
  onStatusChange: (id: string, s: string) => void
  onMuszakiChange: (felvetelId: string, autoId: string, muszakiLejarat: string | null) => void
}

// ── Segéd komponensek ────────────────────────────────────────────────────────

function Field({ label, value }: { label: string; value?: string | number | null }) {
  if (!value && value !== 0) return null
  return (
    <div className="ws-field">
      <span className="ws-field-label">{label}</span>
      <span className="ws-field-value">{value}</span>
    </div>
  )
}

// Szerkeszthető műszaki-lejárat mező. A mentett dátum alapján küld a cron
// 30/14/7 nappal a lejárat előtt automatikus emlékeztető emailt az ügyfélnek.
function MuszakiField({ auto, felvetelId, onMuszakiChange }: {
  auto: WsAuto
  felvetelId: string
  onMuszakiChange: (felvetelId: string, autoId: string, muszakiLejarat: string | null) => void
}) {
  const motEnd = auto.muszakiLejarat ? new Date(auto.muszakiLejarat) : null
  const motOk = motEnd ? motEnd > new Date() : null
  // <input type="date"> YYYY-MM-DD formátumot vár; a tárolt érték UTC-éjfél.
  const inputValue = motEnd ? motEnd.toISOString().slice(0, 10) : ''
  return (
    <div className="ws-field">
      <span className="ws-field-label">
        Műszaki lejárat
        {motOk === false && <span style={{ color: '#ef4444', marginLeft: 6 }}>⚠ Lejárt</span>}
        {motOk === true && <span style={{ color: '#10b981', marginLeft: 6 }}>✓ Érvényes</span>}
      </span>
      <input
        type="date"
        className="input"
        value={inputValue}
        onChange={(e) => onMuszakiChange(felvetelId, auto.id, e.target.value || null)}
        style={{ maxWidth: 190, padding: '0.3rem 0.5rem', fontSize: '0.85rem' }}
        title="Érvényesség lejárta — a rendszer 30/14/7 nappal előtte automatikus emlékeztető emailt küld az ügyfélnek (ha van email-címe)"
      />
    </div>
  )
}

function MetricCard({ label, value, sub, accent }: { label: string; value: string; sub?: string; accent?: boolean }) {
  return (
    <div className="ws-metric">
      <div className="ws-metric-label">{label}</div>
      <div className={`ws-metric-value${accent ? ' accent' : ''}`}>{value}</div>
      {sub && <div className="ws-metric-sub">{sub}</div>}
    </div>
  )
}

function StatusDropdown({ detail, onStatusChange }: { detail: WorkspaceDetail; onStatusChange: (id: string, s: string) => void }) {
  const [open, setOpen] = useState(false)
  const color = statusColor(detail.statusz)
  return (
    <div style={{ position: 'relative' }}>
      <button type="button" className="ws-status-btn" onClick={() => setOpen(v => !v)}>
        <span style={{ width: 8, height: 8, borderRadius: '50%', background: color, flexShrink: 0 }} />
        {statusLabel(detail.statusz)}
        <Icon name="chevron-down" size={12} />
      </button>
      {open && (
        <div className="munka-status-dropdown" style={{ minWidth: 200 }}>
          {SIMPLIFIED_STATUSES.map((s) => (
            <button key={s} type="button"
              className={`munka-status-option${detail.statusz === s ? ' active' : ''}`}
              onClick={() => { onStatusChange(detail.id, s); setOpen(false) }}
            >
              <span style={{ width: 7, height: 7, borderRadius: '50%', background: statusColor(s) }} />
              {statusLabel(s)}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

// ── Timeline ─────────────────────────────────────────────────────────────────

interface TimelineEvent { label: string; sub?: string; date?: string; type: 'info' | 'success' | 'warning' }

function buildTimeline(detail: WorkspaceDetail): TimelineEvent[] {
  const events: TimelineEvent[] = []
  const fmt = (d: string) => new Date(d).toLocaleString('hu-HU', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })

  events.push({ label: 'Munka létrehozva', date: fmt(detail.createdAt), type: 'info' })

  if (detail.fajlok.length > 0) {
    const videos = detail.fajlok.filter(f => f.tipus === 'video').length
    const imgs = detail.fajlok.filter(f => f.tipus === 'kep').length
    const parts = [videos > 0 ? `${videos} videó` : null, imgs > 0 ? `${imgs} fotó` : null].filter(Boolean)
    events.push({ label: 'Felvételek rögzítve', sub: parts.join(', '), type: 'info' })
  }

  if (detail.checklist) {
    const done = detail.checklist.tetelek.filter(t => t.allapot !== null).length
    if (done > 0) {
      const hibak = detail.checklist.tetelek.filter(t => t.allapot === 'hiba').length
      events.push({
        label: 'Checklist kitöltve',
        sub: `${done}/${detail.checklist.tetelek.length} tétel${hibak > 0 ? ` · ${hibak} hiba` : ''}`,
        type: hibak > 0 ? 'warning' : 'success',
      })
    }
  }

  if (detail.ajanlat) {
    events.push({
      label: 'Ajánlat rögzítve',
      sub: `${detail.ajanlat.osszeg.toLocaleString('hu-HU')} Ft`,
      type: 'info',
    })
  }

  if (detail.megtekintetteDatum) {
    events.push({ label: 'Ügyfél megtekintette', date: fmt(detail.megtekintetteDatum), type: 'info' })
  }

  if (detail.ugyfelValasz) {
    events.push({ label: 'Ügyfél visszajelzett', sub: detail.ugyfelValasz.slice(0, 60), type: 'success' })
  }

  if (detail.statusz === 'szamlazott') {
    events.push({ label: 'Számlázva', type: 'success' })
  }

  return events
}

// ── Tabs ─────────────────────────────────────────────────────────────────────

function TabAttekintes({ detail, onMuszakiChange }: { detail: WorkspaceDetail; onMuszakiChange: Props['onMuszakiChange'] }) {
  const videos = detail.fajlok.filter(f => f.tipus === 'video')
  const kesz = detail.checklist?.tetelek.filter(t => t.allapot !== null).length ?? 0
  const osszes = detail.checklist?.tetelek.length ?? 0
  const hibak = detail.checklist?.tetelek.filter(t => t.allapot === 'hiba').length ?? 0
  const timeline = buildTimeline(detail)

  return (
    <div className="ws-tab-body">
      {/* Metrikák */}
      <div className="ws-metric-grid">
        <MetricCard label="Állapot" value={statusLabel(detail.statusz)} />
        <MetricCard label="Létrehozva" value={new Date(detail.createdAt).toLocaleDateString('hu-HU')} />
        <MetricCard label="Ajánlat összeg" value={detail.ajanlat ? `${detail.ajanlat.osszeg.toLocaleString('hu-HU')} Ft` : '—'} accent={!!detail.ajanlat} />
        <MetricCard label="Felvételek" value={`${detail.fajlok.length} fájl`} sub={videos.length > 0 ? `${videos.length} videó` : undefined} />
        {osszes > 0 && (
          <MetricCard label="Checklist" value={`${kesz}/${osszes}`} sub={hibak > 0 ? `${hibak} hiba` : 'kész'} accent={hibak === 0 && kesz === osszes} />
        )}
      </div>

      {/* Jármű adatai */}
      {detail.auto && (
        <div className="ws-card">
          <div className="ws-card-title">
            <Icon name="car" size={14} /> Jármű adatai
          </div>
          <div className="ws-field-grid">
            <Field label="Rendszám" value={detail.rendszam} />
            <Field label="Márka" value={detail.auto.marka} />
            <Field label="Modell" value={detail.auto.tipus} />
            <Field label="Évjárat" value={detail.auto.evjarat} />
            <Field label="Kilométeróra" value={detail.auto.kmOra ? `${detail.auto.kmOra.toLocaleString('hu-HU')} km` : null} />
            <Field label="Motorkód" value={detail.auto.motorkod} />
            <Field label="Alvázszám" value={detail.alvazsszam || detail.auto.alvazsszam} />
            <MuszakiField auto={detail.auto} felvetelId={detail.id} onMuszakiChange={onMuszakiChange} />
          </div>
        </div>
      )}

      {/* Ha nincs Auto rekord, alapadatok */}
      {!detail.auto && (
        <div className="ws-card">
          <div className="ws-card-title"><Icon name="car" size={14} /> Jármű adatai</div>
          <div className="ws-field-grid">
            <Field label="Rendszám" value={detail.rendszam} />
            <Field label="Alvázszám" value={detail.alvazsszam} />
            <Field label="Kategória" value={detail.kategoria ?? undefined} />
          </div>
        </div>
      )}

      {/* Ügyfél adatai */}
      {(detail.ugyfelNev || detail.ugyfelEmail || detail.ugyfelTelefon) && (
        <div className="ws-card">
          <div className="ws-card-title"><Icon name="users" size={14} /> Ügyfél adatai</div>
          <div className="ws-field-grid">
            <Field label="Név" value={detail.ugyfelNev} />
            <Field label="Telefonszám" value={detail.ugyfelTelefon} />
            <Field label="Email" value={detail.ugyfelEmail} />
          </div>
          {detail.ugyfelEmail && (
            <a href={`mailto:${detail.ugyfelEmail}`} className="btn btn-ghost btn-sm" style={{ marginTop: '0.75rem', display: 'inline-flex', alignItems: 'center', gap: 6, width: 'fit-content' }}>
              <Icon name="mail" size={13} /> Email küldése
            </a>
          )}
        </div>
      )}

      {/* Checklist */}
      {detail.checklist && detail.checklist.tetelek.length > 0 && (
        <div className="ws-card">
          <div className="ws-card-title">
            <Icon name="check" size={14} /> Checklist
            {detail.checklist.templateNev && (
              <span style={{ fontSize: '0.75rem', color: 'var(--text3)', fontWeight: 400, marginLeft: 6 }}>
                {detail.checklist.templateNev}
              </span>
            )}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
            {detail.checklist.tetelek.map((t: WsChecklistTetel) => {
              const dot = t.allapot === 'ok' ? '#10b981' : t.allapot === 'hiba' ? '#ef4444' : t.allapot === 'na' ? '#6b7280' : 'var(--border2)'
              const bg = t.allapot === 'ok' ? 'rgba(16,185,129,0.06)' : t.allapot === 'hiba' ? 'rgba(239,68,68,0.06)' : 'transparent'
              return (
                <div key={t.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '0.35rem 0.5rem', borderRadius: 6, background: bg, fontSize: '0.875rem' }}>
                  <span style={{ width: 8, height: 8, borderRadius: '50%', background: dot, flexShrink: 0 }} />
                  <span style={{ flex: 1, color: 'var(--text)' }}>{t.szoveg}</span>
                  {t.allapot && (
                    <span style={{ fontSize: '0.7rem', fontWeight: 700, color: dot }}>
                      {t.allapot.toUpperCase()}
                    </span>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* Ajánlat tételek */}
      {detail.ajanlat && (
        <div className="ws-card">
          <div className="ws-card-title"><Icon name="receipt" size={14} /> Ajánlat</div>
          {detail.ajanlat.tetelek && detail.ajanlat.tetelek.length > 0 ? (
            <>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 0, marginBottom: '0.75rem' }}>
                {detail.ajanlat.tetelek.map((t, i) => (
                  <div key={i} style={{ display: 'flex', justifyContent: 'space-between', padding: '0.4rem 0', borderBottom: '1px solid var(--border)', fontSize: '0.875rem' }}>
                    <span style={{ color: 'var(--text)' }}>{t.leiras}</span>
                    <span style={{ fontWeight: 600, color: 'var(--text)', whiteSpace: 'nowrap', marginLeft: 12 }}>
                      {t.osszeg.toLocaleString('hu-HU')} Ft
                    </span>
                  </div>
                ))}
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: '1.25rem', color: 'var(--accent)' }}>
                {detail.ajanlat.osszeg.toLocaleString('hu-HU')} Ft
              </div>
            </>
          ) : (
            <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: '1.5rem', color: 'var(--accent)' }}>
              {detail.ajanlat.osszeg.toLocaleString('hu-HU')} Ft
            </div>
          )}
          {detail.ajanlat.leiras && (
            <div style={{ fontSize: '0.8125rem', color: 'var(--text2)', marginTop: '0.5rem' }}>{detail.ajanlat.leiras}</div>
          )}
        </div>
      )}

      {/* Megjegyzés */}
      {detail.megjegyzes && (
        <div className="ws-card">
          <div className="ws-card-title"><Icon name="clipboard" size={14} /> Megjegyzés</div>
          <div style={{ fontSize: '0.875rem', color: 'var(--text2)', lineHeight: 1.6 }}>{detail.megjegyzes}</div>
        </div>
      )}

      {/* Timeline */}
      <div className="ws-card">
        <div className="ws-card-title"><Icon name="clock" size={14} /> Előzmények</div>
        <div className="ws-timeline">
          {timeline.map((ev, i) => (
            <div key={i} className="ws-timeline-item">
              <div className={`ws-timeline-dot ${ev.type}`} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: '0.875rem', fontWeight: 500, color: 'var(--text)' }}>{ev.label}</div>
                {ev.sub && <div style={{ fontSize: '0.75rem', color: 'var(--text2)', marginTop: 1 }}>{ev.sub}</div>}
              </div>
              {ev.date && <div style={{ fontSize: '0.72rem', color: 'var(--text3)', whiteSpace: 'nowrap', flexShrink: 0 }}>{ev.date}</div>}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

type ViewMode = 'inline' | 'popup' | 'fullscreen' | null

function TabFajlok({ detail }: { detail: WorkspaceDetail }) {
  const [active, setActive] = useState<number | null>(null)
  const [viewMode, setViewMode] = useState<ViewMode>(null)

  const videos = detail.fajlok.map((f, i) => ({ f, i })).filter(x => x.f.tipus === 'video')
  const kepek  = detail.fajlok.map((f, i) => ({ f, i })).filter(x => x.f.tipus === 'kep')
  const len = detail.fajlok.length

  const thumbBtn: React.CSSProperties = {
    background: 'none', border: 'none', padding: 0, width: '100%',
    textAlign: 'left', cursor: 'pointer', font: 'inherit', display: 'block',
  }

  function openAt(i: number) { setActive(i); setViewMode('inline') }
  function closeInline()     { setActive(null); setViewMode(null) }
  function goPrev() { if (active === null) return; setActive((active - 1 + len) % len) }
  function goNext() { if (active === null) return; setActive((active + 1) % len) }

  const currentFajl = active !== null ? detail.fajlok[active] : null

  if (detail.fajlok.length === 0) {
    return (
      <div className="ws-tab-body">
        <div className="empty-state" style={{ padding: '3rem 0' }}>
          <Icon name="video" size={32} />
          <div className="empty-state-title">Nincs felvétel</div>
          <div className="empty-state-desc">A VideoCheck részletoldalon lehet felvételeket feltölteni.</div>
          <Link href={`/dashboard/videocheck/${detail.id}`} className="btn btn-secondary btn-sm" style={{ marginTop: '0.75rem' }}>
            Részletoldal megnyitása
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div className="ws-tab-body">
      {/* ── Inline lejátszó ── */}
      {currentFajl && viewMode === 'inline' && (
        <div className="ws-card" style={{ padding: 0, overflow: 'hidden' }}>
          {/* Kontroll sáv */}
          <div style={{
            display: 'flex', alignItems: 'center', gap: 6,
            padding: '0.5rem 0.65rem',
            background: 'var(--surface2)',
            borderBottom: '1px solid var(--border)',
            flexWrap: 'wrap',
          }}>
            <span style={{ fontSize: '0.72rem', color: 'var(--text3)', fontWeight: 600, flexShrink: 0 }}>
              {active! + 1} / {len}
            </span>
            {len > 1 && (
              <>
                <button onClick={goPrev} type="button" className="btn btn-ghost btn-sm" style={{ padding: '0.2rem 0.45rem', minWidth: 0 }} aria-label="Előző">
                  <Icon name="arrow-left" size={13} />
                </button>
                <button onClick={goNext} type="button" className="btn btn-ghost btn-sm" style={{ padding: '0.2rem 0.45rem', minWidth: 0 }} aria-label="Következő">
                  <Icon name="arrow-right" size={13} />
                </button>
              </>
            )}
            <div style={{ flex: 1 }} />
            <button
              onClick={() => setViewMode('popup')}
              type="button" className="btn btn-ghost btn-sm"
              style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: '0.75rem' }}
              title="Popup nézetben"
            >
              <Icon name="maximize-2" size={13} /> Popup
            </button>
            <button
              onClick={() => setViewMode('fullscreen')}
              type="button" className="btn btn-ghost btn-sm"
              style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: '0.75rem' }}
              title="Teljes képernyő"
            >
              <Icon name="maximize" size={13} /> Teljes képernyő
            </button>
            <button
              onClick={closeInline} type="button" className="btn btn-ghost btn-sm"
              style={{ padding: '0.2rem 0.45rem', minWidth: 0 }} aria-label="Bezárás"
            >
              <Icon name="x" size={13} />
            </button>
          </div>

          {/* Média terület */}
          <div style={{ background: '#000', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            {currentFajl.tipus === 'video' ? (
              <video
                key={currentFajl.url}
                src={currentFajl.url}
                controls
                autoPlay
                style={{ width: '100%', maxHeight: '52vh', display: 'block' }}
              />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={currentFajl.url}
                alt="Felvétel"
                style={{ width: '100%', maxHeight: '52vh', objectFit: 'contain', display: 'block' }}
              />
            )}
          </div>

          {/* Alap sáv: fájlnév + letöltés */}
          <div style={{
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            padding: '0.45rem 0.65rem',
            background: 'var(--surface2)',
            borderTop: '1px solid var(--border)',
            gap: 8,
          }}>
            <span style={{ fontSize: '0.7rem', color: 'var(--text3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 }}>
              {currentFajl.public_id?.split('/').pop() ?? (currentFajl.tipus === 'video' ? 'videó' : 'fotó')}
            </span>
            <a
              href={currentFajl.url}
              download
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-ghost btn-sm"
              style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: '0.75rem', flexShrink: 0 }}
            >
              <Icon name="download" size={13} /> Letöltés
            </a>
          </div>
        </div>
      )}

      {/* ── Videók bélyegképei ── */}
      {videos.length > 0 && (
        <div className="ws-card">
          <div className="ws-card-title"><Icon name="video" size={14} /> Videók ({videos.length})</div>
          <div className="ws-media-grid">
            {videos.map(({ f, i }, pos) => (
              <button key={i} type="button" onClick={() => openAt(i)} className="ws-media-thumb" style={thumbBtn}>
                <div style={{
                  width: '100%', aspectRatio: '16/9',
                  background: 'var(--bg2)', borderRadius: 6,
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  border: `1px solid ${active === i && viewMode === 'inline' ? 'var(--accent)' : 'var(--border)'}`,
                  transition: 'border-color 0.15s',
                }}>
                  <Icon name="play" size={24} style={{ color: 'var(--accent)' }} />
                </div>
                <div style={{ fontSize: '0.72rem', color: 'var(--text3)', marginTop: 4, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {f.public_id?.split('/').pop() ?? `videó_${pos + 1}`}
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* ── Fotók bélyegképei ── */}
      {kepek.length > 0 && (
        <div className="ws-card">
          <div className="ws-card-title"><Icon name="eye" size={14} /> Fotók ({kepek.length})</div>
          <div className="ws-media-grid">
            {kepek.map(({ f, i }, pos) => (
              <button key={i} type="button" onClick={() => openAt(i)} className="ws-media-thumb" style={thumbBtn}>
                <div style={{
                  width: '100%', aspectRatio: '4/3',
                  background: 'var(--bg2)', borderRadius: 6, overflow: 'hidden',
                  border: `1px solid ${active === i && viewMode === 'inline' ? 'var(--accent)' : 'var(--border)'}`,
                  transition: 'border-color 0.15s',
                }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={f.url} alt={`fotó ${pos + 1}`} style={{ width: '100%', height: '100%', objectFit: 'cover' }} loading="lazy" />
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* ── Popup / Teljes képernyő lightbox ── */}
      {(viewMode === 'popup' || viewMode === 'fullscreen') && (
        <MediaLightbox
          fajlok={detail.fajlok}
          index={active}
          onClose={() => setViewMode('inline')}
          onNavigate={setActive}
          mode={viewMode}
          onSwitchToFullscreen={viewMode === 'popup' ? () => setViewMode('fullscreen') : undefined}
        />
      )}
    </div>
  )
}

// ── Fő panel ─────────────────────────────────────────────────────────────────

export default function MunkakDetailPanel({ detail, onStatusChange, onMuszakiChange }: Props) {
  const [tab, setTab] = useState<WorkspaceTab>('attekintes')
  const color = statusColor(detail.statusz)

  const TABS: { key: WorkspaceTab; label: string }[] = [
    { key: 'attekintes', label: 'Áttekintés' },
    { key: 'fajlok',     label: `Felvételek${detail.fajlok.length > 0 ? ` (${detail.fajlok.length})` : ''}` },
    { key: 'elozmenyek', label: 'Előzmények' },
  ]

  return (
    <div className="ws-detail-panel">
      {/* ── Fejléc ── */}
      <div className="ws-detail-header">
        <div className="ws-detail-identity">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <div className="ws-detail-plate">{detail.rendszam}</div>
            <Link href={`/dashboard/videocheck/${detail.id}`}
              className="btn btn-secondary btn-sm" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Icon name="settings" size={13} /> Szerkesztés
            </Link>
          </div>
          {detail.auto && (
            <div className="ws-detail-car-info">
              {[detail.auto.marka, detail.auto.tipus, detail.auto.evjarat].filter(Boolean).join(' · ')}
            </div>
          )}
          <div className="ws-detail-customer">
            {detail.ugyfelNev || <span style={{ opacity: 0.4 }}>Névtelen ügyfél</span>}
            {detail.ugyfelTelefon && (
              <a href={`tel:${detail.ugyfelTelefon}`} style={{ marginLeft: 10, fontSize: '0.8125rem', color: 'var(--accent)' }}>
                {detail.ugyfelTelefon}
              </a>
            )}
          </div>
        </div>

        <div className="ws-detail-actions">
          <StatusDropdown detail={detail} onStatusChange={onStatusChange} />
        </div>
      </div>

      {/* Állapot vonalka */}
      <div style={{ height: 2, background: `linear-gradient(90deg, ${color}, ${color}40)`, flexShrink: 0 }} />

      {/* ── Tab navigáció ── */}
      <div className="ws-tab-nav">
        {TABS.map(t => (
          <button key={t.key} type="button"
            className={`ws-tab-btn${tab === t.key ? ' active' : ''}`}
            onClick={() => setTab(t.key)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* ── Tab tartalom ── */}
      <div style={{ flex: 1, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
        {tab === 'attekintes' && <TabAttekintes detail={detail} onMuszakiChange={onMuszakiChange} />}
        {tab === 'fajlok' && <TabFajlok detail={detail} />}
        {tab === 'elozmenyek' && (
          <div className="ws-tab-body">
            <div className="ws-card">
              <div className="ws-card-title"><Icon name="clock" size={14} /> Teljes előzmény</div>
              <div className="ws-timeline">
                {buildTimeline(detail).map((ev, i) => (
                  <div key={i} className="ws-timeline-item">
                    <div className={`ws-timeline-dot ${ev.type}`} />
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: '0.875rem', fontWeight: 500, color: 'var(--text)' }}>{ev.label}</div>
                      {ev.sub && <div style={{ fontSize: '0.75rem', color: 'var(--text2)', marginTop: 1 }}>{ev.sub}</div>}
                    </div>
                    {ev.date && <div style={{ fontSize: '0.72rem', color: 'var(--text3)', whiteSpace: 'nowrap' }}>{ev.date}</div>}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
