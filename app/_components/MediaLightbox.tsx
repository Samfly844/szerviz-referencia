'use client'

import { useEffect, useCallback } from 'react'
import Icon from '@/app/_components/Icon'
import { nextIndex, prevIndex, extractR2Key, type MediaFajl } from '@/lib/mediaLightbox'

export type { MediaFajl }

interface Props {
  fajlok: MediaFajl[]
  index: number | null
  onClose: () => void
  onNavigate: (index: number) => void
  publicDownload?: boolean
  mode?: 'popup' | 'fullscreen'
  onSwitchToFullscreen?: () => void
}

export default function MediaLightbox({
  fajlok, index, onClose, onNavigate,
  publicDownload = false,
  mode = 'fullscreen',
  onSwitchToFullscreen,
}: Props) {
  const len = fajlok.length

  const goPrev = useCallback(() => {
    if (index === null || len === 0) return
    onNavigate(prevIndex(index, len))
  }, [index, len, onNavigate])

  const goNext = useCallback(() => {
    if (index === null || len === 0) return
    onNavigate(nextIndex(index, len))
  }, [index, len, onNavigate])

  useEffect(() => {
    if (index === null) return
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose()
      if (e.key === 'ArrowLeft') goPrev()
      if (e.key === 'ArrowRight') goNext()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [index, onClose, goPrev, goNext])

  if (index === null || !fajlok[index]) return null
  const current = fajlok[index]

  const download = async () => {
    if (publicDownload) {
      window.open(current.url, '_blank', 'noopener,noreferrer')
      return
    }
    const key = extractR2Key(current)
    if (key) {
      try {
        const res = await fetch(`/api/download?key=${encodeURIComponent(key)}`, { credentials: 'include' })
        if (res.ok) {
          const { url } = await res.json()
          window.open(url, '_blank', 'noopener,noreferrer')
          return
        }
      } catch {
        // fallback alább
      }
    }
    window.open(current.url, '_blank', 'noopener,noreferrer')
  }

  const btnStyle: React.CSSProperties = {
    background: 'rgba(255,255,255,0.10)', border: 'none', color: '#fff',
    borderRadius: 8, padding: '0.4rem 0.75rem', fontSize: '0.8rem',
    cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.3rem',
    whiteSpace: 'nowrap',
  }

  const iconBtnStyle: React.CSSProperties = {
    ...btnStyle,
    padding: '0.4rem 0.5rem',
    borderRadius: '50%',
    width: 36, height: 36,
    justifyContent: 'center',
  }

  const topBar = (
    <div style={{
      display: 'flex', justifyContent: 'space-between', alignItems: 'center',
      padding: '0.75rem 1rem',
      flexShrink: 0,
    }}>
      <span style={{ color: '#94a3b8', fontSize: '0.85rem', fontWeight: 600 }}>
        {index + 1} / {len}
      </span>
      <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
        <button onClick={download} style={btnStyle}>
          <Icon name="download" size={14} /> Letöltés
        </button>
        {mode === 'popup' && onSwitchToFullscreen && (
          <button onClick={onSwitchToFullscreen} style={btnStyle} title="Teljes képernyő">
            <Icon name="maximize" size={14} /> Teljes képernyő
          </button>
        )}
        <button onClick={onClose} aria-label="Bezárás" style={iconBtnStyle}>
          <Icon name="x" size={16} />
        </button>
      </div>
    </div>
  )

  const mediaEl = (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 1, overflow: 'hidden', padding: mode === 'popup' ? '0' : '0.5rem 1rem' }}>
      {current.tipus === 'video' ? (
        <video
          key={current.url}
          src={current.url}
          controls
          autoPlay
          style={{ maxWidth: '100%', maxHeight: mode === 'popup' ? '68vh' : '76vh', borderRadius: mode === 'popup' ? 0 : 10, background: '#000', display: 'block' }}
        />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={current.url}
          alt="Felvétel"
          style={{ maxWidth: '100%', maxHeight: mode === 'popup' ? '68vh' : '76vh', objectFit: 'contain', borderRadius: mode === 'popup' ? 0 : 10, display: 'block' }}
        />
      )}
    </div>
  )

  const navBtns = len > 1 && (
    <>
      <button onClick={goPrev} aria-label="Előző" style={{
        position: 'absolute', left: mode === 'popup' ? 8 : '1rem', top: '50%', transform: 'translateY(-50%)',
        background: 'rgba(0,0,0,0.45)', border: '1px solid rgba(255,255,255,0.15)', color: '#fff',
        borderRadius: '50%', width: 40, height: 40, fontSize: '1.2rem',
        cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}>‹</button>
      <button onClick={goNext} aria-label="Következő" style={{
        position: 'absolute', right: mode === 'popup' ? 8 : '1rem', top: '50%', transform: 'translateY(-50%)',
        background: 'rgba(0,0,0,0.45)', border: '1px solid rgba(255,255,255,0.15)', color: '#fff',
        borderRadius: '50%', width: 40, height: 40, fontSize: '1.2rem',
        cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}>›</button>
    </>
  )

  const dots = len > 1 && (
    <div onClick={e => e.stopPropagation()} style={{ display: 'flex', gap: '0.4rem', justifyContent: 'center', padding: '0.75rem', flexShrink: 0 }}>
      {fajlok.map((_, i) => (
        <button
          key={i}
          onClick={() => onNavigate(i)}
          aria-label={`${i + 1}. elem`}
          style={{
            width: i === index ? 20 : 8, height: 8, borderRadius: 4,
            background: i === index ? '#fff' : 'rgba(255,255,255,0.3)',
            border: 'none', cursor: 'pointer', padding: 0, transition: 'all 0.2s',
          }}
        />
      ))}
    </div>
  )

  if (mode === 'popup') {
    return (
      <div
        onClick={onClose}
        style={{
          position: 'fixed', inset: 0, zIndex: 1000,
          background: 'rgba(0,0,0,0.70)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          padding: '1rem',
        }}
      >
        <div
          onClick={e => e.stopPropagation()}
          style={{
            background: '#0c1214',
            borderRadius: 16,
            width: 'min(92vw, 960px)',
            maxHeight: '90vh',
            display: 'flex', flexDirection: 'column',
            overflow: 'hidden',
            boxShadow: '0 32px 96px rgba(0,0,0,0.75), 0 0 0 1px rgba(255,255,255,0.07)',
            position: 'relative',
          }}
        >
          {topBar}
          {mediaEl}
          {dots}
          {navBtns}
        </div>
      </div>
    )
  }

  // fullscreen mode
  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed', inset: 0, zIndex: 1000,
        background: 'rgba(0,0,0,0.92)',
        display: 'flex', flexDirection: 'column',
      }}
    >
      <div onClick={e => e.stopPropagation()} style={{ position: 'relative', display: 'flex', flexDirection: 'column', height: '100%' }}>
        {topBar}
        {mediaEl}
        {dots}
        {navBtns}
      </div>
    </div>
  )
}
