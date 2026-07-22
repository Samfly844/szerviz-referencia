'use client'

import { useState } from 'react'

const REASONS = [
  { value: 'too_expensive',    label: 'Túl drága' },
  { value: 'missing_feature',  label: 'Hiányzik egy fontos funkció' },
  { value: 'just_testing',     label: 'Csak kipróbáltam' },
  { value: 'competitor',       label: 'Másik szoftvert választottam' },
  { value: 'not_ready',        label: 'Még nem döntöttem' },
  { value: 'other',            label: 'Egyéb' },
] as const

type Reason = typeof REASONS[number]['value']

interface Props {
  onClose: () => void
}

export default function FeedbackSurveyModal({ onClose }: Props) {
  const [reason, setReason] = useState<Reason | null>(null)
  const [freeText, setFreeText] = useState('')
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)

  async function submit() {
    setBusy(true)
    await fetch('/api/feedback/survey', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'trial_no_upgrade',
        reason: reason ?? undefined,
        freeText: freeText.trim() || undefined,
      }),
    }).catch(() => {})
    setSent(true)
    setBusy(false)
    setTimeout(onClose, 2000)
  }

  return (
    <div style={{
      position: 'fixed', inset: 0, zIndex: 9000,
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      background: 'rgba(0,0,0,0.55)', backdropFilter: 'blur(4px)',
      padding: '1rem',
    }}>
      <div style={{
        background: 'var(--surface)', border: '1px solid var(--border)',
        borderRadius: 16, padding: '2rem', maxWidth: 460, width: '100%',
        boxShadow: '0 24px 64px rgba(0,0,0,0.35)',
      }}>
        {sent ? (
          <div style={{ textAlign: 'center', padding: '1.5rem 0' }}>
            <div style={{ fontSize: '2rem', marginBottom: 12 }}>🙏</div>
            <div style={{ fontWeight: 700, fontSize: '1.0625rem', marginBottom: 6 }}>
              Köszönjük a visszajelzést!
            </div>
            <div style={{ color: 'var(--text2)', fontSize: '0.875rem' }}>
              Segíti a fejlesztéseinket.
            </div>
          </div>
        ) : (
          <>
            <div style={{ marginBottom: '1.25rem' }}>
              <div style={{ fontWeight: 700, fontSize: '1.0625rem', marginBottom: 6 }}>
                Gyors kérdés…
              </div>
              <div style={{ color: 'var(--text2)', fontSize: '0.875rem' }}>
                Miért nem indítottál előfizetést? (nem kötelező)
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: '1.25rem' }}>
              {REASONS.map(r => (
                <button
                  key={r.value}
                  onClick={() => setReason(reason === r.value ? null : r.value)}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 10,
                    padding: '0.625rem 0.875rem', borderRadius: 8, border: '1.5px solid',
                    borderColor: reason === r.value ? 'var(--accent)' : 'var(--border)',
                    background: reason === r.value ? 'rgba(45,212,191,0.08)' : 'var(--bg)',
                    color: 'inherit', cursor: 'pointer', textAlign: 'left',
                    fontSize: '0.875rem', transition: 'border-color 0.15s, background 0.15s',
                  }}
                >
                  <span style={{
                    width: 16, height: 16, borderRadius: '50%', flexShrink: 0,
                    border: `2px solid ${reason === r.value ? 'var(--accent)' : 'var(--border2)'}`,
                    background: reason === r.value ? 'var(--accent)' : 'transparent',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                  }}>
                    {reason === r.value && (
                      <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#fff' }} />
                    )}
                  </span>
                  {r.label}
                </button>
              ))}
            </div>

            <textarea
              value={freeText}
              onChange={e => setFreeText(e.target.value)}
              placeholder="Egyéb megjegyzés… (opcionális)"
              rows={3}
              maxLength={1000}
              style={{
                width: '100%', padding: '0.625rem 0.75rem', borderRadius: 8,
                border: '1.5px solid var(--border)', background: 'var(--bg)',
                color: 'inherit', fontSize: '0.875rem', resize: 'vertical',
                marginBottom: '1.25rem', boxSizing: 'border-box',
                fontFamily: 'inherit',
              }}
            />

            <div style={{ display: 'flex', gap: 10 }}>
              <button
                onClick={submit}
                disabled={busy}
                className="btn btn-primary"
                style={{ flex: 1 }}
              >
                {busy ? 'Küldés…' : 'Elküldöm'}
              </button>
              <button
                onClick={onClose}
                className="btn btn-ghost"
                style={{ flex: 1 }}
              >
                Nem érdekel
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
