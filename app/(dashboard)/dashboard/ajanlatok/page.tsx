import { redirect } from 'next/navigation'
import Link from 'next/link'
import { getSession } from '@/lib/session'
import { getWorkshopUserId } from '@/lib/workshop'
import { getSubscription, isFeatureEnabled } from '@/lib/plan'
import { UpgradePrompt } from '@/app/_components/FeatureGate'
import prisma from '@/lib/prisma'
import Icon from '@/app/_components/Icon'
import NewAjanlatButton from './NewAjanlatButton'

export const dynamic = 'force-dynamic'

const STATUS_COLORS: Record<string, { bg: string; fg: string; label: string }> = {
  DRAFT:       { bg: 'rgba(148,163,184,0.15)', fg: '#94a3b8', label: 'Vázlat' },
  KIKULVE:     { bg: 'var(--accent-soft)',  fg: 'var(--accent)', label: 'Kiküldve' },
  ELFOGADVA:   { bg: 'rgba(34,197,94,0.15)',   fg: '#22c55e', label: 'Elfogadva' },
  ELUTASITVA:  { bg: 'rgba(239,68,68,0.15)',   fg: '#ef4444', label: 'Elutasítva' },
  LEJART:      { bg: 'rgba(100,116,139,0.15)', fg: '#64748b', label: 'Lejárt' },
}

export default async function AjanlatokPage() {
  const session = await getSession()
  if (!session) redirect('/login')

  const userId = getWorkshopUserId(session)

  const sub = await getSubscription(userId)
  if (!isFeatureEnabled(sub, 'ajanlat')) {
    return (
      <div className="page">
        <div className="page-header">
          <h1 className="page-title"><Icon name="receipt" size={20} /> Árajánlatok</h1>
        </div>
        <UpgradePrompt requiredPlan="PROFESSIONAL" title="Az árajánlatküldés Pro és Enterprise csomaggal érhető el" />
      </div>
    )
  }

  const ajanlatok = await prisma.ajanlat.findMany({
    where: { userId },
    orderBy: { createdAt: 'desc' },
    take: 100,
  })

  return (
    <div className="page">
      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h1 className="page-title">
          <Icon name="receipt" size={20} /> Árajánlatok
        </h1>
        <NewAjanlatButton />
      </div>

      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.875rem' }}>
          <thead>
            <tr style={{ background: 'var(--surface2)' }}>
              <th style={th}>Dátum</th>
              <th style={th}>Ügyfél</th>
              <th style={th}>Rendszám</th>
              <th style={{ ...th, textAlign: 'right' }}>Összeg</th>
              <th style={th}>Állapot</th>
              <th style={th}></th>
            </tr>
          </thead>
          <tbody>
            {ajanlatok.length === 0 && (
              <tr>
                <td colSpan={6} style={{ padding: '2rem', textAlign: 'center', color: 'var(--text2)' }}>
                  Még nincs ajánlat. Készítsen egyet az „Új ajánlat” gombbal.
                </td>
              </tr>
            )}
            {ajanlatok.map(a => {
              const s = STATUS_COLORS[a.statusz] || STATUS_COLORS.DRAFT
              return (
                <tr key={a.id} style={{ borderTop: '1px solid var(--border)' }}>
                  <td style={td}>{new Date(a.createdAt).toLocaleDateString('hu-HU')}</td>
                  <td style={td}>
                    <strong>{a.ugyfelNev}</strong>
                    {a.createdByName && <div style={{ fontSize: 11, color: 'var(--text2)' }}>Rögzítette: {a.createdByName}</div>}
                  </td>
                  <td style={td}>{a.rendszam || '—'}</td>
                  <td style={{ ...td, textAlign: 'right', fontWeight: 600 }}>{Number(a.bruttoOsszeg).toLocaleString('hu-HU')} Ft</td>
                  <td style={td}>
                    <span style={{ display: 'inline-block', padding: '2px 8px', borderRadius: 4, background: s.bg, color: s.fg, fontSize: '0.7rem', fontWeight: 600 }}>
                      {s.label}
                    </span>
                  </td>
                  <td style={{ ...td, textAlign: 'right' }}>
                    <Link href={`/dashboard/ajanlatok/${a.id}`} className="btn btn-ghost btn-sm">
                      Megnyitás
                    </Link>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}

const th: React.CSSProperties = { padding: '0.75rem 1rem', textAlign: 'left', fontWeight: 600, fontSize: '0.7rem', textTransform: 'uppercase', letterSpacing: 0.4, color: 'var(--text2)' }
const td: React.CSSProperties = { padding: '0.65rem 1rem', verticalAlign: 'middle', color: 'var(--text)' }
