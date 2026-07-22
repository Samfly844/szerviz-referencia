'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import Icon from '@/app/_components/Icon'

interface ObStep {
  id: string
  label: string
  done: boolean
  href: string
}

interface Props {
  steps: ObStep[]
  done: number
}

const STORAGE_KEY = 'ob_dismissed'

export default function OnboardingSection({ steps, done }: Props) {
  const [dismissed, setDismissed] = useState(false)

  useEffect(() => {
    try {
      if (localStorage.getItem(STORAGE_KEY) === '1') setDismissed(true)
    } catch { /* ignore */ }
  }, [])

  if (dismissed) return null

  function dismiss() {
    try { localStorage.setItem(STORAGE_KEY, '1') } catch { /* ignore */ }
    setDismissed(true)
  }

  return (
    <div className="card mb-6" style={{ borderColor: 'var(--border2)', background: 'var(--accent-soft)' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.875rem' }}>
        <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 10 }}>
          <span className="icon-box icon-box-sm" style={{ color: 'var(--accent)' }}>
            <Icon name="check-circle" size={16} />
          </span>
          Első lépések
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ fontSize: '0.8125rem', color: 'var(--text2)', fontWeight: 600 }}>
            {done}/{steps.length} kész
          </span>
          <button
            type="button"
            onClick={dismiss}
            title="Elrejtés"
            style={{
              background: 'none', border: 'none', cursor: 'pointer',
              color: 'var(--text3)', display: 'inline-flex', padding: 4, borderRadius: 6,
              transition: 'color 0.15s',
            }}
            onMouseOver={e => { e.currentTarget.style.color = 'var(--text)' }}
            onMouseOut={e => { e.currentTarget.style.color = 'var(--text3)' }}
          >
            <Icon name="x" size={15} />
          </button>
        </div>
      </div>
      <div style={{ height: 3, borderRadius: 99, background: 'var(--border2)', marginBottom: '1rem', overflow: 'hidden' }}>
        <div style={{
          height: '100%',
          width: `${Math.round((done / steps.length) * 100)}%`,
          borderRadius: 99,
          background: 'linear-gradient(90deg, var(--accent), var(--accent2))',
          transition: 'width 0.4s cubic-bezier(0.4,0,0.2,1)',
          boxShadow: '0 0 8px var(--accent-glow-strong)',
        }} />
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.375rem' }}>
        {steps.map(s => (
          <Link key={s.id} href={s.done ? '#' : s.href} style={{
            display: 'flex', alignItems: 'center', gap: '0.75rem',
            padding: '0.5rem 0.625rem', borderRadius: 9,
            textDecoration: 'none', color: 'inherit',
            background: s.done ? 'transparent' : 'var(--accent-glow)',
            border: `1px solid ${s.done ? 'transparent' : 'var(--icon-box-border)'}`,
            opacity: s.done ? 0.55 : 1,
            pointerEvents: s.done ? 'none' : 'auto',
            transition: 'background 0.15s',
          }}>
            <span style={{ color: s.done ? 'var(--success)' : 'var(--text3)', flexShrink: 0 }}>
              {s.done
                ? <Icon name="check-circle" size={16} />
                : <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}><circle cx="12" cy="12" r="10" /></svg>
              }
            </span>
            <span style={{ fontSize: '0.875rem', fontWeight: s.done ? 400 : 500, textDecoration: s.done ? 'line-through' : 'none' }}>
              {s.label}
            </span>
            {!s.done && <Icon name="arrow-right" size={13} style={{ marginLeft: 'auto', color: 'var(--accent)' }} />}
          </Link>
        ))}
      </div>
    </div>
  )
}
