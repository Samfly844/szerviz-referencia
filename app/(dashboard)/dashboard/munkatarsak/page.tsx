'use client'

import { useState, useEffect, useCallback } from 'react'
import Icon from '@/app/_components/Icon'
import { roleLabel } from '@/lib/rbac'

interface Employee {
  id: string
  email: string
  name: string | null
  role: string
  createdAt: string
  emailVerifiedAt: string | null
}

interface PendingInvite {
  id: string
  email: string
  role: string
  createdAt: string
  expiresAt: string
}

export default function MunkatarsakPage() {
  const [employees, setEmployees] = useState<Employee[]>([])
  const [invites, setInvites] = useState<PendingInvite[]>([])
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<'MECHANIC' | 'RECEPTIONIST' | 'VIEWER'>('MECHANIC')
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetch('/api/employees')
      const data = await res.json()
      if (res.ok) { setEmployees(data.employees); setInvites(data.pendingInvites) }
    } finally { setLoading(false) }
  }, [])

  useEffect(() => { load() }, [load])

  async function handleInvite(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true); setMsg(''); setError('')
    try {
      const res = await fetch('/api/employees', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, role }),
      })
      const data = await res.json()
      if (!res.ok) { setError(data.error || 'Hiba történt') }
      else { setMsg('Meghívó elküldve!'); setEmail(''); setShowForm(false); load() }
    } finally { setSaving(false) }
  }

  async function removeEmployee(id: string) {
    if (!confirm('Biztosan törli ezt a munkatársat?')) return
    await fetch(`/api/employees/${id}`, { method: 'DELETE' })
    load()
  }

  async function revokeInvite(id: string) {
    await fetch(`/api/employees/invites/${id}`, { method: 'DELETE' })
    load()
  }

  async function changeRole(id: string, newRole: string) {
    await fetch(`/api/employees/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: newRole }),
    })
    load()
  }

  return (
    <>
      <div className="page-header">
        <div>
          <div className="page-title"><Icon name="users" size={22} /> Munkatársak</div>
          <div className="page-subtitle">Szerepkörök és hozzáférések kezelése</div>
        </div>
        <button className="btn btn-primary" onClick={() => setShowForm(v => !v)}>
          {showForm ? 'Mégse' : '+ Meghívó küldése'}
        </button>
      </div>

      <div className="page-body">
        {msg && <div className="alert alert-success mb-4">{msg}</div>}
        {error && <div className="alert alert-danger mb-4">{error}</div>}

        {showForm && (
          <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 12, padding: 24, marginBottom: 24 }}>
            <h3 style={{ margin: '0 0 16px', fontSize: '1rem', fontWeight: 700 }}>Munkatárs meghívása</h3>
            <form onSubmit={handleInvite} style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}>
              <div style={{ flex: '1 1 220px' }}>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4, color: 'var(--text2)' }}>Email cím</label>
                <input
                  type="email" value={email} onChange={e => setEmail(e.target.value)}
                  required placeholder="munkatars@email.hu"
                  style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg)', color: 'var(--text)', fontSize: 14, boxSizing: 'border-box' }}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4, color: 'var(--text2)' }}>Szerepkör</label>
                <select
                  value={role} onChange={e => setRole(e.target.value as 'MECHANIC' | 'RECEPTIONIST' | 'VIEWER')}
                  style={{ padding: '9px 12px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg)', color: 'var(--text)', fontSize: 14 }}
                >
                  <option value="MECHANIC">{roleLabel('MECHANIC')}</option>
                  <option value="RECEPTIONIST">{roleLabel('RECEPTIONIST')}</option>
                  <option value="VIEWER">{roleLabel('VIEWER')}</option>
                </select>
              </div>
              <button type="submit" disabled={saving} className="btn btn-primary">
                {saving ? 'Küldés...' : 'Meghívó küldése'}
              </button>
            </form>
            <p style={{ margin: '12px 0 0', fontSize: 12, color: 'var(--text2)' }}>
              A munkatárs emailben kap egy 48 óráig érvényes linket a regisztrációhoz.
            </p>
          </div>
        )}

        {loading ? (
          <p style={{ color: 'var(--text2)', textAlign: 'center', padding: '2rem' }}>Betöltés...</p>
        ) : (
          <>
            <h3 style={{ margin: '0 0 12px', fontSize: '0.9375rem', fontWeight: 700 }}>Aktív munkatársak ({employees.length})</h3>
            {employees.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '2rem', color: 'var(--text2)', background: 'var(--surface)', borderRadius: 12, marginBottom: 24 }}>
                <div style={{ marginBottom: 8, display: 'flex', justifyContent: 'center', color: 'var(--accent)' }}>
                  <Icon name="users" size={32} strokeWidth={1.5} />
                </div>
                <div>Még nincs munkatárs hozzáadva.</div>
              </div>
            ) : (
              <div className="table-wrap" style={{ marginBottom: 32 }}>
                <table>
                  <thead>
                    <tr>
                      <th>Név</th>
                      <th>Email</th>
                      <th>Szerepkör</th>
                      <th>Csatlakozott</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {employees.map(emp => (
                      <tr key={emp.id}>
                        <td style={{ fontWeight: 600 }}>{emp.name || '–'}</td>
                        <td style={{ color: 'var(--text2)' }}>{emp.email}</td>
                        <td>
                          <select
                            value={emp.role}
                            onChange={e => changeRole(emp.id, e.target.value)}
                            style={{ padding: '4px 8px', borderRadius: 6, border: '1px solid var(--border)', background: 'var(--bg)', color: 'var(--text)', fontSize: 13 }}
                          >
                            <option value="MECHANIC">{roleLabel('MECHANIC')}</option>
                            <option value="RECEPTIONIST">{roleLabel('RECEPTIONIST')}</option>
                            <option value="VIEWER">{roleLabel('VIEWER')}</option>
                          </select>
                        </td>
                        <td style={{ color: 'var(--text2)', fontSize: 13 }}>
                          {new Date(emp.createdAt).toLocaleDateString('hu-HU')}
                        </td>
                        <td>
                          <button className="btn btn-ghost btn-sm" onClick={() => removeEmployee(emp.id)}
                            style={{ color: 'var(--error)' }}>
                            Törlés
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {invites.length > 0 && (
              <>
                <h3 style={{ margin: '0 0 12px', fontSize: '0.9375rem', fontWeight: 700 }}>Függőben lévő meghívók ({invites.length})</h3>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Email</th>
                        <th>Szerepkör</th>
                        <th>Elküldve</th>
                        <th>Lejár</th>
                        <th></th>
                      </tr>
                    </thead>
                    <tbody>
                      {invites.map(inv => (
                        <tr key={inv.id}>
                          <td style={{ color: 'var(--text2)' }}>{inv.email}</td>
                          <td>
                            <span style={{ fontSize: 12, fontWeight: 600, background: 'var(--accent-light,#f5ede0)', color: 'var(--accent)', borderRadius: 6, padding: '3px 8px' }}>
                              {roleLabel(inv.role)}
                            </span>
                          </td>
                          <td style={{ color: 'var(--text2)', fontSize: 13 }}>
                            {new Date(inv.createdAt).toLocaleDateString('hu-HU')}
                          </td>
                          <td style={{ color: 'var(--text2)', fontSize: 13 }}>
                            {new Date(inv.expiresAt).toLocaleDateString('hu-HU')}
                          </td>
                          <td>
                            <button className="btn btn-ghost btn-sm" onClick={() => revokeInvite(inv.id)}
                              style={{ color: 'var(--error)' }}>
                              Visszavon
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </>
        )}

        <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 12, padding: 20, marginTop: 24 }}>
          <h4 style={{ margin: '0 0 12px', fontSize: '0.875rem', fontWeight: 700 }}>Szerepkörök magyarázata</h4>
          <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit,minmax(220px,1fr))' }}>
            <div>
              <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 4, display: 'flex', alignItems: 'center', gap: 6 }}>
                <Icon name="wrench" size={14} />
                {roleLabel('MECHANIC')}
              </div>
              <div style={{ fontSize: 12, color: 'var(--text2)', lineHeight: 1.5 }}>
                Felvételek létrehozása, szerkesztése, időpontok kezelése. Nem fér hozzá a számlázáshoz, beállításokhoz.
              </div>
            </div>
            <div>
              <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 4, display: 'flex', alignItems: 'center', gap: 6 }}>
                <Icon name="clipboard" size={14} />
                {roleLabel('RECEPTIONIST')}
              </div>
              <div style={{ fontSize: 12, color: 'var(--text2)', lineHeight: 1.5 }}>
                Teljes hozzáférés a felvételekhez, autókhoz, ügyfelekhez, időpontokhoz. Számlázáshoz és beállításokhoz nem fér hozzá.
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  )
}
