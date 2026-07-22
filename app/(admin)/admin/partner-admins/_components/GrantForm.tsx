'use client'

import { useState } from 'react'

type FoundUser = { id: string; name: string | null; email: string; role: string; partnerAdminGrantedAt: string | null }

export default function GrantForm() {
  const [email, setEmail] = useState('')
  const [note, setNote] = useState('')
  const [searching, setSearching] = useState(false)
  const [granting, setGranting] = useState(false)
  const [found, setFound] = useState<FoundUser | null>(null)
  const [errorMsg, setErrorMsg] = useState('')

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault()
    if (!email.trim()) return
    setSearching(true)
    setFound(null)
    setErrorMsg('')
    try {
      const res = await fetch(`/api/admin/partner-admins/search?email=${encodeURIComponent(email.trim())}`)
      const data = await res.json() as { user?: FoundUser; error?: string }
      if (!res.ok || !data.user) {
        setErrorMsg(data.error ?? 'Nem található felhasználó ezzel az email-lel.')
      } else {
        setFound(data.user)
      }
    } catch {
      setErrorMsg('Hálózati hiba. Próbálja újra.')
    } finally {
      setSearching(false)
    }
  }

  async function handleGrant() {
    if (!found) return
    setGranting(true)
    setErrorMsg('')
    try {
      const res = await fetch(`/api/admin/users/${found.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'grant-partner-admin', reason: note.trim() || undefined }),
      })
      const data = await res.json() as { ok?: boolean; error?: string }
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error ?? 'Hiba a jogosultság adásakor.')
        setGranting(false)
      } else {
        // Sikeres — frissítjük az oldalt, hogy az új partner admin megjelenjen a listában
        window.location.reload()
      }
    } catch {
      setErrorMsg('Hálózati hiba. Próbálja újra.')
      setGranting(false)
    }
  }

  return (
    <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 10, padding: '1.25rem', marginBottom: '1.5rem' }}>
      <h2 style={{ margin: '0 0 1rem', fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)' }}>
        Jogosultság adása
      </h2>

      <form onSubmit={handleSearch} style={{ display: 'flex', gap: 8, marginBottom: '0.75rem', flexWrap: 'wrap' }}>
        <input
          type="email"
          value={email}
          onChange={e => { setEmail(e.target.value); setFound(null); setErrorMsg('') }}
          placeholder="felhasznalo@email.com"
          className="input"
          style={{ minWidth: 280, flex: 1 }}
          disabled={searching || granting}
          required
        />
        <button
          type="submit"
          className="btn btn-primary btn-sm"
          disabled={searching || granting || !email.trim()}
        >
          {searching ? 'Keresés...' : 'Keresés'}
        </button>
      </form>

      {!found && errorMsg && (
        <p style={{ fontSize: '0.8rem', color: '#dc2626', margin: '0 0 0.75rem' }}>{errorMsg}</p>
      )}

      {found && (
        <div style={{ background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 8, padding: '0.85rem', marginBottom: '0.75rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
            <div>
              <div style={{ fontWeight: 600, color: 'var(--text)', fontSize: '0.88rem' }}>{found.name ?? '(névtelen)'}</div>
              <div style={{ fontSize: '0.78rem', color: 'var(--text2)' }}>{found.email} · {found.role}</div>
              {found.partnerAdminGrantedAt && (
                <div style={{ fontSize: '0.72rem', color: '#d97706', marginTop: 4 }}>
                  ⚠ Már rendelkezik partner admin jogosultsággal ({new Date(found.partnerAdminGrantedAt).toLocaleDateString('hu-HU')}). Az újbóli adás felülírja a megjegyzést.
                </div>
              )}
            </div>
          </div>
          <div style={{ marginTop: '0.75rem' }}>
            <label style={{ display: 'block', fontSize: '0.72rem', color: 'var(--text2)', marginBottom: 4 }}>
              Megjegyzés (cég neve, kérés dátuma, kontaktszemély stb.)
            </label>
            <textarea
              value={note}
              onChange={e => setNote(e.target.value)}
              placeholder="pl. Kovács Kft. — 5 telephellyel rendelkeznek, Kovács Béla kérte 2026-06-04"
              className="input"
              rows={3}
              style={{ width: '100%', resize: 'vertical', fontSize: '0.82rem' }}
              maxLength={500}
              disabled={granting}
            />
            <div style={{ fontSize: '0.68rem', color: 'var(--text2)', textAlign: 'right' }}>{note.length}/500</div>
          </div>
          {errorMsg && (
            <p style={{ fontSize: '0.78rem', color: '#dc2626', margin: '0.4rem 0 0' }}>{errorMsg}</p>
          )}
          <div style={{ display: 'flex', gap: 8, marginTop: '0.6rem' }}>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={handleGrant}
              disabled={granting}
            >
              {granting ? 'Folyamatban...' : '✓ Jogosultság adása'}
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => { setFound(null); setErrorMsg('') }}
              disabled={granting}
            >
              Mégse
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
