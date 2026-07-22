'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import Icon from './Icon'

interface Step {
  selector: string
  title: string
  body: string
}

const STEPS: Step[] = [
  {
    selector: 'a[href="/dashboard"].sidebar-link',
    title: '👋 Üdvözöl a VideoCheck!',
    body: 'Az Áttekintő oldalon látod az összes fontos mutatót: felvételek száma, heti aktivitás, elfogadási arány — egy pillantásra.',
  },
  {
    selector: 'a[href="/dashboard/munkak"].sidebar-link',
    title: 'Munkák',
    body: 'Minden szervizmunka itt él: felvételek, videók/fotók és a hozzájuk tartozó munkamenet egy helyen. Innen indíthatsz új felvételt is.',
  },
  {
    selector: 'a[href="/dashboard/appointments"].sidebar-link',
    title: 'Időpontfoglalás',
    body: 'Naptáras időpontkezelés: foglalás, heti munkabeosztás, és automatikus emlékeztető az ügyfeleknek.',
  },
  {
    selector: 'a[href="/dashboard/ajanlatok"].sidebar-link',
    title: 'Árajánlatok',
    body: 'Küldhetsz professzionális árajánlatot — az ügyfél el is fogadhatja egy kattintással, te pedig követheted a státuszt.',
  },
  {
    selector: 'a[href="/dashboard/beallitasok"].sidebar-link',
    title: 'Beállítások',
    body: 'Cégadatok, munkalap-sablon, SMS értesítők és előfizetés kezelése. Kezdd innen — töltsd ki a profilodat!',
  },
]

const STORAGE_KEY = 'tour_v2_done'
const BUBBLE_W = 300
const PAD = 10

interface BubblePos {
  top: number
  left: number
  placement: 'right' | 'bottom' | 'top' | 'left' | 'center'
  arrowOffset: number
}

function calcBubblePos(rect: DOMRect, bubbleH: number): BubblePos {
  const vw = window.innerWidth
  const vh = window.innerHeight
  const margin = 14

  // Right
  if (rect.right + margin + BUBBLE_W + 8 <= vw) {
    const rawTop = rect.top + rect.height / 2 - bubbleH / 2
    const top = Math.min(Math.max(rawTop, margin), vh - bubbleH - margin)
    return {
      top,
      left: rect.right + margin,
      placement: 'right',
      arrowOffset: rect.top + rect.height / 2 - top,
    }
  }

  // Left
  if (rect.left - margin - BUBBLE_W - 8 >= 0) {
    const rawTop = rect.top + rect.height / 2 - bubbleH / 2
    const top = Math.min(Math.max(rawTop, margin), vh - bubbleH - margin)
    return {
      top,
      left: rect.left - margin - BUBBLE_W,
      placement: 'left',
      arrowOffset: rect.top + rect.height / 2 - top,
    }
  }

  // Bottom
  if (rect.bottom + margin + bubbleH + 8 <= vh) {
    const rawLeft = rect.left + rect.width / 2 - BUBBLE_W / 2
    return {
      top: rect.bottom + margin,
      left: Math.min(Math.max(rawLeft, margin), vw - BUBBLE_W - margin),
      placement: 'bottom',
      arrowOffset: rect.left + rect.width / 2 - Math.min(Math.max(rawLeft, margin), vw - BUBBLE_W - margin),
    }
  }

  // Top
  if (rect.top - margin - bubbleH - 8 >= 0) {
    const rawLeft = rect.left + rect.width / 2 - BUBBLE_W / 2
    return {
      top: rect.top - margin - bubbleH,
      left: Math.min(Math.max(rawLeft, margin), vw - BUBBLE_W - margin),
      placement: 'top',
      arrowOffset: rect.left + rect.width / 2 - Math.min(Math.max(rawLeft, margin), vw - BUBBLE_W - margin),
    }
  }

  // Center fallback
  return {
    top: (vh - bubbleH) / 2,
    left: (vw - BUBBLE_W) / 2,
    placement: 'center',
    arrowOffset: 0,
  }
}

