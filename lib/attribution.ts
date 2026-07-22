import prisma from './prisma'

export interface CreatorStamp {
  createdById: string
  createdByName: string
}

/**
 * A rögzítő tartós (snapshot) attribúciója. A nevet a rögzítés pillanatában mentjük a
 * rekordra, így a kolléga kilépése/törlése után is helyesen jelenik meg.
 */
export async function creatorStamp(userId: string, fallback?: string): Promise<CreatorStamp> {
  const u = await prisma.user.findUnique({
    where: { id: userId },
    select: { name: true, email: true },
  })
  return {
    createdById: userId,
    createdByName: u?.name || u?.email || fallback || 'Ismeretlen',
  }
}
