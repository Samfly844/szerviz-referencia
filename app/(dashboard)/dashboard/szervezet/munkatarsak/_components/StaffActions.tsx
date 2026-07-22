'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'

interface Props {
  id: string
  name: string | null
  deactivated: boolean
}

export default function StaffActions({ id, name, deactivated }: Props) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  async function toggle() {
    const action = deactivated ? 'reactivate' : 'deactivate'
    const label = name || 'a munkatárs'
    const confirmMsg = deactivated
      ? `Biztosan újra aktiválod: "${label}"?`
      : `Biztosan deaktiválod: "${label}"? A munkatárs nem fog tudni belépni, és a mobil hozzáférése azonnal megszűnik.`
    if (!confirm(confirmMsg)) return
    setBusy(true)
    setErr(null)
    try {
      const res = await fetch(`/api/szervezet/munkatarsak/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      })
      const data = await res.json() as { ok?: boolean; error?: string }
      if (!res.ok || !data.ok) {
        setErr(data.error ?? 'Hiba a műveletnél.')
      } else {
        router.refresh()
      }
    } catch {
      setErr('Hálózati hiba.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
      <button
        type="button"
        className="btn btn-ghost btn-sm"
        style={{ color: deactivated ? '#16a34a' : '#dc2626', fontSize: '0.75rem', whiteSpace: 'nowrap' }}
        onClick={toggle}
        disabled={busy}
      >
        {busy ? '...' : deactivated ? 'Aktivál' : 'Deaktivál'}
      </button>
      {err && <span style={{ fontSize: '0.68rem', color: '#dc2626' }}>{err}</span>}
    </div>
  )
}
