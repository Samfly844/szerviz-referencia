'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'

interface Location {
  id: string
  email: string
  name: string | null
  company: string | null
  deactivatedAt: string | null
}

interface PendingInvite {
  id: string
  email: string
  createdAt: string
}

interface Props {
  locations: Location[]
  pending: PendingInvite[]
}

export default function LocationManager({ locations, pending }: Props) {
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)

  async function invite(e: React.FormEvent) {
    e.preventDefault()
    if (!email.trim()) return
    setBusy(true)
    setMsg(null)
    try {
      const res = await fetch('/api/szervezet/locations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim() }),
      })
      const data = await res.json() as { ok?: boolean; error?: string }
      if (!res.ok || !data.ok) {
        setMsg({ type: 'err', text: data.error ?? 'Hiba a meghívásnál.' })
      } else {
        setMsg({ type: 'ok', text: 'Meghívó elküldve. A telephely tulajdonosának el kell fogadnia.' })
        setEmail('')
        router.refresh()
      }
    } catch {
      setMsg({ type: 'err', text: 'Hálózati hiba.' })
    } finally {
      setBusy(false)
    }
  }

  async function unlink(locationId: string, label: string) {
    if (!confirm(`Biztosan leválasztod a(z) "${label}" telephelyet a szervezetből?`)) return
    setBusy(true)
    setMsg(null)
    try {
      const res = await fetch('/api/szervezet/locations', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ locationId }),
      })
      const data = await res.json() as { ok?: boolean; error?: string }
      if (!res.ok || !data.ok) {
        setMsg({ type: 'err', text: data.error ?? 'Hiba a leválasztásnál.' })
      } else {
        router.refresh()
      }
    } catch {
      setMsg({ type: 'err', text: 'Hálózati hiba.' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      {/* Meghívó form */}
      <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 10, padding: '1.25rem', marginBottom: '1.5rem' }}>
        <h2 style={{ margin: '0 0 0.35rem', fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)' }}>
          Telephely hozzáadása
        </h2>
        <p style={{ margin: '0 0 0.85rem', fontSize: '0.78rem', color: 'var(--text2)', lineHeight: 1.5 }}>
          Add meg egy meglévő tulajdonosi fiók email címét. A fiók tulajdonosának el kell fogadnia a meghívót,
          mielőtt a telephely adatai megjelennek a szervezeti riportokban.
        </p>
        <form onSubmit={invite} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <input
            type="email"
            value={email}
            onChange={e => { setEmail(e.target.value); setMsg(null) }}
            placeholder="telephely@email.com"
            className="input"
            style={{ minWidth: 280, flex: 1 }}
            disabled={busy}
            required
          />
          <button type="submit" className="btn btn-primary btn-sm" disabled={busy || !email.trim()}>
            {busy ? 'Folyamatban...' : 'Meghívó küldése'}
          </button>
        </form>
        {msg && (
          <p style={{ margin: '0.6rem 0 0', fontSize: '0.78rem', color: msg.type === 'ok' ? '#16a34a' : '#dc2626' }}>
            {msg.text}
          </p>
        )}
      </div>

      {/* Függő meghívók */}
      {pending.length > 0 && (
        <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 10, padding: '1rem', marginBottom: '1.5rem' }}>
          <h2 style={{ margin: '0 0 0.75rem', fontSize: '0.9rem', fontWeight: 700, color: 'var(--text)' }}>
            Függő meghívók ({pending.length})
          </h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {pending.map(p => (
              <div key={p.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0.5rem 0.75rem', background: 'var(--bg)', borderRadius: 7, border: '1px solid var(--border)' }}>
                <span style={{ fontSize: '0.82rem', color: 'var(--text)' }}>{p.email}</span>
                <span style={{ fontSize: '0.7rem', color: '#d97706', fontWeight: 600 }}>
                  Elfogadásra vár · {new Date(p.createdAt).toLocaleDateString('hu-HU')}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Aktív telephelyek */}
      <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 10, overflow: 'hidden' }}>
        <div style={{ padding: '0.85rem 1rem', borderBottom: '1px solid var(--border)' }}>
          <h2 style={{ margin: 0, fontSize: '0.9rem', fontWeight: 700, color: 'var(--text)' }}>
            Aktív telephelyek ({locations.length})
          </h2>
        </div>
        {locations.length === 0 ? (
          <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text2)', fontSize: '0.85rem' }}>
            Még nincs csatolt telephely. Küldj meghívót egy tulajdonosi fióknak fent.
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
              <thead>
                <tr style={{ background: 'var(--surface2)' }}>
                  {['CÉG / NÉV', 'EMAIL', 'ÁLLAPOT', ''].map(h => (
                    <th key={h} style={{ textAlign: 'left', color: 'var(--text2)', fontWeight: 600, padding: '0.55rem 1rem', fontSize: '0.68rem', borderBottom: '1px solid var(--border)', whiteSpace: 'nowrap' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {locations.map(loc => {
                  const label = loc.company || loc.name || loc.email
                  return (
                    <tr key={loc.id} style={{ borderTop: '1px solid var(--border)' }}>
                      <td style={{ padding: '0.7rem 1rem' }}>
                        <div style={{ fontWeight: 600, color: 'var(--text)', fontSize: '0.84rem' }}>{loc.company || loc.name || '(névtelen)'}</div>
                        {loc.company && loc.name && <div style={{ fontSize: '0.72rem', color: 'var(--text2)' }}>{loc.name}</div>}
                      </td>
                      <td style={{ padding: '0.7rem 1rem', color: 'var(--text2)', fontSize: '0.78rem' }}>{loc.email}</td>
                      <td style={{ padding: '0.7rem 1rem' }}>
                        {loc.deactivatedAt ? (
                          <span style={{ padding: '2px 8px', borderRadius: 4, background: 'rgba(239,68,68,.12)', color: '#dc2626', fontSize: '0.7rem', fontWeight: 700 }}>Deaktivált</span>
                        ) : (
                          <span style={{ padding: '2px 8px', borderRadius: 4, background: 'rgba(34,197,94,.12)', color: '#16a34a', fontSize: '0.7rem', fontWeight: 700 }}>Aktív</span>
                        )}
                      </td>
                      <td style={{ padding: '0.7rem 1rem', textAlign: 'right' }}>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          style={{ color: '#dc2626', fontSize: '0.75rem' }}
                          onClick={() => unlink(loc.id, label)}
                          disabled={busy}
                        >
                          Leválaszt
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
