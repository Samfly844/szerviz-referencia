import { getSession } from '@/lib/session'
import prisma from '@/lib/prisma'
import { getOrgLocations } from '@/lib/partnerAdmin'
import LocationManager from './_components/LocationManager'

export const dynamic = 'force-dynamic'

export default async function TelephelyekPage() {
  // A gating a layout-ban már megtörtént; itt a session biztosan partner admin
  const session = await getSession()
  if (!session) return null

  const [locations, pendingInvites] = await Promise.all([
    getOrgLocations(session.userId),
    prisma.orgLinkInvite.findMany({
      where: { orgHeadId: session.userId, status: 'pending' },
      orderBy: { createdAt: 'desc' },
      select: { id: true, email: true, createdAt: true },
    }),
  ])

  return (
    <LocationManager
      locations={locations.map(l => ({
        id: l.id,
        email: l.email,
        name: l.name,
        company: l.company,
        deactivatedAt: l.deactivatedAt ? l.deactivatedAt.toISOString() : null,
      }))}
      pending={pendingInvites.map(p => ({
        id: p.id,
        email: p.email,
        createdAt: p.createdAt.toISOString(),
      }))}
    />
  )
}
