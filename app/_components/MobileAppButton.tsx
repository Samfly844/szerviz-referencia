'use client'

import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import QRCode from 'qrcode'
import Icon from './Icon'

interface ApkInfo {
  available: boolean
  version?: string
  sizeMB?: number
  releasedAt?: string
}

function isMobileUserAgent(): boolean {
  if (typeof navigator === 'undefined') return false
  return /android|iphone|ipad|ipod|mobile/i.test(navigator.userAgent)
}

export default function MobileAppButton() {
  const [open, setOpen] = useState(false)
  const [info, setInfo] = useState<ApkInfo | null>(null)
  const [qrDataUrl, setQrDataUrl] = useState<string>('')
  const [onMobile, setOnMobile] = useState(false)
  const [origin, setOrigin] = useState('')

  useEffect(() => {
    setOnMobile(isMobileUserAgent())
    setOrigin(window.location.origin)
  }, [])

  // QR + info lekérése ha modal megnyílik
  useEffect(() => {
    if (!open) return

    fetch('/api/app/info')
      .then(r => r.json())
      .then((data: ApkInfo) => setInfo(data))
      .catch(() => setInfo({ available: false }))

    if (origin) {
      QRCode.toDataURL(`${origin}/app-letoltes`, {
        width: 180,
        margin: 1,
        color: { dark: '#0f172a', light: '#ffffff' },
        errorCorrectionLevel: 'M',
      })
        .then(setQrDataUrl)
        .catch(() => setQrDataUrl(''))
    }
  }, [open, origin])

  // ESC zár
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        title="Mobil app letöltése"
        aria-label="Mobil app letöltése"
        className="topbar-action-btn"
      >
        <Icon name="qr" size={15} />
      </button>

      {open && typeof document !== 'undefined' && createPortal(
        <div
          onClick={() => setOpen(false)}
          role="dialog"
          aria-modal="true"
          style={{
            position: 'fixed', inset: 0,
            background: 'rgba(0, 0, 0, 0.32)',
            backdropFilter: 'blur(8px)',
            WebkitBackdropFilter: 'blur(8px)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            zIndex: 9999,
            padding: '1rem',
          }}
        >
          <div
            onClick={e => e.stopPropagation()}
            style={{
              background: 'rgba(14,24,48,0.72)',
              backdropFilter: 'blur(24px)',
              WebkitBackdropFilter: 'blur(24px)',
              border: '1px solid rgba(45,212,191,0.18)',
              borderRadius: 'var(--radius)',
              padding: '1.25rem',
              maxWidth: 340,
              width: '100%',
              maxHeight: '90vh',
              overflowY: 'auto',
              boxShadow: '0 24px 64px rgba(0,0,0,0.45), 0 0 0 1px rgba(255,255,255,0.06)',
              position: 'relative',
            }}
          >
            <button
              onClick={() => setOpen(false)}
              aria-label="Bezárás"
              style={{
                position: 'absolute', top: 12, right: 12,
                background: 'transparent', border: 0, cursor: 'pointer',
                color: 'var(--text2)', padding: 4, display: 'inline-flex',
                borderRadius: 6,
              }}
            >
              <Icon name="x" size={18} />
            </button>

            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: '1.25rem' }}>
              <div style={{
                width: 44, height: 44,
                borderRadius: 10,
                background: 'var(--accent)',
                color: 'white',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                flexShrink: 0,
              }}>
                <Icon name="phone" size={22} />
              </div>
              <div>
                <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: '1.125rem' }}>
                  VideoCheck mobilapp
                </div>
                <div style={{ fontSize: '0.8125rem', color: 'var(--text2)' }}>
                  Android telefonokra és tabletekre
                </div>
              </div>
            </div>

            {onMobile ? (
              // Mobilról: nagy letöltés gomb
              info?.available ? (
                <>
                  <a
                    href="/api/app/download"
                    className="btn btn-primary"
                    style={{ width: '100%', justifyContent: 'center', display: 'inline-flex', alignItems: 'center', gap: 8 }}
                  >
                    <Icon name="download" size={16} />
                    APK letöltése
                    {info.sizeMB ? ` (${info.sizeMB} MB)` : ''}
                  </a>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text3)', textAlign: 'center', marginTop: '0.5rem' }}>
                    Verzió: {info.version}
                  </div>
                </>
              ) : (
                <div style={{
                  padding: '1rem',
                  background: 'var(--error-bg, rgba(239,68,68,0.1))',
                  border: '1px solid rgba(239, 68, 68, 0.25)',
                  borderRadius: 8,
                  color: '#fca5a5',
                  fontSize: '0.875rem',
                  textAlign: 'center',
                }}>
                  Az APK fájl még nem érhető el.
                </div>
              )
            ) : (
              // Desktop: QR kód
              <>
                <div style={{
                  background: 'white',
                  padding: '0.75rem',
                  borderRadius: 10,
                  display: 'flex',
                  justifyContent: 'center',
                  marginBottom: '0.875rem',
                  boxShadow: '0 2px 8px rgba(0,0,0,0.15)',
                }}>
                  {qrDataUrl ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={qrDataUrl}
                      alt="QR kód a mobilapp letöltéséhez"
                      width={160}
                      height={160}
                      style={{ display: 'block' }}
                    />
                  ) : (
                    <div style={{
                      width: 160, height: 160,
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      color: 'var(--text3)', fontSize: '0.875rem',
                    }}>
                      QR kód generálása…
                    </div>
                  )}
                </div>

                <div style={{
                  fontSize: '0.875rem',
                  color: 'var(--text2)',
                  textAlign: 'center',
                  marginBottom: '1rem',
                  lineHeight: 1.5,
                }}>
                  Olvassa be a QR kódot a telefonjával vagy QR olvasójával,
                  és töltse le a <strong>videocheck.apk</strong> fájlt.
                </div>

                {info?.available && (
                  <div style={{
                    display: 'flex', gap: '0.5rem', justifyContent: 'center', flexWrap: 'wrap',
                    fontSize: '0.75rem',
                    marginBottom: '1rem',
                  }}>
                    <span style={{
                      padding: '0.25rem 0.6rem',
                      background: 'var(--bg2)',
                      borderRadius: 6,
                      border: '1px solid var(--border)',
                      color: 'var(--text2)',
                      display: 'inline-flex', alignItems: 'center', gap: 4,
                    }}>
                      <Icon name="check-circle" size={11} />
                      v{info.version}
                    </span>
                    <span style={{
                      padding: '0.25rem 0.6rem',
                      background: 'var(--bg2)',
                      borderRadius: 6,
                      border: '1px solid var(--border)',
                      color: 'var(--text2)',
                      display: 'inline-flex', alignItems: 'center', gap: 4,
                    }}>
                      <Icon name="download" size={11} />
                      {info.sizeMB} MB
                    </span>
                  </div>
                )}

                {!info?.available && (
                  <div style={{
                    padding: '0.75rem',
                    background: 'rgba(245, 158, 11, 0.1)',
                    border: '1px solid rgba(245, 158, 11, 0.3)',
                    borderRadius: 8,
                    color: '#f59e0b',
                    fontSize: '0.8125rem',
                    textAlign: 'center',
                    marginBottom: '1rem',
                  }}>
                    Az APK fájl még nem érhető el. A QR kód már most működik —
                    amint az APK feltöltődik, a letöltés elérhető lesz.
                  </div>
                )}
              </>
            )}

            <div style={{
              borderTop: '1px solid var(--border)',
              paddingTop: '1rem',
              marginTop: '0.5rem',
              display: 'flex',
              gap: '0.5rem',
              justifyContent: 'center',
              flexWrap: 'wrap',
            }}>
              <a
                href="/app-letoltes"
                target="_blank"
                rel="noopener"
                className="btn btn-ghost btn-sm"
                style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
              >
                <Icon name="arrow-right" size={12} />
                Letöltési oldal
              </a>
            </div>
          </div>
        </div>,
        document.body
      )}

      <style>{`
        @media (min-width: 768px) {
          .mobile-app-btn-label { display: inline !important; }
        }
      `}</style>
    </>
  )
}
