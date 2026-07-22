'use client'

import { useState } from 'react'
import Icon from '@/app/_components/Icon'
import { statusLabel, statusColor, SIMPLIFIED_STATUSES } from '@/lib/felvetelStatus'
import type { MunkaItem } from './types'
import NewFelvetelButton from './NewFelvetelButton'

interface Props {
  munkak: MunkaItem[]
  selectedId: string | null
  onSelect: (id: string) => void
  canCreate: boolean
}

export default function MunkakListPanel({ munkak, selectedId, onSelect, canCreate }: Props) {
  const [q, setQ] = useState('')
  const [statusFilter, setStatusFilter] = useState<string>('osszes')
  // 'Videós' szűrő: csak a videócheck-felvételeket mutatja (a fotó-alapú
  // munkafelvételeket nem). Ez váltja ki a korábbi külön 'VideoCheck-ek' menüt.
  const [videoOnly, setVideoOnly] = useState(false)

  const filtered = munkak.filter((m) => {
    const matchQ = !q.trim() ||
      m.rendszam.toLowerCase().includes(q.toLowerCase()) ||
      (m.ugyfelNev ?? '').toLowerCase().includes(q.toLowerCase())
    const matchS = statusFilter === 'osszes' || m.statusz === statusFilter
    const matchV = !videoOnly || m.tipus === 'videocheck'
    return matchQ && matchS && matchV
  })

  return (
    <div className="ws-list-panel">
      {/* ── Fejléc ── */}
      <div className="ws-list-header">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.625rem' }}>
          <span style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: '0.9375rem' }}>
            Munkák
          </span>
          {canCreate && <NewFelvetelButton />}
        </div>

        {/* Keresés */}
        <div className="ws-search-wrap">
          <Icon name="search" size={13} />
          <input
            className="ws-search"
            placeholder="Rendszám, ügyfél…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          {q && (
            <button type="button" onClick={() => setQ('')}
              style={{ background: 'none', border: 'none', color: 'var(--text3)', cursor: 'pointer', padding: 0, display: 'flex' }}>
              <Icon name="x" size={12} />
            </button>
          )}
        </div>

        {/* Státusz szűrők */}
        <div className="ws-filter-strip">
          <button
            type="button"
            className={`ws-filter-chip${videoOnly ? ' active' : ''}`}
            onClick={() => setVideoOnly(v => !v)}
            title="Csak a videós felvételek"
            style={videoOnly ? { '--chip-color': '#ef4444' } as React.CSSProperties : undefined}
          >
            <Icon name="video" size={11} /> Videós
          </button>
          <button
            type="button"
            className={`ws-filter-chip${statusFilter === 'osszes' ? ' active' : ''}`}
            onClick={() => setStatusFilter('osszes')}
          >Összes</button>
          {SIMPLIFIED_STATUSES.map((s) => (
            <button key={s} type="button"
              className={`ws-filter-chip${statusFilter === s ? ' active' : ''}`}
              onClick={() => setStatusFilter(s)}
              style={statusFilter === s ? { '--chip-color': statusColor(s) } as React.CSSProperties : undefined}
            >
              {statusLabel(s)}
            </button>
          ))}
        </div>
      </div>

      {/* ── Lista ── */}
      <div className="ws-list-body">
        {filtered.length === 0 ? (
          <div style={{ padding: '2.5rem 1rem', textAlign: 'center', color: 'var(--text3)', fontSize: '0.8125rem' }}>
            {q || statusFilter !== 'osszes' || videoOnly ? 'Nincs találat' : 'Még nincsenek munkák'}
          </div>
        ) : (
          filtered.map((m) => {
            const active = m.id === selectedId
            const color = statusColor(m.statusz)
            const date = new Date(m.createdAt).toLocaleDateString('hu-HU', { month: 'short', day: 'numeric' })
            const videoCount = m.fajlokCount

            return (
              <div
                key={m.id}
                className={`ws-list-item${active ? ' active' : ''}`}
                onClick={() => onSelect(m.id)}
                role="button" tabIndex={0}
                onKeyDown={(e) => e.key === 'Enter' && onSelect(m.id)}
              >
                {/* Aktív indikátor csík */}
                {active && <div className="ws-list-item-bar" style={{ background: color }} />}

                <div className="ws-list-item-main">
                  {/* Sor 1: rendszám + dátum */}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <span className="ws-plate">{m.rendszam}</span>
                    <span style={{ fontSize: '0.7rem', color: 'var(--text3)', flexShrink: 0 }}>{date}</span>
                  </div>

                  {/* Sor 2: ügyfél */}
                  <div style={{ fontSize: '0.8125rem', color: 'var(--text2)', marginTop: 2 }}>
                    {m.ugyfelNev || <span style={{ opacity: 0.5 }}>Névtelen</span>}
                  </div>

                  {/* Sor 3: státusz + meta */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 6 }}>
                    <span style={{
                      display: 'inline-flex', alignItems: 'center', gap: 4,
                      fontSize: '0.7rem', fontWeight: 600, color: color,
                      background: `${color}18`, borderRadius: 20, padding: '1px 7px',
                    }}>
                      <span style={{ width: 5, height: 5, borderRadius: '50%', background: color }} />
                      {statusLabel(m.statusz)}
                    </span>
                    {videoCount > 0 && (
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: '0.68rem', color: 'var(--text3)' }}>
                        <Icon name="video" size={10} />{videoCount}
                      </span>
                    )}
                    {m.checklistProgress && (
                      <span style={{ fontSize: '0.68rem', color: 'var(--text3)', marginLeft: 'auto' }}>
                        {m.checklistProgress.kesz}/{m.checklistProgress.osszes}
                      </span>
                    )}
                    {m.ajanlatOsszeg !== null && !m.checklistProgress && (
                      <span style={{ fontSize: '0.68rem', color: 'var(--text3)', marginLeft: 'auto' }}>
                        {m.ajanlatOsszeg.toLocaleString('hu-HU')} Ft
                      </span>
                    )}
                  </div>
                </div>
              </div>
            )
          })
        )}
      </div>

      <div className="ws-list-footer">
        <span>{filtered.length} munka</span>
      </div>
    </div>
  )
}
