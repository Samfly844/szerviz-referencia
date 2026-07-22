'use client'

import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import Icon from './Icon'

interface ApkInfo {
  available: boolean
  version?: string
  sizeMB?: number
  releasedAt?: string
  downloadUrl?: string
}

function isMobileUserAgent(): boolean {
  if (typeof navigator === 'undefined') return false
  return /android|iphone|ipad|ipod|mobile/i.test(navigator.userAgent)
}

export default function InstallAppCard() {
  const [info, setInfo] = useState<ApkInfo | null>(null)
  const [qrDataUrl, setQrDataUrl] = useState<string>('')
  const [dismissed, setDismissed] = useState(false)
  const [onMobile, setOnMobile] = useState(false)
  const [origin, setOrigin] = useState('')

  useEffect(() => {
    setOnMobile(isMobileUserAgent())
    setOrigin(window.location.origin)

    try {
      if (localStorage.getItem('install_card_dismissed') === '1') setDismissed(true)
    } catch {}

    fetch('/api/app/info')
      .then(r => r.json())
      .then((data: ApkInfo) => setInfo(data))
      .catch(() => setInfo({ available: false }))
  }, [])

  useEffect(() => {
    if (!origin) return
    const url = `${origin}/app-letoltes`
    QRCode.toDataURL(url, {
      width: 200,
      margin: 1,
      color: { dark: '#0f172a', light: '#ffffff' },
      errorCorrectionLevel: 'M',
    })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(''))
  }, [origin])

  if (dismissed) return null
  if (!info) return null

  const handleDismiss = () => {
    setDismissed(true)
    try { localStorage.setItem('install_card_dismissed', '1') } catch {}
  }

  return (
    <div className="card" style={{
      background: 'linear-gradient(135deg, var(--accent-glow), var(--bg2))',
      border: '1px solid var(--accent)',
      position: 'relative',
      overflow: 'hidden',
    }}>
      <button
        onClick={handleDismiss}
        aria-label="Elrejtés"
        style={{
          position: 'absolute', top: 8, right: 8,
          background: 'transparent', border: 0, cursor: 'pointer',
          color: 'var(--text2)', padding: 4, display: 'inline-flex',
        }}
      >
        <Icon name="x" size={16} />
      </button>

      <div style={{
        display: 'grid',
        gridTemplateColumns: onMobile ? '1fr' : 'auto 1fr',
        gap: '1.5rem',
        alignItems: 'center',
      }}>
        {!onMobile && (
          <div style={{
            background: 'white',
            padding: '0.75rem',
            borderRadius: 12,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: 'fit-content',
          }}>
            {qrDataUrl ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={qrDataUrl}
                alt="QR kód a mobilapp letöltéséhez"
                width={180}
                height={180}
                style={{ display: 'block' }}
              />
            ) : (
              <div style={{
                width: 180, height: 180,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                color: 'var(--text3)', fontSize: '0.75rem',
              }}>
                QR kód generálása…
              </div>
            )}
          </div>
        )}

        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
            <div style={{
              width: 36, height: 36,
              borderRadius: 8,
              background: 'var(--accent)',
              color: 'white',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              flexShrink: 0,
            }}>
              <Icon name="phone" size={18} />
            </div>
            <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: '1.0625rem' }}>
              VideoCheck – Android app
            </div>
          </div>

          {onMobile ? (
            <>
              <div style={{ fontSize: '0.875rem', color: 'var(--text2)', marginBottom: '1rem' }}>
                Telepítse közvetlenül a telefonjára a videós felvételek rögzítéséhez.
                A natív app gyorsabb, kamera közvetlenül elérhető, offline is működik.
              </div>
              {info.available ? (
                <a
                  href="/api/app/download"
                  className="btn btn-primary"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}
                >
                  <Icon name="download" size={16} />
                  APK letöltése
                  {info.sizeMB ? ` (${info.sizeMB} MB)` : ''}
                </a>
              ) : (
                <div style={{ fontSize: '0.8125rem', color: 'var(--text3)', fontStyle: 'italic' }}>
                  Az APK még készül – hamarosan elérhető lesz.
                </div>
              )}
            </>
          ) : (
            <>
              <div style={{ fontSize: '0.875rem', color: 'var(--text2)', marginBottom: '1rem' }}>
                Olvassa be a QR kódot a telefonja kamerájával vagy QR olvasójával,
                és töltse le a <strong>videocheck.apk</strong> fájlt. Telefonon
                és tableten egyaránt működik.
              </div>

              {info.available ? (
                <div style={{
                  display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'center',
                  fontSize: '0.8125rem', color: 'var(--text2)',
                }}>
                  <span style={{
                    display: 'inline-flex', alignItems: 'center', gap: 4,
                    padding: '0.25rem 0.5rem',
                    background: 'var(--bg)',
                    borderRadius: 6,
                    border: '1px solid var(--border)',
                  }}>
                    <Icon name="check-circle" size={12} />
                    Verzió: <strong>{info.version}</strong>
                  </span>
                  <span style={{
                    display: 'inline-flex', alignItems: 'center', gap: 4,
                    padding: '0.25rem 0.5rem',
                    background: 'var(--bg)',
                    borderRadius: 6,
                    border: '1px solid var(--border)',
                  }}>
                    <Icon name="download" size={12} />
                    Méret: <strong>{info.sizeMB} MB</strong>
                  </span>
                  <a
                    href="/app-letoltes"
                    target="_blank"
                    rel="noopener"
                    className="btn btn-ghost btn-sm"
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
                  >
                    <Icon name="arrow-right" size={12} />
                    Letöltési oldal
                  </a>
                </div>
              ) : (
                <div style={{
                  fontSize: '0.8125rem',
                  color: 'var(--text3)',
                  fontStyle: 'italic',
                  padding: '0.5rem 0.75rem',
                  background: 'var(--bg)',
                  borderRadius: 6,
                  border: '1px dashed var(--border)',
                }}>
                  Az APK build még folyamatban — a QR kód már most működni fog,
                  amint az APK feltöltődik. Részletek: <code>mobilapp/BUILD_APK.md</code>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
