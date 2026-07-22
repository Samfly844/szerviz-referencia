'use client'

import { useRouter, usePathname, useSearchParams } from 'next/navigation'
import { useEffect, useState } from 'react'

const PRESETS: { key: string; label: string }[] = [
  { key: 'this_month', label: 'E hó' },
  { key: 'last_30d', label: '30 nap' },
  { key: 'last_90d', label: '90 nap' },
  { key: 'this_year', label: 'Idén' },
  { key: 'all', label: 'Összes' },
]

export default function DateRangeControl() {
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  const active = params.get('range') ?? 'last_30d'
  const [from, setFrom] = useState(params.get('from') ?? '')
  const [to, setTo] = useState(params.get('to') ?? '')
  const [customOpen, setCustomOpen] = useState(active === 'custom')

  // Böngésző vissza/előre: az URL az igazság — re-szinkronizáljuk a custom-panel nyitottságát
  useEffect(() => { setCustomOpen(active === 'custom') }, [active])

  function go(qs: string) {
    router.push(qs ? `${pathname}?${qs}` : pathname)
  }

  function pickPreset(key: string) {
    setCustomOpen(false)
    go(new URLSearchParams({ range: key }).toString())
  }

  function applyCustom(e: React.FormEvent) {
    e.preventDefault()
    if (!from || !to) return
    go(new URLSearchParams({ range: 'custom', from, to }).toString())
  }

  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', marginBottom: '1.25rem' }}>
      {PRESETS.map(p => (
        <button key={p.key} type="button" className={'btn btn-sm ' + (active === p.key && !customOpen ? 'btn-primary' : 'btn-ghost')} onClick={() => pickPreset(p.key)}>
          {p.label}
        </button>
      ))}
      <button type="button" className={'btn btn-sm ' + (active === 'custom' || customOpen ? 'btn-primary' : 'btn-ghost')} onClick={() => setCustomOpen(o => !o)}>
        Egyedi
      </button>
      {customOpen && (
        <form onSubmit={applyCustom} style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
          <input type="date" value={from} onChange={e => setFrom(e.target.value)} className="input" style={{ padding: '0.35rem 0.5rem' }} required />
          <span style={{ color: 'var(--text2)', fontSize: '0.8rem' }}>–</span>
          <input type="date" value={to} onChange={e => setTo(e.target.value)} className="input" style={{ padding: '0.35rem 0.5rem' }} required />
          <button type="submit" className="btn btn-primary btn-sm">Alkalmaz</button>
        </form>
      )}
    </div>
  )
}
