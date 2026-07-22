'use client'

import { useEffect, useState } from 'react'
import Icon from '@/app/_components/Icon'

interface Props {
  elfogadva: boolean
  rendszam: string
  marValaszolt?: boolean
}

export default function ValaszPopup({ elfogadva, rendszam, marValaszolt = false }: Props) {
  const [phase, setPhase] = useState<'hidden' | 'in' | 'out'>('hidden')
  const [progress, setProgress] = useState(100)

  useEffect(() => {
    // Start enter animation after first paint
    const enterTimer = requestAnimationFrame(() => {
      requestAnimationFrame(() => setPhase('in'))
    })

    const duration = 2000
    const start = Date.now()
    const interval = setInterval(() => {
      setProgress(Math.max(0, 100 - ((Date.now() - start) / duration) * 100))
    }, 16)

    const closeTimer = setTimeout(() => {
      clearInterval(interval)
      setPhase('out')
      setTimeout(() => window.close(), 280)
    }, duration)

    return () => {
      cancelAnimationFrame(enterTimer)
      clearTimeout(closeTimer)
      clearInterval(interval)
    }
  }, [])

  const accent = elfogadva ? '#16a34a' : '#dc2626'
  const accentLight = elfogadva ? 'rgba(22,163,74,0.08)' : 'rgba(220,38,38,0.08)'

  return (
    <>
      <style>{`
        @keyframes popIn {
          from { opacity: 0; transform: scale(0.88) translateY(12px); }
          to   { opacity: 1; transform: scale(1) translateY(0); }
        }
        @keyframes popOut {
          from { opacity: 1; transform: scale(1); }
          to   { opacity: 0; transform: scale(0.92); }
        }
        .vp-card { opacity: 0; }
        .vp-card.in  { animation: popIn  0.28s cubic-bezier(0.34,1.56,0.64,1) forwards; }
        .vp-card.out { animation: popOut 0.25s ease forwards; }
      `}</style>

      <div data-theme="light" style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'rgba(15,23,42,0.55)',
        backdropFilter: 'blur(8px)',
        padding: '1rem',
      }}>
        <div
          className={`vp-card ${phase}`}
          style={{
            background: 'var(--surface)',
            border: '1px solid var(--border)',
            borderRadius: 'var(--radius-xl)',
            padding: '2.5rem 2rem 0',
            boxShadow: 'var(--shadow-lg)',
            maxWidth: 400,
            width: '100%',
            textAlign: 'center',
            overflow: 'hidden',
            fontFamily: 'var(--font-body)',
          }}
        >
          <div style={{
            width: 72, height: 72, borderRadius: '50%',
            background: marValaszolt ? 'rgba(100,116,139,0.1)' : accentLight,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            color: marValaszolt ? 'var(--text2)' : elfogadva ? 'var(--success)' : 'var(--error)',
            margin: '0 auto 1.25rem',
          }}>
            <Icon name={marValaszolt ? 'info' : elfogadva ? 'check-circle' : 'x-circle'} size={40} strokeWidth={1.7} />
          </div>

          <h1 style={{ fontFamily: 'var(--font-display)', margin: '0 0 0.5rem', fontSize: '1.35rem', fontWeight: 700, color: 'var(--text)' }}>
            {marValaszolt
              ? 'Már leadta válaszát'
              : elfogadva ? 'Elfogadva!' : 'Elutasítva'}
          </h1>

          {rendszam && (
            <p style={{ margin: '0 0 0.5rem', color: 'var(--text2)', fontSize: '0.9rem' }}>
              Rendszám: <strong style={{ color: 'var(--text)', letterSpacing: '0.5px' }}>{rendszam}</strong>
            </p>
          )}

          <p style={{ color: 'var(--text2)', fontSize: '0.875rem', margin: '0 0 1.75rem', lineHeight: 1.6 }}>
            {marValaszolt
              ? <>
                  Ezt az ajánlatot korábban már{' '}
                  <strong style={{ color: elfogadva ? 'var(--success)' : 'var(--error)' }}>
                    {elfogadva ? 'elfogadta' : 'elutasította'}
                  </strong>.{' '}
                  A válasz nem módosítható.
                </>
              : elfogadva
                ? 'Köszönjük visszajelzését! A szerviz értesítést kapott.'
                : 'Megkaptuk visszajelzését. A szerviz hamarosan felveszi Önnel a kapcsolatot.'}
          </p>

          <div style={{ height: 4, background: 'var(--bg2)' }}>
            <div style={{
              height: '100%',
              width: `${progress}%`,
              background: marValaszolt ? 'var(--text3)' : accent,
              transition: 'width 0.016s linear',
            }} />
          </div>
        </div>
      </div>
    </>
  )
}
