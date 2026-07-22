'use client'

import { useState } from 'react'
import Icon from '@/app/_components/Icon'
import MediaLightbox, { type MediaFajl } from '@/app/_components/MediaLightbox'

export default function MediaGallery({ fajlok }: { fajlok: MediaFajl[] }) {
  const [active, setActive] = useState<number | null>(null)

  if (fajlok.length === 0) return null

  return (
    <>
      {/* Grid */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))',
        gap: '0.625rem',
      }}>
        {fajlok.map((file, i) => (
          <div key={i} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <button
            onClick={() => setActive(i)}
            style={{
              position: 'relative',
              background: 'var(--bg2)',
              border: '1px solid var(--border)',
              borderRadius: 'var(--radius-sm)',
              overflow: 'hidden',
              cursor: 'pointer',
              padding: 0,
              aspectRatio: '4/3',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {file.tipus === 'video' ? (
              <>
                <div style={{ textAlign: 'center', color: 'var(--accent)' }}>
                  <div style={{ display: 'flex', justifyContent: 'center', lineHeight: 1 }}><Icon name="play" size={28} /></div>
                  <div style={{ fontSize: '0.7rem', color: 'var(--text2)', marginTop: '0.3rem', fontWeight: 600 }}>Videó</div>
                </div>
                <div style={{
                  position: 'absolute', top: 6, right: 6,
                  background: 'rgba(0,0,0,0.55)', color: '#fff',
                  borderRadius: 4, padding: '2px 6px', fontSize: '0.65rem', fontWeight: 700,
                }}>
                  {i + 1}/{fajlok.length}
                </div>
              </>
            ) : (
              <>
                {/* eslint-disable-next-line @next/next/no-img-element -- R2 presigned URL (lejáró aláírt URL); next/image optimizer inkompatibilis presigned/expiring URL-ekkel */}
                <img
                  src={file.url}
                  alt={`Felvétel ${i + 1}`}
                  style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                />
                <div style={{
                  position: 'absolute', top: 6, right: 6,
                  background: 'rgba(0,0,0,0.55)', color: '#fff',
                  borderRadius: 4, padding: '2px 6px', fontSize: '0.65rem', fontWeight: 700,
                }}>
                  {i + 1}/{fajlok.length}
                </div>
                <div style={{
                  position: 'absolute', inset: 0,
                  background: 'rgba(0,0,0,0)',
                  transition: 'background 0.15s',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                }} className="media-hover-overlay" />
              </>
            )}
          </button>
            {file.uploadedByName && (
              <div
                title={`Feltöltötte: ${file.uploadedByName}`}
                style={{ fontSize: '0.65rem', color: 'var(--text2)', lineHeight: 1.3, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
              >
                Feltöltötte: {file.uploadedByName}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Lightbox */}
      <MediaLightbox
        fajlok={fajlok}
        index={active}
        onClose={() => setActive(null)}
        onNavigate={setActive}
      />
    </>
  )
}
