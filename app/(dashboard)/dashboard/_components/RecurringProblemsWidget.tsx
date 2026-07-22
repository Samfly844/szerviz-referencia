'use client'

import { useState, useEffect, useTransition } from 'react'
import Link from 'next/link'
import Icon from '@/app/_components/Icon'
import { getRecurringProblems, type RecurringProblem } from '@/app/actions/recurringProblems'

const THRESHOLD_OPTIONS = [2, 3, 4, 5]

export default function RecurringProblemsWidget() {
  const [threshold, setThreshold] = useState(3)
  const [data, setData] = useState<RecurringProblem[]>([])
  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [sortBy, setSortBy] = useState<'count' | 'date'>('count')

  useEffect(() => {
    setError(null)
    startTransition(async () => {
      const result = await getRecurringProblems({ threshold, limit: 10 })
      if (!result.ok) { setError(result.error); return }
      setData(result.data)
    })
  }, [threshold])

  const sorted = [...data].sort((a, b) =>
    sortBy === 'count'
      ? b.count - a.count
      : new Date(b.lastOccurrence).getTime() - new Date(a.lastOccurrence).getTime()
  )

  return (
    <div className="card">
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.875rem', flexWrap: 'wrap', gap: 8 }}>
        <div style={{ fontFamily: 'var(--font-display)', fontSize: '1rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}>
          <span className="icon-box icon-box-sm" style={{ color: 'var(--warning)' }}>
            <Icon name="alert" size={14} />
          </span>
          Ismétlődő problémák
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {/* Sort toggle */}
          <button
            type="button"
            className={`btn btn-sm ${sortBy === 'count' ? 'btn-secondary' : 'btn-ghost'}`}
            onClick={() => setSortBy('count')}
            title="Rendezés: darabszám"
          >
            <Icon name="trending-up" size={12} />
          </button>
          <button
            type="button"
            className={`btn btn-sm ${sortBy === 'date' ? 'btn-secondary' : 'btn-ghost'}`}
            onClick={() => setSortBy('date')}
            title="Rendezés: dátum"
          >
            <Icon name="calendar" size={12} />
          </button>

          {/* Threshold control */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: '0.75rem', color: 'var(--text2)' }}>
            <span>Min:</span>
            <div style={{ display: 'flex', gap: 2 }}>
              {THRESHOLD_OPTIONS.map((t) => (
                <button
                  key={t}
                  type="button"
                  className={`btn btn-sm ${threshold === t ? 'btn-secondary' : 'btn-ghost'}`}
                  style={{ minWidth: 28, padding: '0 6px', fontSize: '0.75rem' }}
                  onClick={() => setThreshold(t)}
                >
                  {t}×
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Content */}
      {isPending ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
          {[1, 2, 3].map((i) => (
            <div key={i} style={{ height: 36, background: 'var(--bg2)', borderRadius: 8, opacity: 0.6 }} />
          ))}
        </div>
      ) : error ? (
        <div style={{ fontSize: '0.8125rem', color: 'var(--error)', padding: '0.5rem 0' }}>{error}</div>
      ) : sorted.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '1.5rem 0', color: 'var(--text3)', fontSize: '0.8125rem' }}>
          <Icon name="check-circle" size={20} strokeWidth={1.5} />
          <div style={{ marginTop: 6 }}>Nincs ismétlődő probléma az elmúlt 12 hónapban</div>
          <div style={{ marginTop: 2, fontSize: '0.75rem' }}>(küszöb: {threshold}× vagy több)</div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.375rem' }}>
          {sorted.map((p, i) => (
            <Link
              key={`${p.autoId}-${p.kategoria}`}
              href={`/dashboard/auto-tortenete?rendszam=${encodeURIComponent(p.rendszam)}`}
              className="ops-row"
              style={{ textDecoration: 'none', borderRadius: 8 }}
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 600, fontSize: '0.8125rem', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ fontFamily: 'var(--font-display)', letterSpacing: 0.5 }}>
                    {p.rendszam}
                  </span>
                  {p.ugyfelNev && (
                    <span style={{ color: 'var(--text3)', fontWeight: 400 }}>· {p.ugyfelNev}</span>
                  )}
                </div>
                <div style={{ fontSize: '0.75rem', color: 'var(--text2)' }}>
                  {p.kategoriaLabel} · utolsó: {new Date(p.lastOccurrence).toLocaleDateString('hu-HU')}
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                <span style={{
                  background: i < 3 ? 'rgba(234,179,8,0.12)' : 'var(--bg2)',
                  color: i < 3 ? 'var(--warning)' : 'var(--text2)',
                  border: `1px solid ${i < 3 ? 'rgba(234,179,8,0.3)' : 'var(--border)'}`,
                  borderRadius: 6,
                  padding: '0.15rem 0.5rem',
                  fontSize: '0.75rem',
                  fontWeight: 700,
                  fontFamily: 'var(--font-display)',
                }}>
                  {p.count}×
                </span>
                <Icon name="arrow-right" size={12} />
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}