export default function TourGuide() {
  const [active, setActive] = useState(false)
  const [step, setStep] = useState(0)
  const [highlightRect, setHighlightRect] = useState<DOMRect | null>(null)
  const [bubbleH, setBubbleH] = useState(160)
  const bubbleRef = useRef<HTMLDivElement>(null)

  const updateRect = useCallback((stepIdx: number) => {
    const sel = STEPS[stepIdx]?.selector
    if (!sel) { setHighlightRect(null); return }
    const el = document.querySelector<HTMLElement>(sel)
    if (el) {
      setHighlightRect(el.getBoundingClientRect())
      el.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    } else {
      setHighlightRect(null)
    }
  }, [])

  // Auto-start az első látogatásnál
  useEffect(() => {
    try {
      if (!localStorage.getItem(STORAGE_KEY)) {
        const t = setTimeout(() => setActive(true), 900)
        return () => clearTimeout(t)
      }
    } catch { /* ignore */ }
  }, [])

  // Rect frissítés lépésváltáskor + resize
  useEffect(() => {
    if (!active) return
    updateRect(step)
    const onResize = () => updateRect(step)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [active, step, updateRect])

  // Buborék magasság mérése
  useEffect(() => {
    if (!active || !bubbleRef.current) return
    const ro = new ResizeObserver(() => {
      if (bubbleRef.current) setBubbleH(bubbleRef.current.offsetHeight)
    })
    ro.observe(bubbleRef.current)
    return () => ro.disconnect()
  }, [active])

  // ESC → kilépés
  useEffect(() => {
    if (!active) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') end()
      if (e.key === 'ArrowRight' || e.key === 'Enter') next()
      if (e.key === 'ArrowLeft') prev()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, step])

  function start() {
    setStep(0)
    setActive(true)
  }

  function end() {
    try { localStorage.setItem(STORAGE_KEY, '1') } catch { /* ignore */ }
    setActive(false)
    setHighlightRect(null)
  }

  function next() {
    if (step < STEPS.length - 1) {
      setStep(s => s + 1)
    } else {
      end()
    }
  }

  function prev() {
    if (step > 0) setStep(s => s - 1)
  }

  const currentStep = STEPS[step]
  const pos = highlightRect ? calcBubblePos(highlightRect, bubbleH) : null

  const hr = highlightRect
    ? {
        x: highlightRect.left - PAD,
        y: highlightRect.top - PAD,
        w: highlightRect.width + PAD * 2,
        h: highlightRect.height + PAD * 2,
      }
    : null

  return (
    <>
      {/* Trigger gomb */}
      <button
        type="button"
        onClick={start}
        title="Bemutató indítása"
        aria-label="Bemutató indítása"
        style={{
          width: 30,
          height: 30,
          borderRadius: '50%',
          border: '1.5px solid var(--border2)',
          background: 'var(--bg2)',
          color: 'var(--text2)',
          cursor: 'pointer',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: '0.8125rem',
          fontWeight: 700,
          letterSpacing: '-0.02em',
          flexShrink: 0,
          transition: 'background 0.15s, color 0.15s, border-color 0.15s',
          fontFamily: 'var(--font-display)',
        }}
        onMouseOver={e => {
          e.currentTarget.style.background = 'var(--accent)'
          e.currentTarget.style.color = '#fff'
          e.currentTarget.style.borderColor = 'var(--accent)'
        }}
        onMouseOut={e => {
          e.currentTarget.style.background = 'var(--bg2)'
          e.currentTarget.style.color = 'var(--text2)'
          e.currentTarget.style.borderColor = 'var(--border2)'
        }}
      >
        ?
      </button>

      {active && (
        <>
          {/* SVG spotlight overlay */}
          <svg
            style={{
              position: 'fixed',
              inset: 0,
              width: '100%',
              height: '100%',
              zIndex: 9990,
              pointerEvents: 'all',
              transition: 'opacity 0.2s',
            }}
            onClick={end}
            aria-hidden="true"
          >
            <defs>
              <mask id="tour-spotlight">
                <rect width="100%" height="100%" fill="white" />
                {hr && (
                  <rect
                    x={hr.x}
                    y={hr.y}
                    width={hr.w}
                    height={hr.h}
                    rx={10}
                    fill="black"
                    style={{ transition: 'all 0.3s cubic-bezier(0.4,0,0.2,1)' }}
                  />
                )}
              </mask>
            </defs>
            <rect
              width="100%"
              height="100%"
              fill="rgba(2,6,23,0.62)"
              mask="url(#tour-spotlight)"
            />
            {/* Spotlight ring animation */}
            {hr && (
              <rect
                x={hr.x}
                y={hr.y}
                width={hr.w}
                height={hr.h}
                rx={10}
                fill="none"
                stroke="rgba(45,212,191,0.6)"
                strokeWidth={1.5}
                style={{ transition: 'all 0.3s cubic-bezier(0.4,0,0.2,1)' }}
              />
            )}
          </svg>

          {/* Buborék */}
          {pos && (
            <div
              ref={bubbleRef}
              role="dialog"
              aria-label={`Bemutató: ${currentStep.title}`}
              style={{
                position: 'fixed',
                top: pos.top,
                left: pos.left,
                width: BUBBLE_W,
                zIndex: 9991,
                background: 'var(--bg)',
                border: '1.5px solid var(--border)',
                borderRadius: 16,
                boxShadow: '0 16px 48px rgba(0,0,0,0.28), 0 4px 12px rgba(0,0,0,0.14)',
                padding: '1rem',
                pointerEvents: 'all',
                transition: 'top 0.3s cubic-bezier(0.4,0,0.2,1), left 0.3s cubic-bezier(0.4,0,0.2,1)',
              }}
              onClick={e => e.stopPropagation()}
            >
              {/* Arrow — right */}
              {pos.placement === 'right' && (
                <div style={{
                  position: 'absolute',
                  left: -8,
                  top: Math.max(12, Math.min(pos.arrowOffset - 6, bubbleH - 24)),
                  width: 0,
                  height: 0,
                  borderTop: '7px solid transparent',
                  borderBottom: '7px solid transparent',
                  borderRight: '8px solid var(--bg)',
                  filter: 'drop-shadow(-3px 0 3px rgba(0,0,0,0.12))',
                }} />
              )}
              {/* Arrow — left */}
              {pos.placement === 'left' && (
                <div style={{
                  position: 'absolute',
                  right: -8,
                  top: Math.max(12, Math.min(pos.arrowOffset - 6, bubbleH - 24)),
                  width: 0,
                  height: 0,
                  borderTop: '7px solid transparent',
                  borderBottom: '7px solid transparent',
                  borderLeft: '8px solid var(--bg)',
                  filter: 'drop-shadow(3px 0 3px rgba(0,0,0,0.12))',
                }} />
              )}
              {/* Arrow — bottom */}
              {pos.placement === 'bottom' && (
                <div style={{
                  position: 'absolute',
                  top: -8,
                  left: Math.max(12, Math.min(pos.arrowOffset - 6, BUBBLE_W - 24)),
                  width: 0,
                  height: 0,
                  borderLeft: '7px solid transparent',
                  borderRight: '7px solid transparent',
                  borderBottom: '8px solid var(--bg)',
                  filter: 'drop-shadow(0 -3px 3px rgba(0,0,0,0.12))',
                }} />
              )}
              {/* Arrow — top */}
              {pos.placement === 'top' && (
                <div style={{
                  position: 'absolute',
                  bottom: -8,
                  left: Math.max(12, Math.min(pos.arrowOffset - 6, BUBBLE_W - 24)),
                  width: 0,
                  height: 0,
                  borderLeft: '7px solid transparent',
                  borderRight: '7px solid transparent',
                  borderTop: '8px solid var(--bg)',
                  filter: 'drop-shadow(0 3px 3px rgba(0,0,0,0.12))',
                }} />
              )}

              {/* Header */}
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8, marginBottom: '0.5rem' }}>
                <div style={{
                  fontFamily: 'var(--font-display)',
                  fontWeight: 700,
                  fontSize: '0.9375rem',
                  color: 'var(--text)',
                  lineHeight: 1.3,
                }}>
                  {currentStep.title}
                </div>
                <button
                  type="button"
                  onClick={end}
                  title="Bezárás (Esc)"
                  style={{
                    background: 'none',
                    border: 'none',
                    cursor: 'pointer',
                    color: 'var(--text3)',
                    padding: 2,
                    display: 'inline-flex',
                    flexShrink: 0,
                    borderRadius: 6,
                    transition: 'color 0.12s',
                  }}
                  onMouseOver={e => { e.currentTarget.style.color = 'var(--text)' }}
                  onMouseOut={e => { e.currentTarget.style.color = 'var(--text3)' }}
                >
                  <Icon name="x" size={14} />
                </button>
              </div>

              {/* Body */}
              <div style={{
                fontSize: '0.8125rem',
                color: 'var(--text2)',
                lineHeight: 1.6,
                marginBottom: '0.875rem',
              }}>
                {currentStep.body}
              </div>

              {/* Footer: dots + nav */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                {/* Progress dots */}
                <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                  {STEPS.map((_, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => setStep(i)}
                      aria-label={`${i + 1}. lépés`}
                      style={{
                        width: i === step ? 18 : 6,
                        height: 6,
                        borderRadius: 99,
                        background: i === step ? 'var(--accent)' : 'var(--border2)',
                        border: 'none',
                        padding: 0,
                        cursor: 'pointer',
                        transition: 'width 0.25s, background 0.25s',
                        flexShrink: 0,
                      }}
                    />
                  ))}
                </div>

                {/* Nav buttons */}
                <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  <span style={{ fontSize: '0.7rem', color: 'var(--text3)', marginRight: 2 }}>
                    {step + 1}/{STEPS.length}
                  </span>
                  {step > 0 && (
                    <button
                      type="button"
                      onClick={prev}
                      className="btn btn-ghost btn-sm"
                      style={{ padding: '0.25rem 0.625rem', fontSize: '0.75rem', height: 28 }}
                    >
                      Vissza
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={next}
                    className="btn btn-primary btn-sm"
                    style={{ padding: '0.25rem 0.75rem', fontSize: '0.75rem', height: 28 }}
                  >
                    {step === STEPS.length - 1 ? (
                      <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                        <Icon name="check-circle" size={12} />
                        Kész
                      </span>
                    ) : (
                      <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                        Következő
                        <Icon name="arrow-right" size={12} />
                      </span>
                    )}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Keyboard hint */}
          <div style={{
            position: 'fixed',
            bottom: 20,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 9991,
            background: 'rgba(15,23,42,0.8)',
            backdropFilter: 'blur(8px)',
            border: '1px solid rgba(255,255,255,0.08)',
            borderRadius: 99,
            padding: '0.35rem 0.875rem',
            fontSize: '0.7rem',
            color: 'rgba(255,255,255,0.5)',
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            pointerEvents: 'none',
            whiteSpace: 'nowrap',
          }}>
            <span><kbd style={{ fontSize: '0.65rem', opacity: 0.7 }}>←</kbd> <kbd style={{ fontSize: '0.65rem', opacity: 0.7 }}>→</kbd> navigálás</span>
            <span style={{ opacity: 0.3 }}>|</span>
            <span><kbd style={{ fontSize: '0.65rem', opacity: 0.7 }}>Esc</kbd> bezárás</span>
          </div>
        </>
      )}
    </>
  )
}
