import prisma from './prisma'

export interface WorkshopUsage {
  userIds: string[]   // tulaj + alkalmazottak
  users: number       // aktív felhasználók száma
  videos: number      // ebben a naptári hónapban készült felvételek száma
  storageGB: number   // a workshop összes felvételének összmérete GB-ban (1 tizedesre)
}

/**
 * A szerviz (workshop) aktuális erőforrás-használata.
 * A panel, a limit-banner és a limit-kikényszerítés MIND ezt használja → egységes számolás.
 */
export async function getWorkshopUsage(ownerId: string): Promise<WorkshopUsage> {
  const employees = await prisma.user.findMany({
    where: { workshopId: ownerId },
    select: { id: true },
  })
  const userIds = [ownerId, ...employees.map(e => e.id)]

  const now = new Date()
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1)
  const [videos, storageAgg] = await Promise.all([
    prisma.felvetel.count({
      where: { userId: { in: userIds }, createdAt: { gte: startOfMonth } },
    }),
    prisma.felvetel.aggregate({
      where: { userId: { in: userIds } },
      _sum: { meretMb: true },
    }),
  ])
  const storageGB = Math.round(((storageAgg._sum.meretMb ?? 0) / 1024) * 10) / 10

  return { userIds, users: userIds.length, videos, storageGB }
}
