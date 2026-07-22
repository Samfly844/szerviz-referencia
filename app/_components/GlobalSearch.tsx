'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import Icon from './Icon'

type ResultItem = {
  type: string
  url: string
  title: string
  subtitle?: string
  meta?: string
  date?: string | Date
}

type SearchResponse = {
  q: string
  results: {
    felvetelek: ResultItem[]
    autok: ResultItem[]
    alkatreszek: ResultItem[]
    szamlak: ResultItem[]
    appointments: ResultItem[]
  }
}

const SECTION_LABELS: Record<string, string> = {
  felvetelek: 'Felvételek',
  autok: 'Autók',
  alkatreszek: 'Alkatrészek',
  szamlak: 'Számlák',
  appointments: 'Időpontok',
}

const ICONS: Record<string, 'video' | 'car' | 'wrench' | 'receipt' | 'calendar'> = {
  felvetel: 'video',
  auto: 'car',
  alkatresz: 'wrench',
  szamla: 'receipt',
  appointment: 'calendar',
}

export default function GlobalSearch() {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [data, setData] = useState<SearchResponse | null>(null)
  const [loading, setLoading] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const router = useRouter()

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setOpen(true)
        setTimeout(() => inputRef.current?.focus(), 50)
      }
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [])

  useEffect(() => {
    if (!open || query.trim().length < 2) {
      setData(null)
      return
    }
    setLoading(true)
    const ctrl = new AbortController()
    const id = setTimeout(async () => {
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(query)}`, { signal: ctrl.signal })
        if (res.ok) {
          const json: SearchResponse = await res.json()
          setData(json)
        }
      } catch {
        // aborted or network error - ignore
      } finally {
        setLoading(false)
      }
    }, 200)
    return () => {
      clearTimeout(id)
      ctrl.abort()
    }
  }, [query, open])

  const goTo = (url: string) => {
    setOpen(false)
    setQuery('')
    router.push(url)
  }

  const sections = data?.results
    ? Object.entries(data.results).filter(([, items]) => items.length > 0)
    : []
  const totalResults = sections.reduce((sum, [, items]) => sum + items.length, 0)

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setOpen(true)
          setTimeout(() => inputRef.current?.focus(), 50)
        }}
        className="global-search-trigger"
        aria-label="Keresés"
      >
        <Icon name="grid" size={14} />
        <span className="global-search-label">Keresés…</span>
        <kbd className="global-search-kbd">Ctrl+K</kbd>
      </button>
      <style>{`
        .global-search-trigger {
          display: inline-flex;
          align-items: center;
          gap: 8px;
          background: var(--surface);
          border: 1px solid var(--border);
          border-radius: 9px;
          padding: 0.45rem 0.85rem;
          color: var(--text2);
          font-size: 0.85rem;
          cursor: pointer;
          font-family: inherit;
          min-width: 220px;
          transition: border-color 0.15s, background 0.15s;
        }
        .global-search-trigger:hover { border-color: var(--border2); }
        .global-search-label { flex: 1; text-align: left; }
        .global-search-kbd {
          padding: 2px 6px;
          background: var(--surface2);
          border: 1px solid var(--border);
          border-radius: 4px;
          font-size: 0.7rem;
        }
        @media (max-width: 860px) {
          .global-search-trigger {
            min-width: 0;
            padding: 0.5rem 0.6rem;
          }
          .global-search-label { display: none; }
          .global-search-kbd { display: none; }
        }
      `}</style>

      {open && (
        <div
          onClick={() => setOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.5)',
            zIndex: 1000,
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'flex-start',
            paddingTop: '10vh',
          }}
        >
          <div
            onClick={e => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: 640,
              background: 'var(--surface)',
              border: '1px solid var(--border)',
              borderRadius: 12,
              boxShadow: '0 20px 60px rgba(0,0,0,0.4)',
              overflow: 'hidden',
              margin: '0 16px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '0.85rem 1rem', borderBottom: '1px solid var(--border)' }}>
              <Icon name="grid" size={18} />
              <input
                ref={inputRef}
                value={query}
                onChange={e => setQuery(e.target.value)}
                placeholder="Keresés felvételekben, autókban, számlákban, alkatrészekben…"
                style={{
                  flex: 1,
                  background: 'transparent',
                  border: 'none',
                  outline: 'none',
                  fontSize: '0.95rem',
                  color: 'var(--text)',
                }}
              />
              {loading && <span style={{ fontSize: '0.75rem', color: 'var(--text2)' }}>Keresés…</span>}
              <button onClick={() => setOpen(false)} style={{ background: 'none', border: 'none', color: 'var(--text2)', cursor: 'pointer' }}>
                <Icon name="x" size={16} />
              </button>
            </div>

            <div style={{ maxHeight: '60vh', overflowY: 'auto' }}>
              {query.trim().length < 2 && (
                <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text2)', fontSize: '0.85rem' }}>
                  Írj be legalább 2 karaktert a kereséshez.
                </div>
              )}
              {query.trim().length >= 2 && !loading && totalResults === 0 && data && (
                <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text2)', fontSize: '0.85rem' }}>
                  Nincs találat a „{query}” keresésre.
                </div>
              )}
              {sections.map(([sectionKey, items]) => (
                <div key={sectionKey}>
                  <div style={{
                    padding: '0.5rem 1rem',
                    fontSize: '0.7rem',
                    textTransform: 'uppercase',
                    letterSpacing: 0.5,
                    color: 'var(--text2)',
                    background: 'var(--surface2)',
                    fontWeight: 600,
                  }}>
                    {SECTION_LABELS[sectionKey] || sectionKey} ({items.length})
                  </div>
                  {items.map((item, idx) => {
                    const icon = ICONS[item.type] || 'grid'
                    return (
                      <button
                        key={`${sectionKey}-${idx}`}
                        onClick={() => goTo(item.url)}
                        style={{
                          width: '100%',
                          padding: '0.7rem 1rem',
                          background: 'none',
                          border: 'none',
                          borderTop: '1px solid var(--border)',
                          textAlign: 'left',
                          cursor: 'pointer',
                          display: 'flex',
                          gap: 12,
                          alignItems: 'center',
                          color: 'var(--text)',
                        }}
                        onMouseEnter={e => (e.currentTarget.style.background = 'var(--surface2)')}
                        onMouseLeave={e => (e.currentTarget.style.background = 'none')}
                      >
                        <Icon name={icon} size={16} />
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontWeight: 600, fontSize: '0.875rem' }}>{item.title}</div>
                          {item.subtitle && (
                            <div style={{ fontSize: '0.75rem', color: 'var(--text2)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {item.subtitle}
                            </div>
                          )}
                        </div>
                        {item.meta && (
                          <div style={{ fontSize: '0.75rem', color: 'var(--text2)' }}>{item.meta}</div>
                        )}
                      </button>
                    )
                  })}
                </div>
              ))}
            </div>

            <div style={{ padding: '0.5rem 1rem', borderTop: '1px solid var(--border)', fontSize: '0.7rem', color: 'var(--text2)', display: 'flex', justifyContent: 'space-between' }}>
              <span>Esc — bezárás</span>
              <span>Ctrl+K — gyors keresés</span>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
