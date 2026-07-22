'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import Icon from '@/app/_components/Icon'
import { getMaintenanceSuggestions, type MaintenanceSuggestion } from '@/app/actions/maintenanceSuggestions'

interface Props {
  vehicleId: string
  rendszam: string
}

function confidenceLabel(score: number) {
  if (score >= 80) return 'Magas'
  if (score >= 40) return 'Közepes'
  return 'Alacsony'
}

function daysFromNow(isoDate: string) {
  const diff = Math.round((new Date(isoDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24))
  if (diff < 0) return `${Math.abs(diff)} napja lejárt`
  if (diff === 0) return 'Ma esedékes'
  return `${diff} nap múlva`
}

export default function MaintenanceSuggestionsPanel({ vehicleId, rendszam }: Props) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [suggestions, setSuggestions] = useState<MaintenanceSuggestion[] | null>(null)
  const [disclaimer, setDisclaimer] = useState('')
  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)

  function handleOpen() {
    setOpen(true)
    if (suggestions !== null) return
    startTransition(async () => {
      const result = await getMaintenanceSuggestions({ vehicleId })
      if (!result.ok) { setError(result.error); return }
      setSuggestions(result.data)
      setDisclaimer(result.disclaimer)
    })
  }

  function scheduleClick(s: MaintenanceSuggestion) {
    const params = new URLSearchParams({
      rendszam,
      megjegyzes: `Javasolt karbantartás: ${s.kategoriaLabel} (előző: ${new Date(s.lastOccurrence).toLocaleDateString('hu-HU')})`,
    })
    router.push(`/dashboard/appointments?${params.toString()}`)
  }

  return (
    <>
      <button
        type="button"
        className="btn btn-ghost btn-sm"
        style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
        onClick={handleOpen}
      >
        <Icon name="wrench" size={14} />
        Karbantartási javaslatok
      </button>

      {open && (
        <div
          style={{ position: 'fixed', inset: 0, zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(0,0,0,0.45)' }}
          onClick={(e) => { if (e.target === e.currentTarget) setOpen(false) }}
        >
          <div style={{ background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 16, padding: '1.5rem', width: '100%', maxWidth: 520, maxHeight: '80vh', overflowY: 'auto', boxShadow: '0 20px 60px rgba(0,0,0,0.3)' }}>
            {/* Header */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1.25rem' }}>
              <div>
                <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: '1.0625rem' }}>
                  Megelőző karbantartás
                </div>
                <div style={{ fontSize: '0.8125rem', color: 'var(--text2)', marginTop: 2 }}>
                  {rendszam} · előzmény alapján
                </div>
              </div>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(false)}>
                <Icon name="x" size={16} />
              </button>
            </div>

            {/* Content */}
            {isPending && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                {[1, 2].map((i) => (
                  <div key={i} style={{ height: 72, background: 'var(--bg2)', borderRadius: 10, opacity: 0.6 }} />
                ))}
              </div>
            )}

            {error && (
              <div style={{ fontSize: '0.875rem', color: 'var(--error)' }}>{error}</div>
            )}

            {!isPending && suggestions !== null && suggestions.length === 0 && (
              <div style={{ textAlign: 'center', padding: '2rem 0', color: 'var(--text3)' }}>
                <Icon name="check-circle" size={28} strokeWidth={1.5} />
                <div style={{ marginTop: 8, fontSize: '0.875rem' }}>
                  Nincs elegendő előzményadat a javaslatok számításához.
                </div>
                <div style={{ marginTop: 4, fontSize: '0.75rem' }}>
                  Legalább 2 azonos kategóriájú fővizsgálat szükséges.
                </div>
              </div>
            )}

            {!isPending && suggestions && suggestions.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                {suggestions.map((s) => (
                  <div
                    key={s.kategoria}
                    style={{
                      background: s.isOverdue ? 'rgba(239,68,68,0.05)' : 'var(--bg2)',
                      border: `1px solid ${s.isOverdue ? 'rgba(239,68,68,0.25)' : 'var(--border)'}`,
                      borderRadius: 10,
                      padding: '0.875rem 1rem',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 }}>
                      <div>
                        <div style={{ fontWeight: 600, fontSize: '0.9375rem', marginBottom: 3 }}>
                          {s.kategoriaLabel}
                        </div>
                        <div style={{ fontSize: '0.8125rem', color: 'var(--text2)', display: 'flex', flexDirection: 'column', gap: 2 }}>
                          <span>Átlagos ciklus: {s.avgIntervalDays} nap · {s.count} eset alapján</span>
                          <span>Utolsó: {new Date(s.lastOccurrence).toLocaleDateString('hu-HU')}</span>
                          {s.currentKmOra != null && (
                            <span>Jelenlegi km: {s.currentKmOra.toLocaleString('hu-HU')} km</span>
                          )}
                        </div>
                      </div>
                      <div style={{ textAlign: 'right', flexShrink: 0 }}>
                        <div style={{
                          fontFamily: 'var(--font-display)',
                          fontWeight: 700,
                          fontSize: '0.875rem',
                          color: s.isOverdue ? 'var(--error)' : 'var(--text)',
                        }}>
                          {daysFromNow(s.predictedNext)}
                        </div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text3)', marginTop: 2 }}>
                          {new Date(s.predictedNext).toLocaleDateString('hu-HU')}
                        </div>
                        <div style={{ fontSize: '0.7rem', color: 'var(--text3)', marginTop: 4 }}>
                          Megbízhatóság: {confidenceLabel(s.confidenceScore)} ({s.confidenceScore}%)
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      className="btn btn-sm btn-secondary"
                      style={{ marginTop: '0.75rem', display: 'inline-flex', alignItems: 'center', gap: 6 }}
                      onClick={() => scheduleClick(s)}
                    >
                      <Icon name="calendar" size={13} />
                      Időpont foglalása
                    </button>
                  </div>
                ))}

                {/* Disclaimer */}
                <div style={{ fontSize: '0.75rem', color: 'var(--text3)', padding: '0.5rem 0', borderTop: '1px solid var(--border)', marginTop: 4 }}>
                  <Icon name="alert" size={12} style={{ display: 'inline', marginRight: 4 }} />
                  {disclaimer}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  )
}
