'use client'

import { useState, useEffect, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import Icon from '@/app/_components/Icon'
import MunkakListPanel from './MunkakListPanel'
import MunkakDetailPanel from './MunkakDetailPanel'
import type { MunkaItem } from './types'
import type { WorkspaceDetail } from './workspace-types'

interface Props {
  initialMunkak: MunkaItem[]
  canCreate: boolean
}

function parseDetail(raw: Record<string, unknown>): WorkspaceDetail {
  let fajlok: WorkspaceDetail['fajlok'] = []
  let checklist: WorkspaceDetail['checklist'] = null
  let ajanlat: WorkspaceDetail['ajanlat'] = null
  let ertekeles: WorkspaceDetail['ertekeles'] = null

  try { fajlok = raw.fajlok ? JSON.parse(raw.fajlok as string) : [] } catch { /* */ }
  try { checklist = raw.checklist ? JSON.parse(raw.checklist as string) : null } catch { /* */ }
  try { ajanlat = raw.ajanlat ? JSON.parse(raw.ajanlat as string) : null } catch { /* */ }
  try { ertekeles = raw.ertekeles ? JSON.parse(raw.ertekeles as string) : null } catch { /* */ }

  const auto = raw.auto as Record<string, unknown> | null | undefined

  return {
    id: raw.id as string,
    rendszam: raw.rendszam as string,
    alvazsszam: raw.alvazsszam as string | null,
    ugyfelNev: raw.ugyfelNev as string | null,
    ugyfelEmail: raw.ugyfelEmail as string | null,
    ugyfelTelefon: raw.ugyfelTelefon as string | null,
    keszito: raw.keszito as string | null,
    megjegyzes: raw.megjegyzes as string | null,
    belsoMegjegyzes: raw.belsoMegjegyzes as string | null,
    kategoria: raw.kategoria as string | null,
    statusz: raw.statusz as string,
    createdAt: raw.createdAt as string,
    updatedAt: raw.updatedAt as string,
    fajlok,
    checklist,
    ajanlat,
    ertekeles,
    ugyfelValasz: raw.ugyfelValasz as string | null,
    megtekintetteDatum: raw.megtekintetteDatum as string | null,
    auto: auto ? {
      id: auto.id as string,
      rendszam: auto.rendszam as string,
      marka: auto.marka as string,
      tipus: auto.tipus as string,
      evjarat: auto.evjarat as number | null,
      alvazsszam: auto.alvazsszam as string | null,
      motorkod: auto.motorkod as string | null,
      kmOra: auto.kmOra as number | null,
      muszakiLejarat: auto.muszakiLejarat as string | null,
      ugyfelNev: auto.ugyfelNev as string | null,
      ugyfelEmail: auto.ugyfelEmail as string | null,
      ugyfelTelefon: auto.ugyfelTelefon as string | null,
    } : null,
  }
}

export default function MunkakWorkspace({ initialMunkak, canCreate }: Props) {
  const router = useRouter()
  const [munkak, setMunkak] = useState<MunkaItem[]>(initialMunkak)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [detail, setDetail] = useState<WorkspaceDetail | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)
  // A részletek nem fix oszlopban, hanem kattintásra jobbról becsúszó fiókban jelennek meg.
  const [drawerOpen, setDrawerOpen] = useState(false)

  const loadDetail = useCallback(async (id: string) => {
    setDetailLoading(true)
    try {
      const res = await fetch(`/api/felvetelek/${id}`)
      if (!res.ok) throw new Error('failed')
      const raw = await res.json()
      setDetail(parseDetail(raw))
    } catch { /* ignore */ }
    setDetailLoading(false)
  }, [])

  useEffect(() => {
    if (selectedId) loadDetail(selectedId)
  }, [selectedId, loadDetail])

  // Escape zárja a részlet-fiókot
  useEffect(() => {
    if (!drawerOpen) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setDrawerOpen(false) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [drawerOpen])

  const onStatusChange = useCallback(async (id: string, newStatus: string) => {
    // Optimista update a listában
    setMunkak(prev => prev.map(m => m.id === id ? { ...m, statusz: newStatus } : m))
    // Optimista update a detailban
    setDetail(prev => prev && prev.id === id ? { ...prev, statusz: newStatus } : prev)
    try {
      await fetch(`/api/felvetelek/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ statusz: newStatus }),
      })
    } catch { router.refresh() }
  }, [router])

  // Műszaki lejárat mentése az autóra → ennek alapján küld a cron 30/14/7 nappal
  // a lejárat előtt automatikus emlékeztető emailt az ügyfélnek.
  const onMuszakiChange = useCallback(async (felvetelId: string, autoId: string, muszakiLejarat: string | null) => {
    // Optimista update a detailban (az auto.muszakiLejarat mezőt frissítjük)
    setDetail(prev =>
      prev && prev.id === felvetelId && prev.auto
        ? { ...prev, auto: { ...prev.auto, muszakiLejarat } }
        : prev,
    )
    try {
      await fetch(`/api/autok/${autoId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        // üres string = a műszaki lejárat törlése (a route null-ra állítja)
        body: JSON.stringify({ muszakiLejarat: muszakiLejarat ?? '' }),
      })
    } catch { router.refresh() }
  }, [router])

  function handleSelect(id: string) {
    if (id !== selectedId) setDetail(null)
    setSelectedId(id)
    setDrawerOpen(true)
  }

  return (
    <div className="ws-inline-wrap">
      {/* ── Teljes szélességű (inline) munkalista ── */}
      <MunkakListPanel
        munkak={munkak}
        selectedId={drawerOpen ? selectedId : null}
        onSelect={handleSelect}
        canCreate={canCreate}
      />

      {/* ── Kattintásra jobbról becsúszó részlet-fiók ── */}
      {drawerOpen && <div className="edge-drawer-overlay" onClick={() => setDrawerOpen(false)} />}
      <div
        className={`munka-detail-drawer${drawerOpen ? ' open' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-hidden={!drawerOpen}
      >
        <div className="munka-detail-drawer-head">
          <span style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: '0.8125rem', color: 'var(--text2)', letterSpacing: 0.3 }}>
            Munka részletei
          </span>
          <button type="button" className="btn btn-ghost btn-sm" aria-label="Bezárás" onClick={() => setDrawerOpen(false)}>
            <Icon name="x" size={16} />
          </button>
        </div>
        <div className="munka-detail-drawer-body">
          {detailLoading ? (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 1 }}>
              <div style={{ color: 'var(--text3)', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
                <Icon name="clock" size={28} />
                <span style={{ fontSize: '0.875rem' }}>Betöltés…</span>
              </div>
            </div>
          ) : detail ? (
            <MunkakDetailPanel
              detail={detail}
              onStatusChange={onStatusChange}
              onMuszakiChange={onMuszakiChange}
            />
          ) : null}
        </div>
      </div>

      {munkak.length === 0 && (
        <div className="empty-state" style={{ margin: 'auto' }}>
          <Icon name="briefcase" size={36} />
          <div className="empty-state-title">Nincs munka</div>
          <div className="empty-state-desc">Új munkafelvételeket a mobilalkalmazásból tölthetsz fel.</div>
        </div>
      )}
    </div>
  )
}
