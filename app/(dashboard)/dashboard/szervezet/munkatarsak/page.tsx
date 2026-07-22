import { getSession } from '@/lib/session'
import prisma from '@/lib/prisma'
import { getOrgLocations } from '@/lib/partnerAdmin'
import StaffActions from './_components/StaffActions'
import { roleLabel } from '@/lib/rbac'

export const dynamic = 'force-dynamic'

export default async function OrgMunkatarsakPage() {
  const session = await getSession()
  if (!session) return null

  const headId = session.userId
  const [locations, head] = await Promise.all([
    getOrgLocations(headId),
    prisma.user.findUnique({ where: { id: headId }, select: { id: true, email: true, name: true, company: true } }),
  ])

  // Telephely-fej map a "melyik telephelyhez tartozik" oszlophoz
  const locById = new Map<string, string>()
  if (head) locById.set(head.id, head.company || head.name || head.email)
  for (const l of locations) locById.set(l.id, l.company || l.name || l.email)

  const scopeIds = [...locById.keys()]

  const staff = await prisma.user.findMany({
    where: { workshopId: { in: scopeIds }, role: { in: ['MECHANIC', 'RECEPTIONIST', 'VIEWER'] } },
    orderBy: [{ workshopId: 'asc' }, { name: 'asc' }],
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      workshopId: true,
      createdAt: true,
      deactivatedAt: true,
    },
  })

  const th: React.CSSProperties = { textAlign: 'left', color: 'var(--text2)', fontWeight: 600, padding: '0.55rem 1rem', fontSize: '0.68rem', borderBottom: '1px solid var(--border)', whiteSpace: 'nowrap' }

  // Telephelyenkénti csoportosítás
  const byLocation = new Map<string, typeof staff>()
  for (const s of staff) {
    const key = s.workshopId ?? '—'
    if (!byLocation.has(key)) byLocation.set(key, [])
    byLocation.get(key)!.push(s)
  }

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: '1.25rem', flexWrap: 'wrap' }}>
        <div style={{ fontSize: '0.85rem', color: 'var(--text2)' }}>
          Összesen <strong style={{ color: 'var(--text)' }}>{staff.length}</strong> munkatárs{' '}
          <strong style={{ color: 'var(--text)' }}>{byLocation.size}</strong> telephelyen
        </div>
      </div>

      {staff.length === 0 ? (
        <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 10, padding: '2rem', textAlign: 'center', color: 'var(--text2)', fontSize: '0.85rem' }}>
          Nincs munkatárs egyik telephelyen sem. A munkatársakat az egyes telephelyek tulajdonosai hívhatják meg.
        </div>
      ) : (
        <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 10, overflow: 'hidden' }}>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
              <thead>
                <tr style={{ background: 'var(--surface2)' }}>
                  <th style={th}>NÉV</th>
                  <th style={th}>EMAIL</th>
                  <th style={th}>SZEREP</th>
                  <th style={th}>TELEPHELY</th>
                  <th style={th}>ÁLLAPOT</th>
                  <th style={{ ...th, textAlign: 'right' }}>MŰVELET</th>
                </tr>
              </thead>
              <tbody>
                {staff.map(s => (
                  <tr key={s.id} style={{ borderTop: '1px solid var(--border)' }}>
                    <td style={{ padding: '0.65rem 1rem', fontWeight: 600, color: 'var(--text)' }}>{s.name || '(névtelen)'}</td>
                    <td style={{ padding: '0.65rem 1rem', color: 'var(--text2)', fontSize: '0.78rem' }}>{s.email}</td>
                    <td style={{ padding: '0.65rem 1rem' }}>
                      <span style={{ padding: '2px 8px', borderRadius: 4, background: 'var(--accent-soft)', color: 'var(--accent)', fontSize: '0.7rem', fontWeight: 600 }}>
                        {roleLabel(s.role)}
                      </span>
                    </td>
                    <td style={{ padding: '0.65rem 1rem', color: 'var(--text2)', fontSize: '0.78rem' }}>
                      {s.workshopId ? (locById.get(s.workshopId) ?? '—') : '—'}
                    </td>
                    <td style={{ padding: '0.65rem 1rem' }}>
                      {s.deactivatedAt ? (
                        <span style={{ padding: '2px 8px', borderRadius: 4, background: 'rgba(239,68,68,.12)', color: '#dc2626', fontSize: '0.7rem', fontWeight: 700 }}>Inaktív</span>
                      ) : (
                        <span style={{ padding: '2px 8px', borderRadius: 4, background: 'rgba(34,197,94,.12)', color: '#16a34a', fontSize: '0.7rem', fontWeight: 700 }}>Aktív</span>
                      )}
                    </td>
                    <td style={{ padding: '0.65rem 1rem', textAlign: 'right' }}>
                      <StaffActions id={s.id} name={s.name} deactivated={!!s.deactivatedAt} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
