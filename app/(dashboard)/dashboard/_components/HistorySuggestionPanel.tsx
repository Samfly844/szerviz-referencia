'use client'

import { useState, useEffect, useTransition } from 'react'
import Icon from '@/app/_components/Icon'
import { getHistorySuggestions, type HistorySuggestion } from '@/app/actions/historySuggestions'

function durLabel(perc: number) {
  if (perc < 60) return `${perc} perc`
  return perc % 60 === 0 ? `${perc / 60} óra` : `${Math.floor(perc / 60)},5 óra`
}

interface Props {
  rendszam: string
  kategoria: string
  onAccept: (params: { megjegyzes: string; forrasId: string }) => void
}

export default function HistorySuggestionPanel({ rendszam, kategoria, onAccept }: Props) {
  const [open, setOpen] = useState(true)
  const [suggestions, setSuggestions] = useState<HistorySuggestion[]>([])
  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!rendszam || !kategoria) return
    setSuggestions([])
    setError(null)
    startTransition(async () => {
      const result = await getHistorySuggestions({ rendszam, kategoria })
      if (!result.ok) { setError(result.error); return }
      setSuggestions(result.data)
    })
  }, [rendszam, kategoria])

  if (isPending) {
    return (
      <div style={{ padding: '0.75rem 1rem', background: 'var(--bg2)', borderRadius: 10, border: '1px solid var(--border)', fontSize: '0.8125rem', color: 'var(--text2)', display: 'flex', alignItems: 'center', gap: 8 }}>
        <Icon name="clock" size={14} />
        Előzmények betöltése…
      </div>
    )
  }

  if (error || suggestions.length === 0) return null

  const best = suggestions[0]
  const allParts = best.parts

  function buildMegjegyzes() {
    if (allParts.length === 0) return ''
    const lines = allParts.map((p) => `- ${p.nev}${p.cikkszam ? ` (${p.cikkszam})` : ''} × ${p.mennyiseg} ${p.egyseg}`)
    return `Javasolt alkatrészek (előzmény alapján):\n${lines.join('\n')}`
  }

  return (
    <div style={{ background: 'var(--accent-soft)', border: '1px solid var(--border2)', borderRadius: 10, overflow: 'hidden' }}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0.6rem 1rem', background: 'none', border: 'none', cursor: 'pointer' }}
      >
        <span style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.875rem', fontWeight: 600, color: 'var(--accent)' }}>
          <Icon name="star" size={14} />
          {suggestions.length} előzménybejegyzés – javaslat elérhető
        </span>
        <Icon name={open ? 'chevron-up' : 'chevron-down'} size={14} />
      </button>

      {open && (
        <div style={{ padding: '0 1rem 0.875rem' }}>
          <div style={{ fontSize: '0.75rem', color: 'var(--text3)', marginBottom: '0.625rem' }}>
            Utolsó eset: {new Date(best.createdAt).toLocaleDateString('hu-HU')}
            {best.laborPercEstimate ? ` · Becsült munkaidő: ${durLabel(best.laborPercEstimate)}` : ''}
          </div>

          {allParts.length > 0 ? (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', marginBottom: '0.75rem' }}>
              {allParts.map((p) => (
                <span
                  key={p.alkatreszId}
                  style={{ background: 'var(--bg2)', border: '1px solid var(--border)', borderRadius: 6, padding: '0.2rem 0.6rem', fontSize: '0.75rem', color: 'var(--text2)' }}
                >
                  {p.nev} × {p.mennyiseg}
                </span>
              ))}
            </div>
          ) : (
            <div style={{ fontSize: '0.8125rem', color: 'var(--text3)', marginBottom: '0.75rem' }}>
              Nincs alkatrész az előzményben
            </div>
          )}

          {allParts.length > 0 && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
              onClick={() => onAccept({ megjegyzes: buildMegjegyzes(), forrasId: best.felvetelId })}
            >
              <Icon name="check" size={13} />
              Javaslat átvétele a megjegyzésbe
            </button>
          )}
        </div>
      )}
    </div>
  )
}
