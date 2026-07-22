'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import Icon from '@/app/_components/Icon'
import { usePermissions } from '@/app/_hooks/usePermissions'

export default function AjanlatActions({
  id, statusz, ugyfelEmail,
}: {
  id: string
  statusz: string
  ugyfelEmail?: string | null
}) {
  const router = useRouter()
  const { can } = usePermissions()
  const [busy, setBusy] = useState<'delete' | 'email' | null>(null)
  const [msg, setMsg] = useState('')

  const sendEmail = async () => {
    if (busy || !ugyfelEmail) return
    const confirmText = statusz === 'DRAFT'
      ? `Biztosan kiküldöd az ajánlatot a következő címre: ${ugyfelEmail}?\n\nKiküldés után az ajánlat lezárul, a tartalma már nem lesz szerkeszthető.`
      : `Biztosan újraküldöd az ajánlatot a következő címre: ${ugyfelEmail}?`
    if (!confirm(confirmText)) return
    setBusy('email')
    setMsg('')
    try {
      const res = await fetch(`/api/ajanlatok/${id}/email`, { method: 'POST' })
      const d = await res.json()
      setMsg(res.ok ? 'Email elküldve!' : d.error || 'Hiba történt')
      if (res.ok) router.refresh()
    } finally { setBusy(null) }
  }

  const remove = async () => {
    if (busy) return
    if (!confirm('Biztosan törli ezt az ajánlatot?')) return
    setBusy('delete')
    try {
      const res = await fetch(`/api/ajanlatok/${id}`, { method: 'DELETE' })
      if (res.ok) router.push('/dashboard/ajanlatok')
      else setBusy(null)
    } catch { setBusy(null) }
  }

  return (
    <div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        {can('ajanlat:write') && statusz === 'DRAFT' && (
          <Link href={`/dashboard/ajanlatok/${id}/edit`} className="btn btn-ghost btn-sm">
            <Icon name="pencil" size={14} /> Szerkesztés
          </Link>
        )}
        {can('ajanlat:write') && ugyfelEmail && (
          <button onClick={sendEmail} disabled={!!busy} className="btn btn-ghost btn-sm">
            <Icon name="mail" size={14} /> {busy === 'email' ? 'Küldés…' : 'Email küldés'}
          </button>
        )}
        <a href={`/api/ajanlatok/${id}/pdf`} download className="btn btn-primary btn-sm">
          <Icon name="download" size={14} /> PDF
        </a>
        {can('ajanlat:write') && (
          <button
            onClick={remove}
            disabled={!!busy}
            className="btn btn-ghost btn-sm"
            style={{ marginLeft: 'auto', color: '#ef4444' }}
          >
            <Icon name="trash" size={14} /> {busy === 'delete' ? 'Törlés…' : 'Törlés'}
          </button>
        )}
      </div>

      {msg && (
        <div style={{ marginTop: 8, fontSize: '0.8125rem', color: msg.includes('elküldve') ? 'var(--success, #16a34a)' : 'var(--text2)' }}>
          {msg}
        </div>
      )}
    </div>
  )
}
