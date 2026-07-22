// Szervezet (partner admin) szekció — több telephely, szervezeti riportok,
// telephelyek közti munkatárs-nézet. Csak partner admin OWNER fiók éri el.
//
// Server-side gating: NEM elég a navbar elrejtése — itt is ellenőrizzük a
// jogosultságot, hogy a közvetlen URL-hívás (/dashboard/szervezet/...) se
// kerülje meg a védelmet.

import { redirect } from 'next/navigation'
import type { ReactNode } from 'react'
import { getSession } from '@/lib/session'
import prisma from '@/lib/prisma'
import { isPartnerAdmin } from '@/lib/partnerAdmin'
import OrgTabs from './_components/OrgTabs'

export const dynamic = 'force-dynamic'

export default async function SzervezetLayout({ children }: { children: ReactNode }) {
  const session = await getSession()
  if (!session) redirect('/login')

  const user = await prisma.user.findUnique({
    where: { id: session.userId },
    select: { role: true, partnerAdminGrantedAt: true, deactivatedAt: true },
  })

  if (!user || user.deactivatedAt) redirect('/login?blocked=1')
  // Csak OWNER + aktív partner admin jogosultság
  if (user.role !== 'OWNER' || !isPartnerAdmin(user)) redirect('/dashboard')

  return (
    <div style={{ padding: '1.5rem 1.25rem' }}>
      <div style={{ marginBottom: '1.25rem' }}>
        <h1 style={{ margin: 0, fontSize: '1.4rem', fontWeight: 800, color: 'var(--text)' }}>
          Szervezet
        </h1>
        <p style={{ margin: '4px 0 0', fontSize: '0.82rem', color: 'var(--text2)' }}>
          Több telephely kezelése, összesített riportok és munkatársak egy helyen.
        </p>
      </div>
      <OrgTabs />
      {children}
    </div>
  )
}
