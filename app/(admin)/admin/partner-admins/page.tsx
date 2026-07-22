import { requireAdminPage } from '@/lib/requireAdmin'
import prisma from '@/lib/prisma'
import Link from 'next/link'
import GrantForm from './_components/GrantForm'
import RevokeButton from './_components/RevokeButton'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Partner Admin Jogosultságok — Admin' }

export default async function PartnerAdminsPage() {
  await requireAdminPage()

  const partnerAdmins = await prisma.user.findMany({
    where: { partnerAdminGrantedAt: { not: null } },
    orderBy: { partnerAdminGrantedAt: 'desc' },
    select: {
      id: true,
      email: true,
      name: true,
      company: true,
      role: true,
      createdAt: true,
      partnerAdminGrantedAt: true,
      partnerAdminGrantedBy: true,
      partnerAdminNote: true,
      deactivatedAt: true,
      subscription: { select: { plan: true, status: true } },
    },
  })

  return (
    <div>
      {/* Fejléc */}
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: '1.25rem', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h1 style={{ margin: 0, fontSize: '1.35rem', fontWeight: 800, color: 'var(--text)' }}>
            Partner Admin Jogosultságok
          </h1>
          <p style={{ margin: '4px 0 0', fontSize: '0.78rem', color: 'var(--text2)', lineHeight: 1.5 }}>
            Nagyobb cégek számára emelt szintű hozzáférés adása és visszavonása.
            Jelenleg aktív: <strong>{partnerAdmins.length}</strong>
          </p>
        </div>
        <Link
          href="/admin/users"
          style={{ fontSize: '0.78rem', color: 'var(--text2)', textDecoration: 'none' }}
        >
          ← Összes felhasználó
        </Link>
      </div>

      {/* Tájékoztató */}
      <div style={{ padding: '0.65rem 0.9rem', background: 'rgba(37,99,235,.07)', border: '1px solid rgba(37,99,235,.2)', borderRadius: 8, fontSize: '0.75rem', color: 'var(--text2)', marginBottom: '1.5rem', lineHeight: 1.6 }}>
        <strong style={{ color: 'var(--text)' }}>Mit jelent a partner admin státusz?</strong><br />
        A partner admin jelölésű felhasználók az alkalmazásban emelt szintű szervezeti hozzáférést kapnak:
        több telephely kezelése, összesített riportok, munkatársak kezelése szervezeti szinten.
        A jogosultság bármikor visszavonható. Minden adás/visszavonás auditálva van.
      </div>

      {/* Jogosultság adása form */}
      <GrantForm />

      {/* Aktív partner adminok */}
      <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 10, overflow: 'hidden' }}>
        <div style={{ padding: '0.9rem 1rem', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <h2 style={{ margin: 0, fontSize: '0.9rem', fontWeight: 700, color: 'var(--text)' }}>
            Aktív Partner Admin Jogosultságok ({partnerAdmins.length})
          </h2>
        </div>

        {partnerAdmins.length === 0 ? (
          <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text2)', fontSize: '0.85rem' }}>
            Még nincs partner admin jogosultsággal rendelkező felhasználó.
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
              <thead>
                <tr style={{ background: 'var(--surface2)' }}>
                  {['FELHASZNÁLÓ', 'CÉG', 'CSOMAG', 'JOGOSULTSÁG ADVA', 'KI ADTA', 'MEGJEGYZÉS', ''].map(h => (
                    <th key={h} style={{ textAlign: 'left', color: 'var(--text2)', fontWeight: 600, padding: '0.6rem 1rem', fontSize: '0.68rem', letterSpacing: '.3px', borderBottom: '1px solid var(--border)', whiteSpace: 'nowrap' }}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {partnerAdmins.map(u => (
                  <tr key={u.id} style={{ borderTop: '1px solid var(--border)' }}>
                    <td style={{ padding: '0.7rem 1rem' }}>
                      <div style={{ fontWeight: 600, color: u.deactivatedAt ? 'var(--text2)' : 'var(--text)', fontSize: '0.83rem' }}>
                        {u.name ?? '(névtelen)'}
                        {u.deactivatedAt && (
                          <span style={{ marginLeft: 6, padding: '1px 5px', borderRadius: 3, background: 'rgba(239,68,68,.12)', color: '#dc2626', fontSize: '0.65rem', fontWeight: 700 }}>
                            DEAKTIVÁLT
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: '0.73rem', color: 'var(--text2)' }}>{u.email}</div>
                    </td>
                    <td style={{ padding: '0.7rem 1rem', color: 'var(--text2)', fontSize: '0.78rem' }}>
                      {u.company ?? '—'}
                    </td>
                    <td style={{ padding: '0.7rem 1rem' }}>
                      {u.subscription ? (
                        <span style={{
                          padding: '2px 8px', borderRadius: 4, fontSize: '0.7rem', fontWeight: 700,
                          background: u.subscription.plan === 'ENTERPRISE' ? 'rgba(168,85,247,.12)' : u.subscription.plan === 'PRO' ? 'rgba(37,99,235,.12)' : 'rgba(100,116,139,.12)',
                          color: u.subscription.plan === 'ENTERPRISE' ? '#a855f7' : u.subscription.plan === 'PRO' ? '#2563eb' : '#94a3b8',
                        }}>
                          {u.subscription.plan}
                        </span>
                      ) : (
                        <span style={{ fontSize: '0.73rem', color: 'var(--text2)' }}>—</span>
                      )}
                    </td>
                    <td style={{ padding: '0.7rem 1rem', color: 'var(--text2)', fontSize: '0.73rem', whiteSpace: 'nowrap' }}>
                      {u.partnerAdminGrantedAt ? new Date(u.partnerAdminGrantedAt).toLocaleString('hu-HU') : '—'}
                    </td>
                    <td style={{ padding: '0.7rem 1rem', color: 'var(--text2)', fontSize: '0.73rem' }}>
                      {u.partnerAdminGrantedBy ?? '—'}
                    </td>
                    <td style={{ padding: '0.7rem 1rem', color: 'var(--text2)', fontSize: '0.73rem', maxWidth: 240, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={u.partnerAdminNote ?? ''}>
                      {u.partnerAdminNote ?? '—'}
                    </td>
                    <td style={{ padding: '0.7rem 1rem', whiteSpace: 'nowrap' }}>
                      <RevokeButton userId={u.id} userEmail={u.email} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
